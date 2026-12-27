// Optional populated owner-UAT browser: real calculations from synthetic fixtures.
const { chromium } = require('@playwright/test');
const { allOperations } = require('./calculated_channels_information');
const { registerLocalBackend, wrapLocalAPI } = require('./local_backend_transport');
registerLocalBackend('31542');
(async () => {
  const browser = await chromium.launch({ headless: process.argv.includes('--check') }); let workspaceId;
  try {
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:31543', viewport: { width: 1440, height: 1000 } }); wrapLocalAPI(context.request);
    const page = await context.newPage(); await page.goto('/index.html'); workspaceId = await page.evaluate(() => currentWorkspaceId());
    const d = await allOperations(page);
    if (process.argv.includes('--historical')) {
      await page.locator('#mainNavRecordingDetailsBtn').click(); await page.locator(`#wwRdRecordingList [data-source-id="${d.a}"]`).click();
      await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click(); await page.locator('#wwRdNfInput').fill('60'); await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
      await page.waitForFunction(id => ww.calculatedChannels.get(id)?.frequency_staleness?.state === 'stale', d.created.rms.id); await page.locator('#mainNavCalculatedChannelsBtn').click();
    }
    await page.locator(`.ww-cc-navigator-row[data-calculated-id="${d.created.rms.id}"]`).click();
    console.log('Slice 1D UAT: http://127.0.0.1:31543/index.html; 16 real saved results covering all 14 operations, from three synthetic recordings.');
    console.log('Close this demo browser to delete only its own temporary workspace. No owner recordings are used.');
    if (process.argv.includes('--check')) await browser.close(); else await new Promise(resolve => browser.once('disconnected', resolve));
  } finally {
    if (browser.isConnected()) await browser.close();
    if (workspaceId) { const response = await fetch(`http://127.0.0.1:31542/api/v1/workspaces/${workspaceId}`, { method: 'DELETE' }); if (![200,204,404].includes(response.status)) throw new Error('Demo cleanup failed: ' + response.status); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
