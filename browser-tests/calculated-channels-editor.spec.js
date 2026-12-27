const { installEditorResourceProbe, assertEditorResources } = require('./support/editor_resource_probe');
const {openOperation,showNew,showSaved}=require('./support/calculated_channels_layer1');
const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const fs = require('node:fs'), path = require('node:path');

const view = page => page.locator('#wwCcEditor');
const session = page => page.evaluate(() => wwCcDraftWorkspace.session);
async function open(page, id) {
  await openOperation(page, id);
  await expect(view(page)).toBeVisible(); await expect.poll(async () => (await session(page))?.operationId).toBe(id);
}
async function fresh(page) { await page.goto('/index.html?ccEditor=foundation'); await page.locator('#mainNavCalculatedChannelsBtn').click(); await page.waitForLoadState('networkidle'); }
async function populated(page) {
  const d = await allOperations(page); await fresh(page); await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(16); return d;
}
async function styles(page, selector) {
  return page.locator(selector).first().evaluate(e => { const s = getComputedStyle(e); return Object.fromEntries(['fontFamily','fontSize','fontWeight','lineHeight','padding','borderRadius','borderTopWidth','borderTopColor','backgroundColor','color'].map(k => [k,s[k]])); });
}
async function state(page) {
  return page.evaluate(() => ({ selected: wwCcNavigator.selectedId, search: document.getElementById('wwCcNavigatorSearch').value,
    filter: document.querySelector('#wwCcNavigatorFilters [aria-pressed="true"]').dataset.filter, sort: document.getElementById('wwCcNavigatorSort').value,
    groups: [...document.querySelectorAll('.ww-cc-navigator-group-header')].map(e => [e.parentElement.dataset.recordingKey,e.getAttribute('aria-expanded')]),
    category: wwCcOperations.categoryId, operationSearch: document.getElementById('wwCcOperationsSearch').value, view: wwCcViews.view,
    width: document.getElementById('wwCcNavigatorResize').getAttribute('aria-valuenow'),
    displayed: [...ww.displayed.keys()] }));
}

test('repeated foundation open/cancel is bounded; only accepted Layer 1 return revalidation requests occur',async({page})=>{
  test.setTimeout(120000);
 await installEditorResourceProbe(page);
  const d=await populated(page);await page.locator(`.ww-cc-navigator-row[data-calculated-id="${d.created.rms.id}"]`).click();await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state','available');await page.waitForLoadState('networkidle');
  // Layer 1 refinement: the Saved Channels navigator is the scrollable list that must survive the editor cycle (its view is hidden meanwhile).
  const scrollBefore=await page.evaluate(()=>{for(const id of ['wwCcNavigatorList'])document.getElementById(id).scrollTop=100;return ['wwCcNavigatorList'].map(id=>document.getElementById(id).scrollTop);});
  expect(scrollBefore).toEqual([100]);
  const before=await state(page),subscribers=await page.evaluate(()=>wwSignalCatalogue.listeners.size),resources=await page.evaluate(()=>editorModuleResources);
  expect(resources).toMatchObject({mutationObservers:2,resizeObservers:3});const owned=await assertEditorResources(page);
  await page.evaluate(()=>{window.editorProbe={scans:0,original:wwSignalCatalogueList};wwSignalCatalogueList=(...args)=>{editorProbe.scans++;return editorProbe.original(...args);};});
  const requests=[];page.on('request',r=>{if(r.url().includes('/api/')&&!/\/calculated-channels\/preflight|\/nominal-frequency$/.test(r.url()))requests.push({method:r.method(),url:r.url()});});const cycles=[];
  for(let i=0;i<20;i++){
    const n=requests.length,t=performance.now();await open(page,'rms');const opened=performance.now(),active=await session(page);expect(requests.length).toBe(n);
    await page.locator('#wwCcEditorCancel').click();await expect(page.locator('#wwCcEditor')).toBeHidden();
    // Back lands in New Calculation: nothing is read until Saved Channels is shown again, then exactly one saved-waveform read.
    expect(requests.slice(n)).toEqual([]);await showSaved(page);await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state','available');
    expect(requests.slice(n).filter(r=>r.url.includes('/waveform'))).toHaveLength(1);expect(requests.slice(n).every(r=>r.method==='GET')).toBe(true);
    expect(await page.evaluate(()=>wwSignalCatalogue.listeners.size)).toBe(subscribers);expect(await page.evaluate(()=>editorModuleResources)).toEqual(resources);await assertEditorResources(page,owned);expect(await session(page)).toBe(null);expect(await state(page)).toEqual({...before,category:'all'});expect(await page.evaluate(()=>['wwCcNavigatorList'].map(id=>document.getElementById(id).scrollTop))).toEqual(scrollBefore);
    cycles.push({session:active.sessionId,launchMs:opened-t,returnMs:performance.now()-opened,initializeMs:await page.evaluate(()=>performance.getEntriesByName('ww-cc-draft:initialize')[0].duration)});
  }
  expect(new Set(cycles.map(c=>c.session)).size).toBe(20);expect(await page.evaluate(()=>editorProbe.scans)).toBe(1);expect(requests.filter(r=>r.method!=='GET')).toEqual([]);
  await expect(view(page).locator('.js-plotly-plot')).toHaveCount(0);expect(await page.evaluate(()=>performance.getEntriesByName('ww-cc-draft:initialize').length)).toBe(1);
  await page.evaluate(()=>{wwSignalCatalogueList=editorProbe.original;});fs.writeFileSync(evidencePath('resources.json'),JSON.stringify({cycles,requests,subscribers,resources,scrollBefore,scrollRetained:true,catalogueScans:1,newEditorCharts:0,activeDraft:null,note:'2B-B adds one initial catalogue projection; later opens reuse it. Finite local cycles; UI latency includes browser actions and accepted saved-waveform revalidation, not a universal performance or leak guarantee.'},null,2));
});
