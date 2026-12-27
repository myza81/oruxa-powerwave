const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const fs = require('node:fs'), path = require('node:path');

test('large saved result uses existing peak-preserving display reduction and bounded interaction resources', async ({ page, context }) => {
  test.setTimeout(120000); const d = await allOperations(page); const samples = 120001;
  const cfg = ['INSPECTION LARGE,SYNTHETIC,1999','1,1A,0D','1,VA,A,,kV,1,0,0,-999999,999999,110,1,P','50','1',`10000,${samples}`,'06/03/2026,10:00:00.000000','06/03/2026,10:00:00.000000','ASCII','1'].join('\r\n') + '\r\n';
  const dat = Array.from({ length: samples }, (_, i) => [i + 1, i * 100, i === 12345 ? 999 : Math.sin(i * Math.PI / 100)].join(',')).join('\r\n') + '\r\n';
  await page.locator('#mainNavRecordingDetailsBtn').click(); await page.locator('#wwRdUploadBtn').click();
  await page.locator('#uploadModalFile_0').setInputFiles({ name: 'large.cfg', mimeType: 'application/octet-stream', buffer: Buffer.from(cfg) }); await page.locator('#uploadModalFile_1').setInputFiles({ name: 'large.dat', mimeType: 'application/octet-stream', buffer: Buffer.from(dat) }); await page.locator('#uploadModalSubmitBtn').click(); await page.locator('#uploadModalOverlay').waitFor({ state: 'hidden' });
  const large = await page.evaluate(async () => {
    const sid = [...ww.sourceChannelsData.keys()].at(-1);
    const r = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Large saved reverse polarity', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: sid, channel_name: 'VA' }] }) });
    if (!r.ok) throw new Error(await r.text()); const c = await r.json(); await wwFetchCalculatedChannels(); return c;
  });
  await page.locator('#mainNavCalculatedChannelsBtn').click(); await page.evaluate(() => { void wwApplyUnitMode('engineering'); });
  const reply = page.waitForResponse(r => r.url().includes(`/calculated-channels/${large.id}/waveform`)); const started = performance.now();
  await page.locator(`.ww-cc-navigator-row[data-calculated-id="${large.id}"]`).click(); const response = await reply; const raw = await response.body(); const served = JSON.parse(raw.toString()); await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available');
  const firstVisibleMs = performance.now() - started;
  expect(served.original_sample_count).toBe(samples); expect(served.representation).not.toBe('full'); expect(served.returned_point_count).toBeLessThan(samples); expect(Math.min(...served.values.filter(Number.isFinite))).toBe(-999);
  const metrics = () => page.evaluate(() => Object.fromEntries(performance.getEntriesByType('measure').filter(e => e.name.startsWith('ww-cc-inspection:')).map(e => [e.name, e.duration])));
  const initial = await metrics(), cdp = await context.newCDPSession(page); await cdp.send('Performance.enable');
  const heap = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'JSHeapUsedSize').value;
  const heapBefore = await heap(); const listeners = await page.evaluate(() => wwSignalCatalogue.listeners.size); const interactions = [];
  for (let i = 0; i < 12; i++) {
    const c = i % 2 ? large : d.created.rms; const start = performance.now(); await page.locator(`.ww-cc-navigator-row[data-calculated-id="${c.id}"]`).click(); await expect(page.locator('#wwCcWaveformChart')).toHaveAttribute('data-calculated-id', c.id); interactions.push({ elapsedMs: performance.now() - start, measures: await metrics() });
  }
  const calls = []; page.on('request', r => { if (r.url().includes('/waveform')) calls.push(r.url()); });
  await page.locator('#wwCcNavigatorResize').focus(); await page.keyboard.press('End'); await expect.poll(() => page.locator('#wwCcWaveformChart').evaluate(e => Math.abs(e._fullLayout.width - e.parentElement.clientWidth))).toBeLessThan(1);
  expect(calls).toEqual([]); expect(await page.evaluate(() => wwSignalCatalogue.listeners.size)).toBe(listeners);
  const memory = { heapBefore, heapAfter: await heap(), note: 'CDP live heap observations without forced GC; not a leak-proof or universal benchmark.' };
  await page.screenshot({ path: evidencePath('large-result.png') });
  fs.writeFileSync(evidencePath('performance.json'), JSON.stringify({ samples, returned: served.returned_point_count, representation: served.representation, transferBodyBytes: raw.length, firstVisibleMs, responseTiming: response.request().timing(), initial, interactions, resize: await metrics(), memory, listenerCount: listeners, displayed: await page.evaluate(() => ww.displayed.size) }, null, 2));
  await cdp.detach();
});
