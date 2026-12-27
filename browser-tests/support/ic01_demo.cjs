// Optional populated owner-UAT browser. Synthetic recordings only; ordinary
// browser profiles and the accepted feature runtime are never touched.
const {chromium}=require('@playwright/test');
const {recordingFixture}=require('./calculated_channels_navigator');
const fs=require('node:fs');const path=require('node:path');
const API='http://127.0.0.1:31542';
(async()=>{
  const browser=await chromium.launch({headless:process.argv.includes('--check')});let workspace;
  try {
    const context=await browser.newContext({baseURL:'http://127.0.0.1:31543',viewport:{width:1440,height:1000}});
    const page=await context.newPage();await page.goto('/index.html');workspace=await page.evaluate(()=>currentWorkspaceId());
    const {cfg,dat}=recordingFixture();
    for(const stem of ['ic01-demo-one','ic01-demo-two']) {
      await page.locator('#wwRdUploadBtn').click();
      await page.locator('#uploadModalFile_0').setInputFiles({name:stem+'.cfg',mimeType:'application/octet-stream',buffer:cfg});
      await page.locator('#uploadModalFile_1').setInputFiles({name:stem+'.dat',mimeType:'application/octet-stream',buffer:dat});
      await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
    }
    const [a,b]=await page.evaluate(()=>[...ww.sourceChannelsData.keys()]);
    const raw=(source_id,channel_name)=>({kind:'source',source_id,channel_name});
    const create=async(name,operation,inputs,parameters={})=>{
      const response=await context.request.post(`${API}/api/v1/workspaces/${workspace}/calculated-channels`,{data:{name,operation,inputs,parameters}});
      if(response.status()!==201)throw new Error(await response.text());return response.json();
    };
    const following=await create('IC01 following RMS','rms',[raw(a,'VA')],{nominal_frequency_hz:50,nominal_frequency_basis:'recording'});
    await create('IC01 explicit RMS','rms',[raw(a,'VA')],{nominal_frequency_hz:50,nominal_frequency_basis:'explicit'});
    await create('IC01 dependent','reverse_polarity',[{kind:'calculated',calculated_channel_id:following.id}]);
    await create('IC01 Current RMS','rms',[raw(a,'IA')],{nominal_frequency_hz:50,nominal_frequency_basis:'recording'});
    await create('IC01 Multiple Sources','addition',[raw(a,'VA'),raw(b,'VB')]);
    await page.evaluate(()=>wwFetchCalculatedChannels());await page.locator('#mainNavCalculatedChannelsBtn').click();
    await page.locator(`.ww-cc-navigator-row[data-calculated-id="${following.id}"]`).click();
    if(process.argv.includes('--screenshots')) {
      const folder=path.resolve(__dirname,'../../.local-data/ic01-evidence');fs.mkdirSync(folder,{recursive:true});
      await page.screenshot({path:path.join(folder,'populated-navigator.png')});
      await page.locator('#mainNavRecordingDetailsBtn').click();await page.locator(`#wwRdRecordingList [data-source-id="${a}"]`).click();
      await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click();await page.locator('#wwRdNfInput').fill('60');await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
      await page.waitForFunction(id=>ww.calculatedChannels.get(id)?.frequency_staleness?.state==='stale',following.id);
      await page.locator('#mainNavCalculatedChannelsBtn').click();await page.screenshot({path:path.join(folder,'historical-navigator.png')});
      await page.locator('#wwCcViewSavedTab').click();await page.locator('#wwCcLegacyOpenBtn').click();await page.locator(`.ww-cc-list-row[data-calculated-channel-id="${following.id}"] [data-ww-freq-stale]`).waitFor({state:'visible'});
      await page.screenshot({path:path.join(folder,'legacy-stale-advisory.png')});
    }
    console.log('IC-01 UAT: http://127.0.0.1:31543/index.html — five real API-created calculations from two synthetic recordings.');
    console.log('NF is explicitly enabled in this isolated runtime. Close this demo browser to discard its own workspace.');
    if(process.argv.includes('--check'))await browser.close();else await new Promise(resolve=>browser.once('disconnected',resolve));
  } finally {
    if(browser.isConnected())await browser.close();
    if(workspace){const response=await fetch(`${API}/api/v1/workspaces/${workspace}`,{method:'DELETE'});if(![200,204,404].includes(response.status))throw new Error('Demo cleanup failed: '+response.status);}
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
