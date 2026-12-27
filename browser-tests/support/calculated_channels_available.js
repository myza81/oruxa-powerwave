// Real backend-created small inventory; malformed graph and scale fixtures below
// are explicitly presentation-only DTO projections, never engineering results.
const {expect}=require('@playwright/test');
const {openOperation}=require('./calculated_channels_layer1');
const {recordingFixture,addUnresolved}=require('./calculated_channels_navigator');
async function upload(page,station,name,start,trigger){
 const base=recordingFixture(),lines=base.cfg.toString().trim().split(/\r?\n/);
 lines[0]=station+',AVAILABLE_TEST,1999';lines[9]='1000,4001';lines[10]=start;lines[11]=trigger;
 const dat=Array.from({length:4001},(_,i)=>{const a=i*Math.PI/10;return [i+1,i*1000,110*Math.sin(a),110*Math.sin(a-2*Math.PI/3),1.5*Math.sin(a-.3),50+.1*i/4000,Math.sin(a)].join(',');}).join('\r\n')+'\r\n';
 await page.locator('#mainNavRecordingDetailsBtn').click();await page.locator('#wwRdUploadBtn').click();
 for(const [i,ext,buffer] of [[0,'cfg',Buffer.from(lines.join('\r\n')+'\r\n')],[1,'dat',Buffer.from(dat)]])await page.locator('#uploadModalFile_'+i).setInputFiles({name:name+'.'+ext,mimeType:'application/octet-stream',buffer});
 await page.locator('#uploadModalSubmitBtn').click();await expect(page.locator('#uploadModalOverlay')).toBeHidden();
}
async function populateAvailable(page){
 await page.goto('/index.html?ccEditor=foundation');
 await upload(page,'ALPHA','midnight-one','05/03/2026,23:59:59.800000','06/03/2026,00:00:00.010000');
 await upload(page,'ALPHA','midnight-two','05/03/2026,23:59:59.800000','06/03/2026,00:00:01.010000');
 await upload(page,'BETA','daytime','06/03/2026,10:00:00.000000','06/03/2026,10:00:00.100000');
 await upload(page,'ALPHA','later','07/03/2026,11:00:00.000000','07/03/2026,11:00:00.100000');
 await upload(page,'','station-missing','08/03/2026,11:00:00.000000','08/03/2026,11:00:00.100000');
 const data=await page.evaluate(async()=>{
  const [a,b,c,d,e]=[...ww.sourceChannelsData.keys()],base=apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId();
  const raw=(source_id,channel_name)=>({kind:'source',source_id,channel_name}),ref=calculated_channel_id=>({kind:'calculated',calculated_channel_id});
  const create=async(name,operation,inputs,parameters={})=>{const r=await fetch(base+'/calculated-channels',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,operation,inputs,parameters})});if(!r.ok)throw new Error(await r.text());return r.json();};
  const reverse=await create('Reversed Voltage','reverse_polarity',[raw(a,'VA')]);
  const chain=await create('Chained Voltage','absolute_value',[ref(reverse.id)]);
  const rms=await create('Following RMS','rms',[raw(a,'VA')],{nominal_frequency_hz:50,nominal_frequency_basis:'recording'});
  const mixed=await create('Multiple Recording Sum','addition',[raw(a,'VA'),raw(b,'VB')]);
  const readiness=await (await fetch(base+'/calculated-channels/line-to-line-voltage/readiness')).json();
  const context=readiness.find(c=>c.outputs.AB.available);if(!context)throw new Error('Fixture has no ready AB pair');
  const result=await fetch(base+'/calculated-channels/line-to-line-voltage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({engineering_context_id:context.engineering_context_id,output:'AB'})});
  if(!result.ok)throw new Error(await result.text());const ll=(await result.json()).channels[0];
  await wwFetchCalculatedChannels();return {a,b,c,d,e,reverse,chain,rms,mixed,ll};
 });
 await addUnresolved(page,data.reverse.id);
 // Explicit unknown/unavailable metadata boundary fixture, not a timestamp edit
 // to a backend recording. The real interpretation path has its own browser test.
 await page.evaluate(id=>{const source=ww.sourceChannelsData.get(id).source;source.trigger_time=null;source.trigger_time_utc=null;source.time_basis='unknown';source.time_reference_interpretation=null;wwSignalCataloguePublish({type:'updated',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(id)});},data.e);
 await page.locator('#mainNavCalculatedChannelsBtn').click();return data;
}
async function openAvailable(page,operation='rms'){
 await openOperation(page, operation);
 await expect(page.locator('#wwCcEditor')).toBeVisible();await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy','false');
}
async function protectedState(page){return page.evaluate(()=>({draft:wwCcDraftWorkspace.session,saved:JSON.stringify([...ww.calculatedChannels]),displayed:[...ww.displayed.keys()],layer1:wwCcNavigator.selectedId,operation:wwCcOperations.categoryId,width:document.getElementById('wwCcNavigatorResize').getAttribute('aria-valuenow')}));}
module.exports={populateAvailable,openAvailable,protectedState};
