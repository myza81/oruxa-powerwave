const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
const {test,expect}=require('./support/test');
const fs=require('node:fs');const path=require('node:path');
const props=['fontFamily','fontSize','fontWeight','lineHeight','padding','margin','gap','borderRadius','borderTopWidth','borderColor','backgroundColor','color','scrollbarWidth','scrollbarColor'];
async function style(page,selector,keys=props){return page.locator(selector).first().evaluate((e,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(e)[k]])),keys);}
async function states(page,selector){const el=page.locator(selector).first();const read=()=>style(page,selector,['backgroundColor','color','opacity','outlineStyle','outlineWidth','outlineColor','outlineOffset']);await el.hover();const hover=await read();await el.focus();await page.mouse.move(0,0);const focus=await read();return {hover,focus};}

for(const theme of ['light','dark'])for(const size of [{width:1440,height:1000},{width:1280,height:800}]){
 test(`Operations Recording Details parity, fixed controls and long labels ${theme} ${size.width}`,async({page})=>{
  await page.setViewportSize(size);await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);await page.goto('/index.html');
  const fixture=path.resolve(__dirname,'../backend/tests/fixtures/comtrade/line_to_line_multibay');
  // Two real records ensure the reference row has the same ordinary divider
  // as RMS, rather than comparing it with the last-child divider exception.
  for(let i=0;i<2;i++){
    await page.locator('#wwRdUploadBtn').click();await page.locator('#uploadModalFile_0').setInputFiles(fixture+'.cfg');await page.locator('#uploadModalFile_1').setInputFiles(fixture+'.dat');await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  }
  await expandAllRecordings(page);await page.locator('#wwRdRecordingList .ww-rd-recording-item').first().click();
  await installRecordingDetailsStyleProbe(page);
  await page.locator('#ic03RdRowProbe').evaluate(e=>e.setAttribute('aria-selected','true'));
  const reference={heading:await style(page,'#wwRdGroupsPanel .ww-rd-panel-title'),search:await style(page,'#wwRdSearch'),row:await style(page,'#ic03RdRowProbe'),name:await style(page,'#wwRdRecordingList .ww-rd-recording-item-name'),group:await style(page,'#wwRdGroupsBody .ww-rd-group-item'),groupName:await style(page,'#wwRdGroupsBody .ww-rd-group-name'),list:await style(page,'#ic03RdListProbe')};
  await page.screenshot({path:evidencePath(`recording-details-${theme}-${size.width}.png`)});
  await page.locator('#wwRdGroupsBody .ww-rd-group-item').first().click();await page.locator('#wwRdTabGroupDetails').click();await page.locator('#wwRdVoltageEditBtn').click();
  reference.action=await style(page,'#wwRdVoltageApplyBtn');reference.actionStates=await states(page,'#wwRdVoltageApplyBtn');await page.locator('#wwRdVoltageCancelBtn').click();
  await page.locator('#mainNavCalculatedChannelsBtn').click();await expect(page.locator('#wwCcNavigatorCount')).toHaveText('0 / 0');
  await expect(page.locator('#wwCcLegacyCreateBtn')).toHaveCount(0);   // Layer 1 refinement: no Configure Operation step
  expect(await style(page,'#wwCcOperationsHeading')).toEqual(reference.heading);expect(await style(page,'#wwCcOperationsSearch')).toEqual(reference.search);
  // The category navigator keeps the Recording Details row, selection treatment and name typography.
  const category=await style(page,'[data-cc-category="basic"]');
  expect(category).toEqual(reference.row);
  // Operation labels (the category rows) are 0.75rem by owner decision; every other Recording Details name value is shared.
  expect(await style(page,'.ww-cc-category-row .ww-rd-recording-item-name')).toEqual({...reference.name,fontSize:'12px',lineHeight:'17.4px'});
  const list=await style(page,'#wwCcCategoryList');for(const key of ['padding','scrollbarWidth','scrollbarColor'])expect(list[key],key).toBe(reference.list[key]);
  // Operation items: flat buttons in the shared typography family; name semibold, symbol and description regular and dimmed.
  await page.locator('[data-cc-category="all"]').click();
  const typography=await page.evaluate(()=>{
    const items=[...document.querySelectorAll('[data-cc-operation]')];
    const read=(e,sel)=>{const s=getComputedStyle(e.querySelector(sel));return {weight:s.fontWeight,size:s.fontSize,family:s.fontFamily,color:s.color};};
    return {count:items.length,name:items.map(e=>read(e,'.ww-cc-op-name')),symbol:items.map(e=>read(e,'.ww-cc-op-symbol')),desc:items.map(e=>read(e,'.ww-cc-op-desc')),shadow:items.map(e=>getComputedStyle(e).boxShadow),radius:items.map(e=>getComputedStyle(e).borderRadius),background:items.map(e=>getComputedStyle(e).backgroundColor)};
  });
  expect(typography.count).toBe(14);
  for(const name of typography.name){expect(name.weight).toBe('600');expect(name.family).toBe(reference.name.fontFamily);}
  for(const part of [...typography.symbol,...typography.desc])expect(part.weight).toBe('400');
  expect(new Set(typography.shadow)).toEqual(new Set(['none']));expect(new Set(typography.radius)).toEqual(new Set(['0px']));   // flat items, not sub-cards
  // Keyboard modality (arrow movement between items) so that :focus-visible applies, as it does for a keyboard user.
  const rowFocus=page.locator('[data-cc-operation="rms"]');await page.locator('[data-cc-operation="rocof"]').focus();await page.keyboard.press('ArrowUp');await expect(rowFocus).toBeFocused();
  expect(await rowFocus.evaluate(e=>getComputedStyle(e).outlineStyle)).toBe('solid');
  const geometry=await page.evaluate(()=>({zoom:visualViewport.scale,widths:[...document.querySelectorAll('#wwCcNewView > .ww-cc-foundation-panel')].map(e=>e.getBoundingClientRect().width),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,rowHeight:document.querySelector('.ww-cc-category-row').getBoundingClientRect().height}));
  expect(geometry.zoom).toBe(1);expect(geometry.widths[0]).toBe(260);expect(geometry.widths[1]).toBeGreaterThan(360);expect(geometry.overflow).toBe(0);
  await page.screenshot({path:evidencePath(`operations-${theme}-${size.width}.png`)});
  const positions=()=>page.evaluate(()=>Object.fromEntries(['#wwCcOperationsHeading','#wwCcOperationsSearch'].map(s=>[s,document.querySelector(s).getBoundingClientRect().top])));
  const before=await positions();
  // Synthetic long-label layout probe only, not another supported operation.
  await page.locator('[data-cc-operation="line_to_line_voltage"] .ww-cc-op-name').evaluate(e=>e.textContent+=' — '+('Long operation label '.repeat(8)));
  expect(await page.locator('[data-cc-operation="line_to_line_voltage"] .ww-cc-op-name').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.screenshot({path:evidencePath(`long-label-${theme}-${size.width}.png`)});
  await page.locator('#wwCcOperationsList').evaluate(e=>{const filler=document.createElement('div');filler.style.height='1800px';e.append(filler);e.scrollTop=180;});
  expect(await page.locator('#wwCcOperationsList').evaluate(e=>e.scrollTop)).toBe(180);expect(await positions()).toEqual(before);
  expect(await page.locator('#wwCcNavigatorList').evaluate(e=>e.scrollTop)).toBe(0);expect(await page.locator('#wwCcCategoryList').evaluate(e=>e.scrollTop)).toBe(0);
  expect(await page.evaluate(()=>document.scrollingElement.scrollTop)).toBe(0);
  fs.writeFileSync(evidencePath(`computed-${theme}-${size.width}.json`),JSON.stringify({theme,size,reference,category,geometry,typography},null,2));
 });
}

test('Operations remain usable at the existing 900px and 640px responsive fallbacks',async({page})=>{
 for(const width of [900,640]){
  await page.setViewportSize({width,height:800});await page.goto('/index.html');await page.locator('#mainNavCalculatedChannelsBtn').click();
  await page.locator('[data-cc-category="all"]').click();await expect(page.locator('[data-cc-operation]')).toHaveCount(14);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  if(width===900)expect(await page.evaluate(()=>[...document.querySelectorAll('#wwCcNewView > .ww-cc-foundation-panel')].map(e=>e.getBoundingClientRect().width)[0])).toBe(260);
  if(width===640)await expect(page.locator('#wwCcFoundation')).toHaveAttribute('data-stacked','true');
  await page.locator('#wwCcOperationsSearch').fill('3φ');await expect(page.locator('[data-cc-operation]')).toHaveCount(3);
  await expect(page.locator('[data-cc-operation="three_phase_active_power"]')).toBeVisible();
  expect(await page.evaluate(()=>wwCcOperations.categoryId)).toBe('all');
  await page.screenshot({path:evidencePath(`responsive-${width}.png`)});
 }
});
