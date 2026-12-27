// Optional real saved-result UAT from synthetic fixtures. No owner recordings.
const { chromium } = require('@playwright/test');
const { allOperations } = require('./calculated_channels_information');
const { registerLocalBackend, wrapLocalAPI } = require('./local_backend_transport');
const path = require('node:path'), fs = require('node:fs');
registerLocalBackend('31542');
(async () => {
  const browser = await chromium.launch({ headless: process.argv.includes('--check') }); let workspace;
  try {
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:31543', viewport: { width: 1440, height: 1000 } }); wrapLocalAPI(context.request);
    const page = await context.newPage(); await page.goto('/index.html'); workspace = await page.evaluate(() => currentWorkspaceId()); const d = await allOperations(page);
    const select = async c => { await page.locator(`.ww-cc-navigator-row[data-calculated-id="${c.id}"]`).click(); await page.waitForFunction(id => document.getElementById('wwCcWaveformChart').dataset.calculatedId === id && document.getElementById('wwCcWaveformBody').dataset.state === 'available', c.id); };
    if (process.argv.includes('--historical')) {
      await page.locator('#mainNavRecordingDetailsBtn').click(); await page.locator(`#wwRdRecordingList [data-source-id="${d.a}"]`).click(); await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click(); await page.locator('#wwRdNfInput').fill('60'); await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
      await page.waitForFunction(id => ww.calculatedChannels.get(id)?.frequency_staleness?.state === 'stale', d.created.rms.id); await page.locator('#mainNavCalculatedChannelsBtn').click();
    }
    if (process.argv.includes('--screenshots')) {
      const out = path.resolve(__dirname, '../../.local-data/slice1e-evidence'); fs.mkdirSync(out, { recursive: true });
      for (const theme of ['light', 'dark']) for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: width === 1440 ? 1000 : 800 }); await page.evaluate(t => PowerwaveTheme.setTheme(t), theme);
        await select(d.created.three_phase_apparent_power); await page.locator('#wwCcWaveformCard').evaluate(e => e.scrollTop = 0); await page.screenshot({ path: path.join(out, `power-metadata-height-${theme}-${width}.png`) });
        await page.locator('#wwCcWaveformCard').evaluate(e => e.scrollTop = e.scrollHeight); await page.screenshot({ path: path.join(out, `power-scrolled-${theme}-${width}.png`) });
        await select(d.created.rms); await page.locator('#wwCcWaveformCard').evaluate(e => e.scrollTop = 0); await page.screenshot({ path: path.join(out, `${process.argv.includes('--historical') ? 'historical' : 'demo'}-${theme}-${width}.png`) });
      }
    }
    await select(d.created.rms);
    console.log('Slice 1E UAT: http://127.0.0.1:31543/index.html; 16 saved API-created results covering all 14 operations, three synthetic recordings.');
    console.log('Close this separate demo browser to delete only its own workspace. Use --historical for saved 50Hz versus current 60Hz.');
    if (process.argv.includes('--check')) await browser.close(); else await new Promise(resolve => browser.once('disconnected', resolve));
  } finally {
    if (browser.isConnected()) await browser.close();
    if (workspace) { const r = await fetch(`http://127.0.0.1:31542/api/v1/workspaces/${workspace}`, { method: 'DELETE' }); if (![200,204,404].includes(r.status)) throw new Error('Demo cleanup failed: ' + r.status); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
