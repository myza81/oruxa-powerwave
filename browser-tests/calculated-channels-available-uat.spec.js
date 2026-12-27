const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
// Owner-authorized Slice 2B-B responsive-height/shared-label refinement.
// PW_CC_UAT_STAGE=before captures the unchanged populated implementation first.
const {test,expect}=require('./support/test');
const {populateAvailable,openAvailable,protectedState}=require('./support/calculated_channels_available');
const fs=require('node:fs'),path=require('node:path');
const stage=process.env.PW_CC_UAT_STAGE || 'after';

async function geometry(page){return page.evaluate(()=>{
 const element=id=>document.getElementById(id),rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
 const card=element('wwCcEditorChannelsCard'),heading=element('wwCcEditorChannelsHeading'),toolbar=card.querySelector('.ww-rd-toolbar'),list=element('wwCcAvailableList'),grid=element('wwCcEditorGrid');
 return {zoom:visualViewport.scale,stacked:grid.dataset.stacked,card:rect(card),heading:rect(heading),controls:rect(toolbar),headingAndControls:list.getBoundingClientRect().top-heading.getBoundingClientRect().top,list:rect(list),listClient:list.clientHeight,listScroll:list.scrollHeight,listRange:list.scrollHeight-list.clientHeight,listOverflow:getComputedStyle(list).overflowY,workspaceClient:grid.clientHeight,workspaceScroll:grid.scrollHeight,workspaceRange:grid.scrollHeight-grid.clientHeight,workspaceOverflow:getComputedStyle(grid).overflowY,documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,configuration:rect(element('wwCcEditorConfigurationCard')),input:rect(element('wwCcEditorInputCard')),preview:rect(element('wwCcEditorPreviewCard')),horizontalHidden:element('wwCcEditorChannelsResize').hidden,verticalHidden:element('wwCcEditorWaveformResize').hidden,labels:[...document.querySelectorAll('.ww-rd-sort-label')].map(e=>({id:e.id,text:e.textContent,fontSize:getComputedStyle(e).fontSize})),rootFont:getComputedStyle(document.documentElement).fontSize};
 });}
async function frame(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
for(const theme of ['light','dark'])test(`populated responsive geometry and shared sort labels ${theme}`,async({page})=>{
 test.setTimeout(150000);await page.setViewportSize({width:1280,height:800});await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);
 const d=await populateAvailable(page),evidence={stage,theme,desktop:[],narrow:[]};
 const capture=async name=>{await page.mouse.move(1,1);await page.screenshot({path:evidencePath(`${stage}-${theme}-${name}.png`)});};
 for(const size of [{width:1280,height:800},{width:1440,height:1000}]){
  await page.setViewportSize(size);await page.locator('#mainNavRecordingDetailsBtn').click();await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${d.a}"]`).click();
  await installRecordingDetailsStyleProbe(page);
  const rd=await page.locator('label.ww-rd-sort-label[for="ic03RdSortProbe"]').evaluate(e=>({fontSize:getComputedStyle(e).fontSize,height:e.getBoundingClientRect().height}));await capture(`recording-details-${size.width}`);
  await page.locator('#mainNavCalculatedChannelsBtn').click();const layer1=await page.locator('#wwCcNavigatorCount').evaluate(e=>({fontSize:getComputedStyle(e).fontSize,height:e.getBoundingClientRect().height}));await capture(`layer1-${size.width}`);
  await openAvailable(page);await frame(page);const current=await geometry(page);expect(current.stacked).toBe('false');expect(current.card.width).toBe(260);expect(current.configuration.width).toBe(320);expect(current.documentOverflow).toBe(0);expect(current.zoom).toBe(1);
  evidence.desktop.push({size,rd,layer1,...current});await capture(`desktop-${size.width}`);await page.locator('#wwCcEditorCancel').click();
 }
 await page.setViewportSize({width:800,height:800});await openAvailable(page);await frame(page);
 // The controller derives stacking from available width/configuration; do not substitute the 900px toolbar media query.
 const boundary=await page.evaluate(()=>{const g=document.getElementById('wwCcEditorGrid'),s=getComputedStyle(g);return innerWidth-g.clientWidth+parseFloat(s.paddingLeft)+parseFloat(s.paddingRight)+260+parseFloat(s.getPropertyValue('--ww-cc-editor-config-width'))+300+2*parseFloat(s.columnGap);});
 evidence.breakpoint=boundary;
 await page.setViewportSize({width:boundary,height:800});await frame(page);expect((await geometry(page)).stacked).toBe('false');
 const protectedBefore=await protectedState(page);
 for(const width of [640,720,800,boundary-1]){
  await page.setViewportSize({width,height:800});await frame(page);await page.locator('#wwCcEditorGrid').evaluate(e=>e.scrollTop=0);await page.locator('#wwCcAvailableList').evaluate(e=>e.scrollTop=0);
  const g=await geometry(page);expect(g.stacked).toBe('true');expect(g.zoom).toBe(1);expect(g.documentOverflow).toBe(0);expect(g.configuration.height).toBe(400);expect(g.input.height).toBe(400);expect(g.preview.height).toBe(400);expect(g.horizontalHidden).toBe(true);expect(g.verticalHidden).toBe(true);
  expect(g.listOverflow).toBe('auto');expect(g.workspaceOverflow).toBe('auto');expect(g.listRange).toBeGreaterThan(0);expect(g.workspaceRange).toBeGreaterThan(0);expect(g.card.bottom).toBeLessThanOrEqual(g.configuration.y);expect(g.configuration.bottom).toBeLessThanOrEqual(g.input.y);expect(g.input.bottom).toBeLessThan(g.preview.y);
  for(const id of ['wwCcAvailableSearch','wwCcAvailableOrigin','wwCcAvailableQuantity','wwCcAvailableSort','wwCcAvailableExpand','wwCcAvailableCollapse']){const r=await page.locator('#'+id).boundingBox();expect(r.y).toBeGreaterThan(g.card.y);expect(r.y+r.height).toBeLessThanOrEqual(g.list.y);expect(r.x+r.width).toBeLessThanOrEqual(g.card.right);}
  if(stage==='after'){expect(g.card.height).toBeGreaterThanOrEqual(400);expect(g.listClient).toBeGreaterThan(200);}else expect(g.card.height).toBe(200);
  await capture(`narrow-${width}`);
  const scrolled=await page.locator('#wwCcAvailableList').evaluate(e=>{e.scrollTop=e.scrollHeight;return e.scrollTop;});expect(scrolled).toBeGreaterThan(0);expect(await page.locator('#wwCcEditorGrid').evaluate(e=>e.scrollTop)).toBe(0);
  if(stage==='after')await capture(`list-scrolled-${width}`);
  await page.locator('#wwCcEditorGrid').evaluate(e=>e.scrollTop=e.scrollHeight);const workspaceTop=await page.locator('#wwCcEditorGrid').evaluate(e=>e.scrollTop);expect(workspaceTop).toBeGreaterThan(0);
  const preview=await page.locator('#wwCcEditorPreviewCard').boundingBox(),workspace=await page.locator('#wwCcEditorGrid').boundingBox();expect(preview.y+preview.height).toBeLessThanOrEqual(workspace.y+workspace.height);
  if(stage==='after')await capture(`workspace-scrolled-${width}`);
  evidence.narrow.push({width,...g,actualListScroll:scrolled,actualWorkspaceScroll:workspaceTop});
 }
 expect(await protectedState(page)).toEqual(protectedBefore);
 await page.setViewportSize({width:1280,height:800});await frame(page);await page.locator('#wwCcAvailableSearch').fill('no-matches-for-status-typography');await expect(page.locator('#wwCcAvailableStatus')).toBeVisible();
 evidence.statusFont=await page.locator('#wwCcAvailableStatus').evaluate(e=>getComputedStyle(e).fontSize);
 const expectedSize=parseFloat(evidence.desktop[0].rootFont)*(stage==='before'?.72:.7);
 for(const g of [...evidence.desktop,...evidence.narrow])for(const label of g.labels)expect(parseFloat(label.fontSize)).toBeCloseTo(expectedSize,2);
 expect(parseFloat(evidence.statusFont)).toBeCloseTo(expectedSize,2);
 // Paired historical before/after comparisons run in the local evidence builder.
 // This checked-in regression also runs on a fresh checkout without local captures.
 fs.writeFileSync(evidencePath(`${stage}-${theme}.json`),JSON.stringify(evidence,null,2)+'\n');
});
