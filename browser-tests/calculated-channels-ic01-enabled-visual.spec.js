const { enableNfProfile } = require('./support/frontend_feature_profile');
const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
// Additional comparison with the actual coordinated NF-enabled runtime config.
const {test,expect}=require('./support/test');
const {recordingFixture}=require('./support/calculated_channels_navigator');
const fs=require('node:fs');const path=require('node:path');
const props=['fontFamily','fontSize','fontWeight','lineHeight','padding','gap','borderRadius','borderColor','backgroundColor','color','scrollbarWidth','scrollbarColor'];
async function computed(page,selectors){return page.evaluate(({selectors,props})=>Object.fromEntries(Object.entries(selectors).map(([key,selector])=>{const e=document.querySelector(selector);if(!e)throw new Error(selector);return [key,Object.fromEntries(props.map(p=>[p,getComputedStyle(e)[p]]))];})),{selectors,props});}
for(const theme of ['light','dark'])for(const size of [{width:1440,height:1000},{width:1280,height:800}]){
 test(`IC-01 actual NF-enabled style comparison ${theme} ${size.width}`,async({page})=>{
  await enableNfProfile(page);await page.setViewportSize(size);await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);await page.goto('/index.html');
  expect(await page.evaluate(()=>POWERWAVE_CONFIG.featureFlags.nominalFrequencyOverride)).toBe(true);
  const {cfg,dat}=recordingFixture();await page.locator('#wwRdUploadBtn').click();
  await page.locator('#uploadModalFile_0').setInputFiles({name:'enabled-style.cfg',mimeType:'application/octet-stream',buffer:cfg});
  await page.locator('#uploadModalFile_1').setInputFiles({name:'enabled-style.dat',mimeType:'application/octet-stream',buffer:dat});
  await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  await expandAllRecordings(page);await page.locator('#wwRdRecordingList [data-source-id]').first().click();
  await expect(page.locator('#wwRdNf [data-ww-nf-action="manual"]')).toBeVisible();
  await installRecordingDetailsStyleProbe(page);
  const reference=await computed(page,{heading:'#wwRdGroupsPanel .ww-rd-panel-title',search:'#wwRdSearch',sort:'#ic03RdSortProbe',filter:'#wwRdGroupKindFilter .ww-rd-filter-btn',name:'#wwRdRecordingList .ww-rd-recording-item-name',meta:'#wwRdRecordingList .ww-rd-recording-item-meta',list:'#ic03RdListProbe'});

  await page.screenshot({path:evidencePath(`recording-details-${theme}-${size.width}.png`)});
  await page.evaluate(async()=>{
    const sourceId=[...ww.sourceChannelsData.keys()][0];
    const response=await fetch(apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId()+'/calculated-channels',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'IC01 visual reference',operation:'reverse_polarity',inputs:[{kind:'source',source_id:sourceId,channel_name:'VA'}]})});
    if(!response.ok)throw new Error(await response.text());await wwFetchCalculatedChannels();
  });
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  const current=await computed(page,{heading:'#wwCcOriginalHeading',search:'#wwCcNavigatorSearch',sort:'#wwCcNavigatorSort',filter:'#wwCcNavigatorFilters .ww-rd-filter-btn',name:'.ww-cc-navigator-row .ww-rd-recording-item-name',meta:'.ww-cc-navigator-quantity',list:'#wwCcNavigatorList'});
  expect(current).toEqual(reference);
  const geometry=await page.evaluate(()=>({zoom:visualViewport.scale,widths:[...document.querySelectorAll('#wwCcSavedView > .ww-cc-foundation-panel')].map(e=>e.getBoundingClientRect().width),scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  expect(geometry.zoom).toBe(1);expect(geometry.widths[0]).toBe(260);expect(geometry.widths).toHaveLength(2);expect(geometry.scroll).toBe(geometry.client);
  await expect(page.locator('#wwCcOriginalHeading')).toHaveText('Calculated Waveform');
  await page.screenshot({path:evidencePath(`calculated-channels-${theme}-${size.width}.png`)});
  fs.writeFileSync(evidencePath(`computed-${theme}-${size.width}.json`),JSON.stringify({theme,size,reference,current,geometry,nfEnabled:true},null,2));
 });
}
