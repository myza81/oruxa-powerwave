const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const { showNew, showSaved } = require('./support/calculated_channels_layer1');
const fs = require('node:fs'), path = require('node:path');
const output = path.resolve(__dirname, '../.local-data/slice1e-evidence'); fs.mkdirSync(output, { recursive: true });
const row = (page, id) => page.locator(`.ww-cc-navigator-row[data-calculated-id="${id}"]`);
const body = page => page.locator('#wwCcWaveformBody');
const chart = page => page.locator('#wwCcWaveformChart');
async function select(page, calc) {
  await row(page, calc.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'available');
  await expect(chart(page)).toHaveAttribute('data-calculated-id', calc.id);
  await expect(body(page)).toHaveAttribute('data-calculated-id', calc.id);
}
async function plotted(page) {
  return chart(page).evaluate(e => ({ x: Array.from(e.data[0].x), y: Array.from(e.data[0].y), meta: e.data[0].meta, uid: e.data[0].uid, name: e.data[0].name, color: e.data[0].line.color, xaxis: e.layout.xaxis, unit: document.getElementById('wwCcWaveformUnit').textContent, height: e._fullLayout.height, width: e._fullLayout.width }));
}

test('all 14 actual saved waveforms match selected identity, samples, units and shared time mapping', async ({ page }) => {
  test.setTimeout(120000); const d = await allOperations(page); const requests = [];
  page.on('request', r => { if (r.url().includes('/api/')) requests.push({ method: r.method(), url: r.url() }); });
  for (const calc of Object.values(d.created)) {
    await select(page, calc); const actual = await plotted(page);
    const url = requests.filter(r => r.url.includes(`/calculated-channels/${calc.id}/waveform`)).at(-1)?.url;
    expect(url).toBeTruthy(); const response = await page.request.get(url); expect(response.status()).toBe(200); const saved = await response.json();
    expect(actual.uid).toBe(calc.id); expect(actual.meta).toBe(`${calc.id}::${calc.name}`); expect(actual.y).toEqual(saved.values); expect(actual.unit).toBe(saved.unit || 'Unit n/a');
    const expected = await page.evaluate(({ id, native }) => { const offset = wwAlignmentOffsetForDisplaySourceId(id), group = wwTimeGroupIdForDisplaySourceId(id); return native.map(t => wwElapsedToPlotlyX(group, wwSourceElapsedToViewportTime(t, offset))); }, { id: calc.id, native: saved.time });
    expect(actual.x).toEqual(expected); expect(actual.color).toBe(await page.evaluate(c => wwColorForChannel(c.id, c.name), calc));
    expect(saved.returned_point_count).toBe(calc.sample_count);
  }
  expect(requests.every(r => r.method === 'GET')).toBe(true); expect(requests.filter(r => r.url.includes('/waveform')).every(r => r.url.includes('/calculated-channels/'))).toBe(true);
  expect(await page.evaluate(() => [...ww.displayed.keys()])).toEqual([]);
});

test('initial empty, selection hidden by filters and independent Operations preserve the saved waveform', async ({ page }) => {
  await page.goto('/index.html'); await page.locator('#mainNavCalculatedChannelsBtn').click(); await expect(body(page)).toHaveAttribute('data-state', 'empty');
  const d = await allOperations(page); await select(page, d.created.rms); const before = await plotted(page); const calls = [];
  page.on('request', r => { if (r.url().includes('/waveform')) calls.push(r.url()); });
  // Layer 1 views: the saved waveform is released while New Calculation is shown (nothing is read for it there) and read once when Saved Channels returns.
  await page.locator('#wwCcNavigatorSearch').fill('no result'); await showNew(page); await page.locator('[data-cc-category="signal"]').click(); expect(calls).toEqual([]);
  await showSaved(page); await expect(body(page)).toHaveAttribute('data-state', 'available'); expect(calls).toHaveLength(1);
  await page.locator('#wwCcNavigatorCollapse').click(); expect(await plotted(page)).toEqual(before); expect(calls).toHaveLength(1);
  await page.locator('#wwCcNavigatorSearch').fill(''); await page.locator('#wwCcNavigatorExpand').click(); await row(page, d.created.rms.id).click(); expect(calls).toHaveLength(1);
});

test('rename, colour and theme reuse data; event-relative and clock axes use shared authorities', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); const c = d.created.line_to_line_voltage; await select(page, c); const original = await plotted(page); const calls = [];
  page.on('request', r => { if (r.url().includes('/waveform')) calls.push(r.url()); });
  await page.evaluate(c => { wwSetChannelDisplayName(c.id, c.name, 'Owner L-L alias'); wwSetChannelColorOverride(c.id, c.name, '#bd31ce'); PowerwaveTheme.setTheme('dark'); }, c);
  await expect(page.locator('#wwCcWaveformLabel')).toContainText('Owner L-L alias'); await expect.poll(() => chart(page).evaluate(e => e.data[0].line.color)).toBe('#bd31ce');
  expect((await plotted(page)).y).toEqual(original.y); expect(calls).toEqual([]);
  // Existing backend t0 API, then the existing workspace synchronization read.
  const syncUrl = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/${d.workspaceId}/synchronization/t0`;
  const applied = await page.request.put(syncUrl, { data: { source_id: d.a, t0_workspace_time: 0.2 } }); expect(applied.status(), await applied.text()).toBe(200);
  // Launch the ordinary asynchronous refresh and observe its committed state;
  // no CDP-held promise is needed to drive an application-owned lifecycle.
  await page.evaluate(() => { void wwFetchSynchronizationStateForWorkspace(); });
  await expect.poll(() => page.evaluate(() => wwT0ForGroup(wwTimeGroupIdForDisplaySourceId(wwCcNavigator.selectedId)))).toBe(0.2);
  await expect.poll(() => chart(page).evaluate(e => e.layout.xaxis.title.text)).toBe('Event Time (s)');
  expect((await plotted(page)).x).toEqual(original.x.map(t => t - 0.2)); expect(calls).toEqual([]);
  const cleared = await page.request.delete(syncUrl + '?source_id=' + d.a); expect(cleared.status()).toBe(204);
  await page.evaluate(() => { void wwFetchSynchronizationStateForWorkspace(); });
  await expect.poll(() => page.evaluate(() => wwT0ForGroup(wwTimeGroupIdForDisplaySourceId(wwCcNavigator.selectedId)))).toBe(null);
  await page.evaluate(() => wwSetTimeMode('absolute', true));
  await expect.poll(() => chart(page).evaluate(e => e.layout.xaxis.tickmode)).toBe('array'); expect((await plotted(page)).x).toEqual(original.x); expect(calls).toEqual([]);
});

test('loading, out-of-order response and failed selected channel never expose another waveform', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); let release; const gate = new Promise(r => release = r);
  // Test-only removal of cancellation for A proves the generation fence as well
  // as ordinary abort support; no production fetch behavior is altered.
  await page.evaluate(id => { const original = window.fetch; window.fetch = (url, options) => {
    if (String(url).includes('/calculated-channels/' + id + '/waveform')) return original(url, { ...options, signal: undefined }).then(response => { window.slice1eLateDone = true; return response; });
    return original(url, options);
  }; }, d.created.rms.id);
  await page.route(`**/calculated-channels/${d.created.rms.id}/waveform?**`, async route => { const response = await route.fetch(); await gate; await route.fulfill({ response }); });
  await row(page, d.created.rms.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'loading'); await expect(chart(page)).toBeHidden();
  await select(page, d.created.rocof); const before = await plotted(page); release(); await expect.poll(() => page.evaluate(() => window.slice1eLateDone)).toBe(true); await expect(chart(page)).toHaveAttribute('data-calculated-id', d.created.rocof.id); expect(await plotted(page)).toEqual(before);
  await page.route(`**/calculated-channels/${d.created.reverse_polarity.id}/waveform?**`, route => route.fulfill({ status: 503, json: { detail: { code: 'saved_result_unavailable', message: 'Synthetic saved result service unavailable.' } } }));
  await row(page, d.created.reverse_polarity.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'unavailable'); await expect(body(page)).toHaveAttribute('data-error-code', 'saved_result_unavailable'); await expect(chart(page)).toBeHidden();
  await expect(page.locator('#wwCcWaveformStatus')).toHaveText('Synthetic saved result service unavailable.');
});

test('removal and reset during retrieval reject late responses; empty response is explicit', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); let release; const gate = new Promise(r => release = r);
  await page.route(`**/calculated-channels/${d.created.rms.id}/waveform?**`, async route => { const response = await route.fetch(); await gate; await route.fulfill({ response }); });
  await row(page, d.created.rms.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'loading');
  await page.evaluate(id => wwCalculatedChannelsRemove(id), d.created.rms.id); await expect(body(page)).toHaveAttribute('data-state', 'removed'); release(); await expect(chart(page)).toBeHidden();
  // Explicit malformed/empty saved-response fixture, not an engineering result.
  await page.route(`**/calculated-channels/${d.created.rocof.id}/waveform?**`, route => route.fulfill({ json: { calculated_channel_id: d.created.rocof.id, time: [], values: [], unit: 'Hz/s', start_time: 0, end_time: 0 } }));
  await row(page, d.created.rocof.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'empty-data'); await expect(chart(page)).toBeHidden();
  let releaseReset; const resetGate = new Promise(r => releaseReset = r);
  await page.route(`**/calculated-channels/${d.created.reverse_polarity.id}/waveform?**`, async route => { const response = await route.fetch(); await resetGate; await route.fulfill({ response }); });
  await row(page, d.created.reverse_polarity.id).click(); await expect(body(page)).toHaveAttribute('data-state', 'loading');
  await page.evaluate(() => wwClearWorkspace({ resetSourceBounds: true })); releaseReset();
  // Finish the deliberately delayed handlers before context teardown. Assert
  // reset state after their late responses, without suppressing route errors.
  await page.unrouteAll({ behavior: 'wait' });
  await expect(body(page)).toHaveAttribute('data-state', 'empty'); await expect(chart(page)).not.toHaveAttribute('data-calculated-id');
});

test('served units follow the shared Waveform policy and unavailable PU never mislabels engineering samples', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); const c = d.created.line_to_line_voltage;
  await page.evaluate(() => { void wwApplyUnitMode('engineering'); }); await select(page, c);
  await expect(page.locator('#wwCcWaveformUnit')).toHaveText('kV'); const physical = await plotted(page);
  await page.evaluate(() => { void wwApplyUnitMode('per_unit'); }); await expect(page.locator('#wwCcWaveformUnit')).toHaveText('pu');
  const normalized = await plotted(page); const response = await page.request.get(`http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/${d.workspaceId}/calculated-channels/${c.id}/waveform?unit_mode=per_unit&point_budget=4000`);
  expect(normalized.y).toEqual((await response.json()).values); expect(normalized.x).toEqual(physical.x);
  await select(page, d.created.addition); await expect(page.locator('#wwCcWaveformUnit')).toHaveText('kV'); await expect(page.locator('#wwCcWaveformLabel')).toContainText('PU unavailable');
  await select(page, d.created.current); await expect(page.locator('#wwCcWaveformUnit')).toHaveText('kA');
  const base = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/${d.workspaceId}`;
  const groupsUrl = base + '/sources/' + d.a + '/measurement-groups';
  for (const group of await (await page.request.get(groupsUrl)).json()) if (group.kind === 'current') {
    expect((await page.request.patch(groupsUrl + '/' + group.id, { data: { status: 'confirmed' } })).status()).toBe(200);
    const configured = await page.request.put(groupsUrl + '/' + group.id + '/current-config', { data: { method: 'manual', manual_ibase_ka: 2, base_reference_side: 'primary' } }); expect(configured.status(), await configured.text()).toBe(200);
  }
  const configured = await page.request.put(base + '/calculated-channels/' + d.created.current.id + '/per-unit-config', { data: { mode: 'manual', current_base_value: 4, current_base_unit: 'kA', base_reference_side: 'primary' } }); expect(configured.status(), await configured.text()).toBe(200);
  await page.evaluate(id => { void wwRefreshWaveformDisplayBasis(new Set([id])); }, d.created.current.id);
  await expect(page.locator('#wwCcWaveformUnit')).toHaveText('pu');
  const currentResponse = await page.request.get(base + '/calculated-channels/' + d.created.current.id + '/waveform?unit_mode=per_unit&point_budget=4000');
  expect((await plotted(page)).y).toEqual((await currentResponse.json()).values);
});

module.exports = { select, plotted };
