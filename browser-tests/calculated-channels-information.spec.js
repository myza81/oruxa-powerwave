const {test,expect}=require('./support/test');
const {populate,addUnresolved}=require('./support/calculated_channels_navigator');
const {showNew,showSaved,openInformation}=require('./support/calculated_channels_layer1');
const field=(page,key)=>page.locator(`[data-info-field="${key}"]`);
const row=(page,id)=>page.locator(`[data-calculated-id="${id}"]`);
async function settled(page){await openInformation(page);await expect(page.locator('#wwCcInformationBody')).toHaveAttribute('data-state','selected');await expect(field(page,'pu-status')).not.toHaveText('Loading…');}

test('metadata lookups are reused independently of Slice 1E saved-waveform retrieval',async({page})=>{
 await page.goto('/index.html');await page.locator('#mainNavCalculatedChannelsBtn').click();await showSaved(page);await openInformation(page);await expect(page.locator('#wwCcInformationBody')).toContainText('Select a calculated channel');
 const {created:c}=await populate(page);const requests=[];page.on('request',r=>{if(r.url().includes('/api/')&&!r.url().includes('/waveform'))requests.push({url:r.url(),method:r.method()});});
 await row(page,c.voltage.id).click();await settled(page);await row(page,c.second.id).click();await settled(page);const count=requests.length;
 await row(page,c.voltage.id).click();await settled(page);await page.locator('#wwCcNavigatorSearch').fill('Alpha');await page.locator('#wwCcNavigatorSearch').fill('');
 expect(requests.length).toBe(count);expect(requests.every(r=>r.method==='GET'&&r.url.endsWith('/per-unit-resolution'))).toBe(true);
 expect(await page.evaluate(()=>[...ww.displayed.keys()])).toEqual([]);
});
