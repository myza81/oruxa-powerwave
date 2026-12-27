const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
const {test,expect}=require('./support/test');
const {populate,addUnresolved,seedLarge}=require('./support/calculated_channels_navigator');
const {expectTrueSubscripts}=require('./support/electrical_notation_helpers');
const path=require('node:path');const fs=require('node:fs');
const properties=['fontFamily','fontSize','fontWeight','lineHeight','padding','margin','gap','borderRadius','borderTopWidth','borderBottomWidth','borderColor','backgroundColor','color','outlineStyle','outlineColor','outlineWidth','outlineOffset','scrollbarWidth','scrollbarColor'];
async function styles(page,selectors) {
  return page.evaluate(({selectors,properties})=>Object.fromEntries(Object.entries(selectors).map(([name,selector])=>{
    const el=document.querySelector(selector);if(!el)throw new Error('Missing '+selector);
    return [name,{...Object.fromEntries(properties.map(p=>[p,getComputedStyle(el)[p]])),height:el.getBoundingClientRect().height}];
  })),{selectors,properties});
}
async function states(page,selector) {
  const el=page.locator(selector).first();
  const read=()=>el.evaluate(e=>Object.fromEntries(['backgroundColor','color','outlineStyle','outlineWidth','outlineColor','outlineOffset'].map(p=>[p,getComputedStyle(e)[p]])));
  await el.hover();const hover=await read();await el.focus();await page.mouse.move(0,0);const focus=await read();
  await el.evaluate(e=>e.blur());return {hover,focus};
}
async function keyboardFocus(page,selector) {
  await page.keyboard.press('Tab');
  const el=page.locator(selector).first();await el.focus();
  expect(await el.evaluate(e=>e.matches(':focus-visible'))).toBe(true);
  const result=await el.evaluate(e=>Object.fromEntries(['outlineStyle','outlineWidth','outlineColor','outlineOffset'].map(p=>[p,getComputedStyle(e)[p]])));
  await el.evaluate(e=>e.blur());return result;
}
for(const theme of ['light','dark'])for(const size of [{width:1440,height:1000},{width:1280,height:800}]){
  test(`navigator Recording Details computed parity ${theme} ${size.width}`,async({page})=>{
    test.setTimeout(60000);
    await page.setViewportSize(size);await page.addInitScript(theme=>localStorage.setItem('powerwave.theme',theme),theme);
    const ids=await populate(page);
    await page.locator('#mainNavRecordingDetailsBtn').click();
    await expandAllRecordings(page);await page.locator('#wwRdRecordingList .ww-rd-recording-item').first().click();
    await expect(page.locator('#wwRdGroupsBody .ww-rd-group-item').first()).toBeVisible();
    await installRecordingDetailsStyleProbe(page);
    const rd=await styles(page,{heading:'#pageRecordingDetails .ww-rd-panel-title',search:'#wwRdSearch',sort:'#ic03RdSortProbe',filter:'#wwRdGroupKindFilter .ww-rd-filter-btn',row:'#ic03RdRowProbe',name:'#wwRdRecordingList .ww-rd-recording-item-name',meta:'#wwRdRecordingList .ww-rd-recording-item-meta',group:'#wwRdGroupsBody .ww-rd-group-item',groupName:'#wwRdGroupsBody .ww-rd-group-name',toolbar:'#pageRecordingDetails .ww-rd-toolbar',filters:'#wwRdGroupKindFilter',list:'#ic03RdListProbe'});
    const rowStates=await states(page,'#wwRdRecordingList .ww-rd-recording-item[aria-selected="false"]');
    const groupStates=await states(page,'#wwRdGroupsBody .ww-rd-group-item');
    const rdKeyboard={row:await keyboardFocus(page,'#wwRdRecordingList .ww-rd-recording-item'),group:await keyboardFocus(page,'#wwRdGroupsBody .ww-rd-group-item')};
    // Capture the selected row with the pointer outside it.
    const selected=await styles(page,{row:'#wwRdRecordingList .ww-rd-recording-item[aria-selected="true"]'});

    await page.screenshot({path:evidencePath(`recording-details-${theme}-${size.width}.png`)});
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    const cc=await styles(page,{heading:'#wwCcOriginalHeading',search:'#wwCcNavigatorSearch',sort:'#wwCcNavigatorSort',filter:'#wwCcNavigatorFilters .ww-rd-filter-btn',row:'.ww-cc-navigator-row',name:'.ww-cc-navigator-row .ww-rd-recording-item-name',meta:'.ww-cc-navigator-quantity',group:'.ww-cc-navigator-group-header',groupName:'.ww-cc-navigator-group-header .ww-rd-group-name',toolbar:'#wwCcFoundation .ww-rd-toolbar',filters:'#wwCcNavigatorFilters',list:'#wwCcNavigatorList'});
    for(const key of ['heading','search','sort','filter','name','meta','toolbar','filters','list']) {
      for(const property of properties)expect(cc[key][property],`${key}.${property}`).toBe(rd[key][property]);
    }
    for(const key of ['row','group','groupName'])for(const property of ['fontFamily','fontSize','fontWeight','lineHeight','padding','gap'])expect(cc[key][property],`${key}.${property}`).toBe(rd[key][property]);
    expect(await states(page,'.ww-cc-navigator-row')).toEqual(rowStates);
    const headerStates=await states(page,'.ww-cc-navigator-group-header');
    expect(headerStates.hover).toEqual(groupStates.hover);
    // Sticky headers need an opaque panel background to cover scrolling rows.
    // RD's non-sticky group rows inherit the same painted panel colour.
    expect({...headerStates.focus,backgroundColor:groupStates.focus.backgroundColor}).toEqual(groupStates.focus);
    const ccKeyboard={row:await keyboardFocus(page,'.ww-cc-navigator-row'),group:await keyboardFocus(page,'.ww-cc-navigator-group-header')};
    expect(ccKeyboard.row).toEqual(rdKeyboard.row);
    // Inset focus follows the recording rows; it stays inside a sticky header
    // at the scroll edge. RD's padded group list uses a zero-offset outline.
    expect({...ccKeyboard.group,outlineOffset:rdKeyboard.group.outlineOffset}).toEqual(rdKeyboard.group);
    expect(ccKeyboard.group.outlineOffset).toBe('-2px');
    await page.locator(`.ww-cc-navigator-row[data-calculated-id="${ids.created.voltage.id}"]`).click();await page.mouse.move(0,0);
    const currentSelected=await styles(page,{row:'.ww-cc-navigator-row[aria-selected="true"]'});
    for(const p of ['backgroundColor','outlineColor','outlineWidth','outlineStyle','outlineOffset'])expect(currentSelected.row[p]).toBe(selected.row[p]);
    const geometry=await page.evaluate(()=>({scale:visualViewport.scale,dpr:devicePixelRatio,viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,panels:[...document.querySelectorAll('#wwCcSavedView > .ww-cc-foundation-panel')].map(e=>e.getBoundingClientRect().toJSON()),rows:[...document.querySelectorAll('.ww-cc-navigator-row')].map(e=>({width:e.clientWidth,scroll:e.scrollWidth,height:e.getBoundingClientRect().height})),filterHeight:document.getElementById('wwCcNavigatorFilters').getBoundingClientRect().height}));
    expect(geometry.scale).toBe(1);expect(geometry.dpr).toBe(1);expect(geometry.panels[0].width).toBe(260);expect(geometry.panels).toHaveLength(2);expect(geometry.panels[0].bottom).toBe(geometry.panels[1].bottom);expect(geometry.scroll).toBe(geometry.viewport);
    for(const row of geometry.rows)expect(row.scroll).toBeLessThanOrEqual(row.width);
    await page.screenshot({path:evidencePath(`navigator-${theme}-${size.width}.png`)});
    await addUnresolved(page,ids.created.voltage.id);
    await page.locator('#wwCcNavigatorSearch').fill('missing');
    await expect(page.locator('[data-recording-key="unresolved"]')).toBeVisible();
    await page.screenshot({path:evidencePath(`unresolved-${theme}-${size.width}.png`)});
    await page.locator('#wwCcNavigatorSearch').fill('pulu RMS');await page.locator('#wwCcNavigatorSort').selectOption('name-desc');await page.locator('#wwCcNavigatorFilters [data-filter="Voltage"]').click();
    await page.screenshot({path:evidencePath(`search-filter-${theme}-${size.width}.png`)});
    await page.locator('#wwCcNavigatorSearch').fill('');await page.locator('#wwCcNavigatorFilters [data-filter="All"]').click();
    await page.evaluate(id=>wwSetChannelDisplayName(id,'Alpha Voltage','Long display name for engineering waveform review with a complete tooltip and stable identity'),ids.created.voltage.id);
    await page.locator('#wwCcNavigatorSearch').fill('long display');
    const long=page.locator(`.ww-cc-navigator-row[data-calculated-id="${ids.created.voltage.id}"] .ww-rd-recording-item-name`);
    expect(await long.evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);await expect(long).toHaveAttribute('title',/complete tooltip/);
    await page.screenshot({path:evidencePath(`long-name-${theme}-${size.width}.png`)});
    await page.locator('#wwCcNavigatorSearch').fill('');
    // Keep malformed projection rows separate from the large fixture.
    await page.evaluate(()=>{for(const id of [...ww.calculatedChannels.keys()])if(id.startsWith('nav-'))wwCalculatedChannelsRemove(id);});
    await seedLarge(page,ids.created.voltage.id);
    const before=await page.locator('#wwCcNavigatorSearch').boundingBox();
    await page.locator('#wwCcNavigatorList').evaluate(e=>e.scrollTop=180);
    expect(await page.locator('#wwCcNavigatorList').evaluate(e=>e.scrollTop)).toBe(180);
    expect(await page.locator('#wwCcNavigatorSearch').boundingBox()).toEqual(before);
    const sticky=await page.evaluate(a=>{const list=document.getElementById('wwCcNavigatorList');return {header:document.querySelector('[data-recording-key="recording:'+a+'"] .ww-cc-navigator-group-header').getBoundingClientRect().top,list:list.getBoundingClientRect().top,padding:parseFloat(getComputedStyle(list).paddingTop),body:document.scrollingElement.scrollTop};},ids.a);
    expect(Math.abs(sticky.header-sticky.list-sticky.padding)).toBeLessThan(1);expect(sticky.body).toBe(0);
    expect(await page.locator('#wwCcWaveformCard').evaluate(e=>e.scrollTop)).toBe(0);
    await page.screenshot({path:evidencePath(`large-${theme}-${size.width}.png`)});
    fs.writeFileSync(evidencePath(`computed-${theme}-${size.width}.json`),JSON.stringify({viewport:size,theme,rd,cc,rowStates,groupStates,rdKeyboard,ccKeyboard,selected,currentSelected,geometry,sticky},null,2));
  });
}
test('real L-L generated names use shared notation with visible true subscripts',async({page})=>{
  const {routeConfig}=require('./support/relay_import_helpers');await routeConfig(page);await page.goto('/index.html');
  await page.locator('#wwRdUploadBtn').click();
  const file=path.resolve(__dirname,'../backend/tests/fixtures/comtrade/line_to_line_multibay');
  await page.locator('#uploadModalFile_0').setInputFiles(file+'.cfg');await page.locator('#uploadModalFile_1').setInputFiles(file+'.dat');
  await page.locator('#uploadModalSubmitBtn').click();await page.locator('#uploadModalOverlay').waitFor({state:'hidden'});
  await page.evaluate(async()=>{
    const url=apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId()+'/calculated-channels/line-to-line-voltage';
    const readiness=await (await fetch(url+'/readiness')).json();const context=readiness.find(r=>r.display_name==='KPDN1');
    const result=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({engineering_context_id:context.engineering_context_id,output:'all_three'})});
    if(!result.ok)throw new Error(await result.text());await wwFetchCalculatedChannels();
  });
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(3);
  await expectTrueSubscripts(page.locator('.ww-cc-navigator-row .ww-electrical-symbol'),3);
  await expect(page.locator('.ww-cc-navigator-row .ww-rd-recording-item-name').first()).toContainText('KPDN1 V');
  await page.screenshot({path:evidencePath('electrical-notation.png')});
});
