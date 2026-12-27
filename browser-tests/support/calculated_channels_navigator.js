// Synthetic COMTRADE data, imported and calculated by the real local backend.
// No owner recordings. Invalid graph/performance projections are explicitly
// separate from these API-created definitions (see addUnresolved/seedLarge).
const { expect } = require('@playwright/test');
const { routeConfig } = require('./relay_import_helpers');
function recordingFixture() {
  const cfg = ['PULU TEST,NAV_SYNTH,1999','5,5A,0D',
    '1,VA,A,,kV,1,0,0,-999999,999999,110,1,P',
    '2,VB,B,,kV,1,0,0,-999999,999999,110,1,P',
    '3,IA,A,,kA,1,0,0,-999999,999999,1,1,P',
    '4,FREQ,,,Hz,1,0,0,-999999,999999,1,1,P',
    '5,SIG,,,pu,1,0,0,-999999,999999,1,1,P',
    '50','1','1000,401','06/03/2026,10:00:00.000000','06/03/2026,10:00:00.000000','ASCII','1'].join('\r\n')+'\r\n';
  const dat = Array.from({length:401},(_,i)=>{
    const angle=i*Math.PI/10;
    return [i+1,i*1000,110*Math.sin(angle),110*Math.sin(angle-2*Math.PI/3),1.5*Math.sin(angle-.3),50+.1*i/400,Math.sin(angle)].join(',');
  }).join('\r\n')+'\r\n';
  return {cfg:Buffer.from(cfg),dat:Buffer.from(dat)};
}
async function populate(page) {
  await routeConfig(page); await page.goto('/index.html');
  const {cfg,dat}=recordingFixture();
  for(const name of ['navigator-one','navigator-two']) {
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({name:name+'.cfg',mimeType:'application/octet-stream',buffer:cfg});
    await page.locator('#uploadModalFile_1').setInputFiles({name:name+'.dat',mimeType:'application/octet-stream',buffer:dat});
    await page.locator('#uploadModalSubmitBtn').click();
    await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  }
  await expect(page.locator('#wwRdRecordingList [data-source-id]')).toHaveCount(2);
  const ids=await page.evaluate(async()=>{
    const [a,b]=[...ww.sourceChannelsData.keys()];
    const raw=(source_id,channel_name)=>({kind:'source',source_id,channel_name});
    const ref=id=>({kind:'calculated',calculated_channel_id:id});
    const created={};
    const create=async(key,name,operation,inputs,parameters={})=>{
      const response=await fetch(apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId()+'/calculated-channels',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,operation,inputs,parameters})});
      if(!response.ok)throw new Error(key+': '+response.status+' '+await response.text());
      created[key]=await response.json(); return created[key].id;
    };
    const va=await create('voltage','Alpha Voltage','reverse_polarity',[raw(a,'VA')]);
    await create('current','Current RMS','rms',[raw(a,'IA')],{nominal_frequency_hz:50});
    const chain=await create('chain','Chained Voltage RMS','rms',[ref(va)],{nominal_frequency_hz:50});
    await create('dedup','Deduplicated Voltage','addition',[ref(va),raw(a,'VB')]);
    await create('second','Beta Voltage','absolute_value',[raw(b,'VA')]);
    const mixed=await create('mixed','Cross Recording Voltage','addition',[raw(a,'VA'),raw(b,'VB')]);
    await create('mixedChain','Cross Recording RMS','rms',[ref(mixed)],{nominal_frequency_hz:50});
    await create('frequency','Frequency Trend','reverse_polarity',[raw(a,'FREQ')]);
    await create('other','Unclassified Signal','absolute_value',[raw(a,'SIG')]);
    for(const [key,op] of [['active','active_power'],['reactive','reactive_power'],['apparent','apparent_power']]) await create(key,key+' power result',op,[raw(a,'VA'),raw(a,'IA')]);
    await wwFetchCalculatedChannels();
    return {a,b,created};
  });
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcNavigatorCount')).toHaveText('12 / 12');
  return ids;
}
async function addUnresolved(page, baseId) {
  return page.evaluate(id=>{
    const base=ww.calculatedChannels.get(id);
    const clone=(id,name,inputs)=>({...base,id,name,inputs,dependency_ids:inputs.filter(r=>r.kind==='calculated').map(r=>r.calculated_channel_id)});
    const ref=id=>({kind:'calculated',calculated_channel_id:id});
    const rows=[
      clone('nav-missing','Missing dependency',[ref('not-present')]),
      clone('nav-incomplete','Partially known sources',[...base.inputs,ref('not-present')]),
      clone('nav-malformed','Malformed input',[{kind:'unexpected'}]),
      clone('nav-cycle-a','Cycle A',[ref('nav-cycle-b')]),
      clone('nav-cycle-b','Cycle B',[ref('nav-cycle-a')]),
      clone('nav-empty','Empty inputs',[]),
      clone('nav-missing-raw','Missing raw channel',[{...base.inputs[0],channel_name:'not-present'}]),
    ];
    wwCalculatedChannelsUpsert(rows); return rows.map(r=>r.id);
  },baseId);
}
async function seedLarge(page,baseId,n=500) {
  await page.evaluate(({baseId,n})=>{
    const base=ww.calculatedChannels.get(baseId);
    wwCalculatedChannelsUpsert(Array.from({length:n},(_,i)=>({...base,id:'nav-load-'+i,name:'Load Channel '+String(i).padStart(4,'0'),inputs:i?[{kind:'calculated',calculated_channel_id:'nav-load-'+(i-1)}]:base.inputs})));
  },{baseId,n});
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(n+12);
}
module.exports={recordingFixture,populate,addUnresolved,seedLarge};
