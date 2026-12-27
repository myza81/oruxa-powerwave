// Layer 1 New Calculation: the operation library is a category navigator and an operation grid; an operation item launches its configuration
// directly (the cancelable identity-only launch event first, the accepted builder otherwise). WW_CC_OPERATIONS stays the sole authority.
const { evidencePath } = require('./support/evidence_paths');
const {test,expect}=require('./support/test');
const {populate}=require('./support/calculated_channels_navigator');
const {openOperation,showSaved}=require('./support/calculated_channels_layer1');
const fs=require('node:fs');
const groups={basic:['reverse_polarity','absolute_value','multiply_constant','addition','subtraction'],signal:['rms','rocof'],voltage:['line_to_line_voltage'],single_phase_power:['active_power','reactive_power','apparent_power'],three_phase_power:['three_phase_active_power','three_phase_reactive_power','three_phase_apparent_power']};
const labels={basic:'Basic Operations',signal:'Signal Processing',voltage:'Voltage',single_phase_power:'Single-phase Power',three_phase_power:'Three-phase Power'};
const ids=Object.values(groups).flat();
const item=(page,id)=>page.locator(`[data-cc-operation="${id}"]`);
const category=(page,id)=>page.locator(`[data-cc-category="${id}"]`);
const search=page=>page.locator('#wwCcOperationsSearch');
async function open(page){await page.goto('/index.html');await page.locator('#mainNavCalculatedChannelsBtn').click();await expect(page.locator('#wwCcNewView')).toBeVisible();}

test('AND partial/name/category/description search spans categories and never changes the chosen category',async({page})=>{
  await open(page);await category(page,'signal').click();
  await search(page).fill('  sIgNaL   rM  ');await expect(page.locator('[data-cc-operation]')).toHaveCount(1);await expect(item(page,'rms')).toBeVisible();
  await search(page).fill('power REAct');await expect(page.locator('[data-cc-operation]')).toHaveCount(2);
  await search(page).fill('Power REAct 3φ');await expect(item(page,'three_phase_reactive_power')).toBeVisible();await expect(page.locator('[data-cc-operation]')).toHaveCount(1);
  await search(page).fill('voltage');await expect(item(page,'line_to_line_voltage')).toBeVisible();
  await search(page).fill('Hz/s');await expect(page.locator('[data-cc-operation]')).toHaveCount(1);await expect(item(page,'rocof')).toBeVisible();
  await search(page).fill('no-such-operation');await expect(page.locator('#wwCcOperationsList [role="status"]')).toHaveText('No matching operations.');
  expect(await page.evaluate(()=>wwCcOperations.categoryId)).toBe('signal');
  await search(page).fill('');await expect(page.locator('#wwCcOperationsHeading')).toHaveText('Signal Processing');await expect(page.locator('[data-cc-operation]')).toHaveCount(2);
});

test('small-library performance: no channel catalogue scan, inspection render or passive network traffic',async({page})=>{
  await open(page);
  // Exclude the ordinary initial synchronization chain from the operation-only probe.
  await page.waitForLoadState('networkidle');
  const requests=[];page.on('request',r=>{if(r.url().includes('/api/')&&!/\/calculated-channels\/preflight|\/nominal-frequency$/.test(r.url()))requests.push(r.url());});
  const result=await page.evaluate(()=>{
    let scans=0,mutations=0;const original=wwSignalCatalogueList;wwSignalCatalogueList=(...args)=>{scans++;return original(...args);};
    const observer=new MutationObserver(records=>mutations+=records.length);for(const selector of ['#wwCcNavigatorList','#wwCcWaveformCard'])observer.observe(document.querySelector(selector),{subtree:true,childList:true,attributes:true,characterData:true});
    const times=[];const input=document.querySelector('#wwCcOperationsSearch');
    for(let i=0;i<100;i++){const t=performance.now();input.value=i%2?'':'power react';input.dispatchEvent(new Event('input'));times.push(performance.now()-t);}
    const selection=[];for(const row of document.querySelectorAll('[data-cc-category]')){const t=performance.now();row.click();selection.push(performance.now()-t);}
    const switching=[];for(let i=0;i<20;i++){const t=performance.now();document.querySelector('[data-cc-category="'+(i%2?'all':'signal')+'"]').click();switching.push(performance.now()-t);}
    const records=observer.takeRecords();observer.disconnect();wwSignalCatalogueList=original;
    return {searchRenderMs:times,categoryMs:selection,switchingMs:switching,catalogueScans:scans,unrelatedMutations:mutations+records.length};
  });
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  expect(result.catalogueScans).toBe(0);expect(result.unrelatedMutations).toBe(0);expect(requests).toEqual([]);
  expect(Math.max(...result.searchRenderMs,...result.categoryMs,...result.switchingMs)).toBeLessThan(50);
  fs.writeFileSync(evidencePath('performance-and-requests.json'),JSON.stringify({...result,passiveApiRequests:requests},null,2));
});

