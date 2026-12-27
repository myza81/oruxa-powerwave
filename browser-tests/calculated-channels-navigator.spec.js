const { evidencePath } = require('./support/evidence_paths');
const {test,expect}=require('./support/test');
const {populate,addUnresolved,seedLarge}=require('./support/calculated_channels_navigator');
const row=(page,id)=>page.locator(`.ww-cc-navigator-row[data-calculated-id="${id}"]`);
const group=(page,key)=>page.locator(`.ww-cc-navigator-group[data-recording-key="${key}"]`);
const search=page=>page.locator('#wwCcNavigatorSearch');
const filter=(page,name)=>page.locator(`#wwCcNavigatorFilters [data-filter="${name}"]`);
const names=page=>page.locator('.ww-cc-navigator-row .ww-rd-recording-item-name').allTextContents();

test('recording identities, chained leaves, deduplication, multiple and unresolved sources',async({page})=>{
  const {a,b,created:c}=await populate(page);
  await expect(page.locator('.ww-cc-navigator-group')).toHaveCount(3);
  for(const id of [a,b])await expect(group(page,'recording:'+id).locator('.ww-rd-group-name')).toHaveText('PULU TEST');
  await expect(group(page,'recording:'+a).locator('.ww-cc-navigator-row')).toHaveCount(9);
  await expect(group(page,'recording:'+b).locator('.ww-cc-navigator-row')).toHaveCount(1);
  await expect(group(page,'multiple').locator('.ww-cc-navigator-row')).toHaveCount(2);
  expect(await row(page,c.chain.id).evaluate(e=>e.closest('section').dataset.recordingKey)).toBe('recording:'+a);
  expect(await row(page,c.dedup.id).evaluate(e=>e.closest('section').dataset.recordingKey)).toBe('recording:'+a);
  await addUnresolved(page,c.voltage.id);
  await expect(group(page,'unresolved').locator('.ww-cc-navigator-row')).toHaveCount(7);
  await expect(group(page,'multiple').locator('.ww-cc-navigator-row')).toHaveCount(2);
  // Read-only presentation corruption fixtures: never sent to the backend.
  await page.evaluate(b=>{ww.sourceChannelsData.delete(b);wwSignalCataloguePublish({type:'removed',origin:'raw',keys:[]});},b);
  await expect(group(page,'recording:'+b)).toHaveCount(0);
  await expect(group(page,'multiple')).toHaveCount(0);
  await expect(group(page,'unresolved').locator('.ww-cc-navigator-row')).toHaveCount(10);
  await page.evaluate(id=>wwCalculatedChannelsRemove(id),c.voltage.id);
  await expect(group(page,'unresolved').locator('.ww-cc-navigator-row')).toHaveCount(12);
  await page.evaluate(()=>wwCalculatedChannelsReplaceAll([]));
  await expect(page.locator('.ww-cc-navigator-group')).toHaveCount(0);
  await expect(page.locator('#wwCcNavigatorList')).toContainText('No calculated channels yet.');
});

test('AND search, aliases, canonical names, operation, units, filters, counts and expansion restoration',async({page})=>{
  const {a,created:c}=await populate(page);
  await page.locator('#wwCcNavigatorCollapse').click();
  await expect(group(page,'recording:'+a).locator('button')).toHaveAttribute('aria-expanded','false');
  await search(page).fill('  pUlU   rMs curr  ');
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(1);
  await expect(row(page,c.current.id)).toBeVisible();
  await expect(page.locator('#wwCcNavigatorCount')).toHaveText('1 / 12');
  await expect(group(page,'recording:'+a).locator('.ww-cc-navigator-group-count')).toHaveText('1 / 9');
  await search(page).fill('absolute pu');
  await expect(row(page,c.other.id)).toBeVisible();
  await search(page).fill('power'); await filter(page,'Power').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(3);
  expect(await page.locator('.ww-cc-navigator-quantity').allTextContents()).toEqual(expect.arrayContaining(['Active Power','Reactive Power','Apparent Power']));
  await search(page).fill('RMS'); await filter(page,'Voltage').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(2);
  await search(page).fill('nothing-matches');
  await expect(page.locator('.ww-cc-navigator-group')).toHaveCount(0);
  await expect(page.locator('#wwCcNavigatorList')).toContainText('No matching');
  await search(page).fill(''); await filter(page,'All').click();
  await expect(group(page,'recording:'+a).locator('button')).toHaveAttribute('aria-expanded','false');
  await page.locator('#wwCcNavigatorExpand').click();
  await page.evaluate(id=>wwSetChannelDisplayName(id,'Alpha Voltage','Zulu renamed voltage'),c.voltage.id);
  await search(page).fill('zulu'); await expect(row(page,c.voltage.id)).toBeVisible();
  await search(page).fill('alpha'); await expect(row(page,c.voltage.id)).toBeVisible();
  await search(page).fill('');
  const asc=await group(page,'recording:'+a).locator('.ww-rd-recording-item-name').allTextContents();
  expect(asc.at(-1)).toBe('Zulu renamed voltage');
  await page.locator('#wwCcNavigatorSort').selectOption('name-desc');
  expect(await group(page,'recording:'+a).locator('.ww-rd-recording-item-name').allTextContents()).toEqual([...asc].reverse());
  await filter(page,'Other').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(2);
  await filter(page,'Current').click(); await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(1);
  // Identical aliases have a stable ID tiebreak in either sort direction.
  await filter(page,'Voltage').click();
  await page.evaluate(ids=>{for(const id of ids){const calc=ww.calculatedChannels.get(id);wwSetChannelDisplayName(id,calc.name,'Same alias');}},[c.voltage.id,c.chain.id,c.dedup.id]);
  const tied=()=>page.locator('.ww-cc-navigator-row').filter({has:page.locator('.ww-rd-recording-item-name',{hasText:/^Same alias$/})}).evaluateAll(es=>es.map(e=>e.dataset.calculatedId));
  const expected=[c.voltage.id,c.chain.id,c.dedup.id].sort();
  expect(await tied()).toEqual(expected);
  await page.locator('#wwCcNavigatorSort').selectOption('name-asc');expect(await tied()).toEqual(expected);
});

test('recording metadata updates retain group identity and expansion',async({page})=>{
  const {a,created:c}=await populate(page);
  await row(page,c.chain.id).click();await group(page,'recording:'+a).locator('button').click();
  await page.evaluate(a=>{ww.sourceChannelsData.get(a).source.station_name='UPDATED RECORDING';wwSignalCataloguePublish({type:'updated',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(a)});},a);
  await expect(group(page,'recording:'+a).locator('.ww-rd-group-name')).toHaveText('UPDATED RECORDING');
  await expect(group(page,'recording:'+a).locator('button')).toHaveAttribute('aria-expanded','false');
  expect(await page.evaluate(()=>wwCcNavigator.selectedId)).toBe(c.chain.id);
  await search(page).fill('updated chained');await expect(row(page,c.chain.id)).toBeVisible();
});

test('page entry refreshes cleared presentation while display-only Clear retains definitions and selection',async({page})=>{
  const {created:c}=await populate(page);
  await page.evaluate(calc=>wwSetChannelDisplayName(calc.id,calc.name,'Temporary display alias'),c.voltage);
  await row(page,c.voltage.id).click();
  await expect(row(page,c.voltage.id).locator('.ww-rd-recording-item-name')).toHaveText('Temporary display alias');
  await page.locator('#mainNavWaveformBtn').click();
  await page.evaluate(()=>wwClearWorkspace());
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(row(page,c.voltage.id).locator('.ww-rd-recording-item-name')).toHaveText('Alpha Voltage');
  expect(await page.evaluate(()=>wwCcNavigator.selectedId)).toBe(c.voltage.id);
  expect(await page.evaluate(()=>ww.calculatedChannels.size)).toBe(12);
});

test('hundreds of chained rows: bounded catalogue work and measured interaction',async({page},info)=>{
  test.setTimeout(60000);
  const {created:c}=await populate(page);
  await page.evaluate(()=>{window.navCatalogueCalls=0;const original=wwSignalCatalogueList;wwSignalCatalogueList=function(...args){if(new Error().stack.includes('calculated-channels-navigator.js'))window.navCatalogueCalls++;return original(...args);};});
  const smallTiming=await page.evaluate(()=>{
    const field=document.getElementById('wwCcNavigatorSearch');const values=[];
    for(let i=0;i<12;i++){const t=performance.now();field.value=i%2?'':'RMS';field.dispatchEvent(new Event('input'));values.push(performance.now()-t);}
    return values;
  });
  await seedLarge(page,c.voltage.id);
  const results=[];
  for(let i=0;i<7;i++) {
    const start=performance.now();await search(page).fill('load channel 04');
    // Partial AND matching also includes 0004, 0040…0049, 0104, etc.
    await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(114);
    results.push({action:'search',ms:performance.now()-start});
    const clear=performance.now();await search(page).fill('');await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(512);
    results.push({action:'clear',ms:performance.now()-clear});
  }
  expect(await page.evaluate(()=>navCatalogueCalls)).toBe(1);
  // Presentation refresh must reuse provenance, without another catalogue scan.
  await page.evaluate(id=>wwSetChannelDisplayName(id,'Alpha Voltage','Performance alias'),c.voltage.id);
  await expect(row(page,c.voltage.id).locator('.ww-rd-recording-item-name')).toHaveText('Performance alias');
  expect(await page.evaluate(()=>navCatalogueCalls)).toBe(1);
  const timing=await page.evaluate(()=>{
    const field=document.getElementById('wwCcNavigatorSearch');const values=[];
    for(let i=0;i<12;i++){const t=performance.now();field.value=i%2?'':'load channel 04';field.dispatchEvent(new Event('input'));values.push(performance.now()-t);}
    return {synchronousRenderMs:values,nodes:document.querySelectorAll('.ww-cc-navigator-row').length,listeners:wwSignalCatalogue.listeners.size};
  });
  const evidence={fixture:'500 metadata-only synthetic chained projection rows plus 12 real API definitions; 401 samples per original recording',smallTiming,results,timing};
  require('node:fs').writeFileSync(evidencePath('slice1b-performance.json'),JSON.stringify(evidence,null,2));
  await info.attach('navigator-performance.json',{body:JSON.stringify(evidence,null,2),contentType:'application/json'});
});
