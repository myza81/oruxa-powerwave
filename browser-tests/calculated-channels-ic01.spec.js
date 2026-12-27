const { enableNfProfile } = require('./support/frontend_feature_profile');
const { evidencePath } = require('./support/evidence_paths');
const { assertPinnedFrontendFixture } = require('./support/pinned_frontend_fixture');
const { expandAllRecordings } = require('./support/rd_list');
// IC-01 compatibility only: real local APIs and the accepted UI, no new engineering rules.
const {test,expect}=require('./support/test');
const {recordingFixture}=require('./support/calculated_channels_navigator');
const {showSaved,openInformation}=require('./support/calculated_channels_layer1');
const fs=require('node:fs');const path=require('node:path');
const API=`http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}`;
const FRONT=`http://127.0.0.1:${process.env.PW_FRONTEND_PORT || '31543'}`;
const OFF_API='http://127.0.0.1:31544';
require('./support/local_backend_transport').registerLocalBackend('31544');

const row=(page,id)=>page.locator(`.ww-cc-navigator-row[data-calculated-id="${id}"]`);

async function recording(page,base=FRONT+'/index.html') {
  await page.goto(base);const {cfg,dat}=recordingFixture();
  await page.locator('#wwRdUploadBtn').click();
  await page.locator('#uploadModalFile_0').setInputFiles({name:'ic01.cfg',mimeType:'application/octet-stream',buffer:cfg});
  await page.locator('#uploadModalFile_1').setInputFiles({name:'ic01.dat',mimeType:'application/octet-stream',buffer:dat});
  await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  await expect(page.locator('#wwRdRecordingList [data-source-id]').first()).toBeVisible();
  const sourceId=await page.locator('#wwRdRecordingList [data-source-id]').first().getAttribute('data-source-id');
  const ws=await page.evaluate(()=>currentWorkspaceId());
  return {sourceId,ws};
}
async function create(page,ws,name,operation,inputs,parameters={}) {
  const response=await page.request.post(`${API}/api/v1/workspaces/${ws}/calculated-channels`,{data:{name,operation,inputs,parameters}});
  expect(response.status(),await response.text()).toBe(201);return response.json();
}
async function seed(page,documentUrl=FRONT+'/index.html') {
  const {sourceId,ws}=await recording(page,documentUrl);
  const raw={kind:'source',source_id:sourceId,channel_name:'VA'};
  const following=await create(page,ws,'IC01 following RMS','rms',[raw],{nominal_frequency_hz:50,nominal_frequency_basis:'recording'});
  const explicit=await create(page,ws,'IC01 explicit RMS','rms',[raw],{nominal_frequency_hz:50,nominal_frequency_basis:'explicit'});
  const child=await create(page,ws,'IC01 dependent','reverse_polarity',[{kind:'calculated',calculated_channel_id:following.id}]);
  await page.evaluate(()=>wwFetchCalculatedChannels());
  return {sourceId,ws,raw,following,explicit,child};
}
async function manual(page,sourceId,hz) {
  await page.locator('#mainNavRecordingDetailsBtn').click();
  await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${sourceId}"]`).click();
  await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click();
  await page.locator('#wwRdNfInput').fill(String(hz));
  await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
  await expect(page.locator('#wwRdNf [data-ww-nf-action="manual"]')).toHaveAttribute('aria-checked','true');
}
async function saved(page,ws,id) {
  const response=await page.request.get(`${API}/api/v1/workspaces/${ws}/calculated-channels/${id}/waveform?point_budget=100000`);
  expect(response.status(),await response.text()).toBe(200);const b=await response.json();return JSON.stringify([b.time,b.values]);
}

test('source removal and workspace reset preserve NF registry cleanup',async({page})=>{
 await enableNfProfile(page);
  const d=await seed(page);await manual(page,d.sourceId,60);
  await page.locator('#mainNavCalculatedChannelsBtn').click();await row(page,d.following.id).click();
  const response=await page.request.delete(`${API}/api/v1/workspaces/${d.ws}/sources/${d.sourceId}`);expect(response.status()).toBe(204);
  expect((await page.request.get(`${API}/api/v1/workspaces/${d.ws}/sources/${d.sourceId}/nominal-frequency`)).status()).toBe(404);
  await page.evaluate(async()=>{await refreshAllSourceViews();await wwReconcileCalculatedChannelsAfterRemoval();});
  await expect(page.locator('#wwCcNavigatorCount')).toHaveText('0 / 0');
  expect(await page.evaluate(()=>wwCcNavigator.selectedId)).toBe(null);
  // Reset of the actual shared lifecycle clears the navigator. Backend workspace
  // deletion independently releases its NF authority and retained calculations.
  await page.evaluate(()=>wwClearWorkspace({resetSourceBounds:true}));
  expect((await page.request.delete(`${API}/api/v1/workspaces/${d.ws}`)).status()).toBe(204);
  expect((await page.request.get(`${API}/api/v1/workspaces/${d.ws}/sources/${d.sourceId}/nominal-frequency`)).status()).toBe(404);
});

test('default isolated runtime keeps both NF gates closed',async({browser})=>{
  const context=await browser.newContext();const page=await context.newPage();let ws;
  try {
    const d=await recording(page,'http://127.0.0.1:31545/index.html');ws=d.ws;
    expect(await page.evaluate(()=>POWERWAVE_CONFIG.featureFlags.nominalFrequencyOverride)).toBe(false);
    await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${d.sourceId}"]`).click();
    await expect(page.locator('#wwRdNf')).toHaveCount(0);
    const response=await context.request.put(`${OFF_API}/api/v1/workspaces/${ws}/sources/${d.sourceId}/nominal-frequency`,{data:{mode:'manual',value_hz:60}});
    expect(response.status()).toBe(409);expect((await response.json()).detail.code).toBe('manual_nominal_frequency_disabled');
    const current=await (await context.request.get(`${OFF_API}/api/v1/workspaces/${ws}/sources/${d.sourceId}/nominal-frequency`)).json();
    expect(current.manual_override_enabled).toBe(false);expect(current.effective_hz).toBe(50);
  } finally {if(ws)await context.request.delete(`${OFF_API}/api/v1/workspaces/${ws}`);await context.close();}
});

test('timing-incompatible saved results remain listed without bypassing the saved-array gate',async({page})=>{
  // BEN clock authority is UNKNOWN, unlike COMTRADE's source-timezone policy.
  // Use the existing synthetic fixture and one page session for all operations.
  const {clockFixture}=require('./support/ben5k_clock');
  await page.goto(FRONT+'/index.html');
  for(const name of ['ic01-clock-one','ic01-clock-two']) {
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFormatSelect').selectOption('ben');
    await page.locator('#uploadModalFile_0').setInputFiles({name:name+'.ben',mimeType:'application/octet-stream',buffer:clockFixture()});
    await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  }
  const d={ws:await page.evaluate(()=>currentWorkspaceId())};
  const ids=await page.evaluate(()=>[...ww.sourceChannelsData.keys()]);expect(ids).toHaveLength(2);
  const setup=await page.evaluate(async({ws,ids})=>{
    const base=apiBaseUrl()+'/api/v1/workspaces/'+ws;
    const updates=[];
    for(const id of ids)updates.push((await fetch(base+'/sources/'+id+'/time-reference',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({offset_minutes:480})})).status);
    const response=await fetch(base+'/calculated-channels',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'IC01 cross-source timing',operation:'addition',inputs:ids.map(source_id=>({kind:'source',source_id,channel_name:'CLOCK VR'}))})});
    return {updates,status:response.status,body:await response.json()};
  },{ws:d.ws,ids});
  expect(setup.updates).toEqual([200,200]);expect(setup.status,JSON.stringify(setup.body)).toBe(201);
  const calc=setup.body;
  await page.evaluate(()=>wwFetchCalculatedChannels());await page.locator('#mainNavCalculatedChannelsBtn').click();await row(page,calc.id).click();
  const result=await page.evaluate(async({ws,id,sourceId})=>{
    const base=apiBaseUrl()+'/api/v1/workspaces/'+ws;
    const url=base+'/calculated-channels/'+id+'/waveform?point_budget=100000';
    const before=await (await fetch(url)).json();
    const changed=await fetch(base+'/sources/'+sourceId+'/time-reference',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({offset_minutes:null})});
    const blocked=await fetch(url);const error=await blocked.json();await wwFetchCalculatedChannels();
    return {before:JSON.stringify([before.time,before.values]),changed:changed.status,status:blocked.status,error:error.detail?.code};
  },{ws:d.ws,id:calc.id,sourceId:ids[1]});
  expect(result.changed).toBe(200);expect(result.status).toBe(400);expect(result.error).toBe('incompatible_time_base');
  await expect(row(page,calc.id)).toBeVisible();expect(await page.evaluate(()=>wwCcNavigator.selectedId)).toBe(calc.id);
  expect(await page.evaluate(id=>ww.calculatedChannels.get(id).timing_status,calc.id)).toBe('incompatible');
  await openInformation(page);await expect(page.locator('[data-info-field="timing"]')).toHaveText('Incompatible');
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state','timing-incompatible');
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-error-code','incompatible_time_base');
  await expect(page.locator('#wwCcWaveformChart')).toBeHidden();
  await page.screenshot({path:evidencePath('timing-incompatible.png')});
  await expect(page.locator('#wwCcInformationBody')).toHaveAttribute('data-calculated-id',calc.id);
  const restored=await page.evaluate(async({ws,id,sourceId})=>{
    const base=apiBaseUrl()+'/api/v1/workspaces/'+ws;
    const response=await fetch(base+'/sources/'+sourceId+'/time-reference',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({offset_minutes:480})});
    const saved=await fetch(base+'/calculated-channels/'+id+'/waveform?point_budget=100000');const body=await saved.json();await wwFetchCalculatedChannels();
    return {reset:response.status,status:saved.status,values:JSON.stringify([body.time,body.values])};
  },{ws:d.ws,id:calc.id,sourceId:ids[1]});
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state','available');
  expect(restored.reset).toBe(200);expect(restored.status).toBe(200);expect(restored.values).toBe(result.before);
});

test('real catalogue refresh latency is measured separately from frontend rendering and waveform retrieval',async({page})=>{
  test.setTimeout(120000);const d=await seed(page);const n=120;
  let parent=d.following;const creation=[];
  for(let i=0;i<n;i++){const t=performance.now();parent=await create(page,d.ws,'IC01 real chain '+i,'reverse_polarity',[{kind:'calculated',calculated_channel_id:parent.id}]);creation.push(performance.now()-t);}
  const samples=[];
  for(let i=0;i<5;i++) {
    const t=performance.now();const response=await page.request.get(`${API}/api/v1/workspaces/${d.ws}/calculated-channels`);
    expect(response.status()).toBe(200);expect((await response.json()).length).toBe(n+3);samples.push(performance.now()-t);
  }
  await page.evaluate(()=>wwFetchCalculatedChannels());await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(n+3);
  const render=await page.evaluate(()=>{const input=document.getElementById('wwCcNavigatorSearch');const times=[];for(let i=0;i<10;i++){const t=performance.now();input.value=i%2?'':'real chain 1';input.dispatchEvent(new Event('input'));times.push(performance.now()-t);}return times;});
  const t=performance.now();await saved(page,d.ws,parent.id);const waveformMs=performance.now()-t;
  fs.writeFileSync(evidencePath('real-catalogue-performance.json'),JSON.stringify({fixture:'Synthetic recordings; 123 API-created definitions, including 120 chained reverse-polarity dependants',creationRoundTripAndValidationAndEvaluationMs:creation,catalogueRoundTripAndJSONMs:samples,frontendSynchronousRenderMs:render,savedWaveformRoundTripMs:waveformMs,note:'Catalogue includes backend staleness/timing/provenance evaluation plus transport; this is not isolated server CPU time or calculation-kernel time.'},null,2));
});
