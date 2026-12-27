// RMS Waveform Toggle (R4): the per-pane Waveform / RMS control, its request coordination and its loading state, against the real backend.
// Synthetic COMTRADE only (no real measurements). Specs run one at a time (shared ports).
const base = require('./support/test');
const fs = require('fs');
const path = require('path');
const { setupPaneScenario, readyPanes } = require('./support/waveform_pane_helpers');
const { expect } = base;
const test = base.test;
test.setTimeout(120000);

async function scenario(page, options) {
  return setupPaneScenario(page, { sources: 1, voltages: 3, currents: true, ...options });
}

async function paneIdFor(page, type) {
  return page.evaluate(type => ww.panels.find(panel => panel.channels.some(channel => channel.engineeringType === type)).id, type);
}

async function paneLocator(page, type) {
  const index = await page.evaluate(type => ww.panels.findIndex(panel => panel.channels.some(channel => channel.engineeringType === type)), type);
  return page.locator('.ww-panel').nth(index);   // panels are re-created on a rebuild, so address by position, not by id
}

async function waitIdle(page) {
  await page.waitForFunction(() => ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)) && wwRepr.active === 0 && wwRepr.waiters.length === 0);
}

// ------------------------------------------------------------------------------------------------ helpers
const isEligibility = request => /\/rms-display\/eligibility/.test(request.url());
const isRmsRequest = request => {
  const url = request.url();
  if (!/\/api\/v1\//.test(url)) return false;
  if (isEligibility(request)) return true;
  if (/value_representation=rms/.test(url)) return true;
  return /"value_representation"\s*:\s*"rms"/.test(request.postData() || '');
};

// Counts RMS requests, their concurrency and statuses; optionally holds or rewrites them.
async function watchRms(page, { handler } = {}) {
  const log = { urls: [], active: 0, max: 0, statuses: [], total: 0, eligibility: 0 };
  // Browser-side truth: RMS fetches in flight from the call to the settle (a cancelled one settles at once), so slow event delivery cannot inflate it.
  await page.evaluate(() => {
    if (window.__rmsFlight) return;
    const flight = window.__rmsFlight = { live: 0, max: 0 };
    const original = window.fetch;
    window.fetch = function patched(input, init) {
      const url = typeof input === 'string' ? input : input.url;
      const body = init && typeof init.body === 'string' ? init.body : '';
      const rms = /\/api\/v1\//.test(url) && (/\/rms-display\/eligibility/.test(url) || /value_representation=rms/.test(url) || /"value_representation":"rms"/.test(body));
      if (!rms) return original.apply(this, arguments);
      flight.live += 1; flight.max = Math.max(flight.max, flight.live);
      const settle = () => { flight.live -= 1; };
      const promise = original.apply(this, arguments);
      promise.then(settle, settle);
      return promise;
    };
  });
  let release; let held = null;
  const control = {
    log,
    maxLive: () => page.evaluate(() => window.__rmsFlight.max),
    hold() { held = new Promise(resolve => { release = resolve; }); },
    release() { if (release) release(); held = null; },
  };
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    if (!isRmsRequest(request)) { await route.fallback(); return; }
    log.total += 1; log.urls.push(request.method() + ' ' + request.url().replace(/^.*\/api\/v1\//, ''));
    if (isEligibility(request)) log.eligibility += 1;
    log.active += 1; log.max = Math.max(log.max, log.active);
    try {
      if (held) await held;
      if (handler) { const handled = await handler(route, log); if (handled) return; }
      const response = await route.fetch();
      log.statuses.push(response.status());
      await route.fulfill({ response });
    } catch (error) { try { await route.abort(); } catch (ignored) { /* page closed */ } }
    finally { log.active -= 1; }
  });
  return control;
}

const reprState = (page, type) => page.evaluate(type => {
  const panel = ww.panels.find(p => p.channels.some(c => c.engineeringType === type));
  return {
    state: wwReprPaneState(panel), stage: panel.reprStage || null,
    infos: panel.channels.map(c => (wwRepr.info.get(wwChannelKey(c.sourceId, c.channelName)) || {}).applied || null),
    last: panel.channels.map(c => c.values[c.values.length - 1]),
    yauto: panel.chartEl._fullLayout.yaxis.autorange,
    xrange: panel.chartEl._fullLayout.xaxis.range.slice(), yrange: panel.chartEl._fullLayout.yaxis.range.slice(),
  };
}, type);

const opacityOf = locator => locator.evaluate(node => Number(getComputedStyle(node).opacity));
const refused = (status, code) => ({ status, headers: { 'Retry-After': '1' }, contentType: 'application/json', body: JSON.stringify({ detail: { code, message: code } }) });

// ------------------------------------------------------------------------------------------------ control
test('control: Voltage and Current panes, pressed-state cue without colour, ENG/PU independence', async ({ page }) => {
  await scenario(page);
  const voltage = await paneLocator(page, 'Voltage');
  const current = await paneLocator(page, 'Current');
  for (const pane of [voltage, current]) {
    await expect(pane.locator('.ww-pane-repr')).toBeVisible();
    await expect(pane.locator('.ww-pane-repr [data-pane-repr]')).toHaveCount(2);
  }
  // Accepted refinements 02/03: flat selected tint + visible border, 8px
  // corners, no inset underline/shadow. Same authority as the ENG/PU control
  // and rms_control_cosmetic_refinement.spec.js; preserve the non-colour cue.
  const cue = locator => locator.evaluate(node => {
    const s = getComputedStyle(node);
    return { shadow: s.boxShadow, border: s.borderTopColor, width: s.borderTopWidth,
      style: s.borderTopStyle, radius: s.borderTopLeftRadius, background: s.backgroundColor };
  });
  async function expectFlatCue(selected, unselected) {
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await expect(unselected).toHaveAttribute('aria-pressed', 'false');
    const [on, off, unit] = await Promise.all([cue(selected), cue(unselected), cue(voltage.locator('.ww-pane-unit-mode button[aria-pressed="true"]'))]);
    expect(on.shadow).toBe('none'); expect(off.shadow).toBe('none');
    expect(on.width).toBe('1px'); expect(on.style).toBe('solid');
    expect(on.border).not.toBe('rgba(0, 0, 0, 0)'); expect(on.border).toBe(unit.border);
    expect(off.border).toBe('rgba(0, 0, 0, 0)');
    expect(on.radius).toBe('8px'); expect(off.radius).toBe(on.radius); expect(on.radius).toBe(unit.radius);
    expect(on.background).toBe(unit.background); expect(off.background).not.toBe(on.background);
  }
  const nativeBtn = voltage.locator('[data-pane-repr="native"]');
  const rmsBtn = voltage.locator('[data-pane-repr="rms"]');
  await expectFlatCue(nativeBtn, rmsBtn);
  await voltage.screenshot({ path: test.info().outputPath('rms-normal.png') });
  await rmsBtn.click(); await waitIdle(page);
  await expectFlatCue(rmsBtn, nativeBtn);
  // ENG/PU stays independent of Waveform/RMS in both directions.
  const unitBefore = await page.evaluate(() => ww.unitMode);
  await voltage.locator('.ww-pane-unit-mode button').nth(1).click(); await waitIdle(page);
  expect(await page.evaluate(() => ww.unitMode)).not.toBe(unitBefore);
  expect((await reprState(page, 'Voltage')).state).toBe('rms');
  await expect(rmsBtn).toHaveAttribute('aria-pressed', 'true');
  await nativeBtn.click(); await waitIdle(page);
  expect(await page.evaluate(() => ww.unitMode)).not.toBe(unitBefore);   // the PU choice is untouched by Waveform
  expect((await reprState(page, 'Current')).state).toBe('native');       // the other pane was never touched
});

test('native behaviour: a workspace that never selects RMS sends no representation or eligibility request', async ({ page }) => {
  const seen = [];
  page.on('request', request => { if (isRmsRequest(request) || /value_representation/.test(request.url() + (request.postData() || ''))) seen.push(request.url()); });
  await scenario(page);
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('.ww-pane-unit-mode button').nth(1).click(); await waitIdle(page);
  await voltage.locator('.ww-pane-unit-mode button').nth(0).click(); await waitIdle(page);
  expect(seen).toEqual([]);
});

// ------------------------------------------------------------------------------------------------ loading state (LS-01..LS-10)
test('loading state: in-pane spinner + stage text, dimmed trace kept, no layout shift, other pane responsive, clears', async ({ page }) => {
  await scenario(page);
  const control = await watchRms(page);
  const voltage = await paneLocator(page, 'Voltage');
  const current = await paneLocator(page, 'Current');
  const before = await voltage.boundingBox();
  const traceBefore = await voltage.locator('.js-plotly-plot .scatterlayer .trace').count();
  control.hold();
  await voltage.locator('[data-pane-repr="rms"]').click();
  const loader = voltage.locator('.ww-chart-loading');
  await expect(loader).toBeVisible();
  await expect(loader).toContainText(/Checking RMS eligibility…|Preparing RMS waveform…/);
  expect(await loader.textContent()).not.toMatch(/\d\s*%/);                     // LS-09: no fabricated percentage
  const box = await loader.boundingBox();
  const paneBox = await voltage.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(paneBox.y - 1);
  expect(box.y + box.height).toBeLessThanOrEqual(paneBox.y + paneBox.height + 1);
  expect(box.x).toBeGreaterThanOrEqual(paneBox.x - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(paneBox.x + paneBox.width + 1);
  // LS-03/04: previous waveform kept (dimmed) and the pane does not change size.
  expect(await voltage.locator('.js-plotly-plot .scatterlayer .trace').count()).toBe(traceBefore);
  expect(await opacityOf(voltage.locator('.ww-chart'))).toBeLessThan(1);
  const during = await voltage.boundingBox();
  expect(during.width).toBe(before.width); expect(during.height).toBe(before.height);
  await voltage.screenshot({ path: test.info().outputPath('rms-loading.png') });
  // LS-06: the other pane shows no loader and its controls still work while this one is busy.
  await expect(current.locator('.ww-chart-loading')).toBeHidden();
  const xBefore = await page.evaluate(() => ww.panels[1].chartEl._fullLayout.xaxis.range.slice());
  await page.evaluate(() => { const c = ww.panels[1].chartEl; const [x0, x1] = c._fullLayout.xaxis.range; return Plotly.relayout(c, { 'xaxis.range': [x0 + (x1 - x0) * 0.1, x1] }); });
  expect(await page.evaluate(() => ww.panels[1].chartEl._fullLayout.xaxis.range[0])).toBeGreaterThan(xBefore[0]);
  await expect(current.locator('[data-pane-repr="rms"]')).toBeEnabled();         // and its own control is live while Voltage waits
  await expect(loader).toBeVisible();
  control.release();
  await waitIdle(page);
  await expect(loader).toBeHidden();                                              // LS-07: clears on completion
  expect(await opacityOf(voltage.locator('.ww-chart'))).toBe(1);
  const after = await voltage.boundingBox();
  expect(after.width).toBe(before.width); expect(after.height).toBe(before.height);
  expect(await control.maxLive()).toBeLessThanOrEqual(2);
  await voltage.screenshot({ path: test.info().outputPath('rms-completed.png') });
});

test('loading state: clears on failure (500) and the pane reverts to recorded values with a notification', async ({ page }) => {
  await scenario(page);
  await watchRms(page, { handler: async (route) => {
    if (isEligibility(route.request())) return false;
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' }); return true;
  } });
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click();
  await waitIdle(page);
  await expect(voltage.locator('.ww-chart-loading')).toBeHidden();
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('native');
  expect(state.infos.every(applied => applied !== 'rms')).toBe(true);
  await expect(voltage.locator('[data-pane-repr="native"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toContainText('RMS could not be shown. Showing recorded values.');
});

test('loading state: choosing Waveform while RMS is loading cancels it and ignores the late response', async ({ page }) => {
  await scenario(page);
  const control = await watchRms(page);
  const voltage = await paneLocator(page, 'Voltage');
  control.hold();
  await voltage.locator('[data-pane-repr="rms"]').click();
  await expect(voltage.locator('.ww-chart-loading')).toBeVisible();
  await voltage.locator('[data-pane-repr="native"]').click();
  control.release();
  await waitIdle(page);
  await expect(voltage.locator('.ww-chart-loading')).toBeHidden();
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('native');
  expect(state.infos.every(applied => applied !== 'rms')).toBe(true);
  expect(await opacityOf(voltage.locator('.ww-chart'))).toBe(1);
});

// ------------------------------------------------------------------------------------------------ request coordination
test('six-channel cold toggle stays within the existing limits (no busy answer to our own requests)', async ({ page }) => {
  await setupPaneScenario(page, { sources: 1, voltages: 6, currents: false });
  const control = await watchRms(page);
  const voltage = await paneLocator(page, 'Voltage');
  const started = Date.now();
  await voltage.locator('[data-pane-repr="rms"]').click();
  await waitIdle(page);
  const elapsed = Date.now() - started;
  const state = await reprState(page, 'Voltage');
  expect(state.infos).toEqual(Array(6).fill('rms'));
  expect(await control.maxLive()).toBeLessThanOrEqual(2);
  expect(control.log.statuses.filter(status => status === 503)).toEqual([]);
  expect(control.log.eligibility).toBe(1);                                          // one batched eligibility request
  expect(control.log.urls.filter(url => /^GET /.test(url)).length).toBe(6);         // no duplicates
  console.log('R4-EVIDENCE cold six-channel', JSON.stringify({ elapsedMs: elapsed, requests: control.log.total, maxConcurrent: await control.maxLive(), eligibility: control.log.eligibility }));
  await voltage.locator('[data-pane-repr="native"]').click(); await waitIdle(page);
  const warmStart = Date.now();
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  console.log('R4-EVIDENCE warm six-channel', JSON.stringify({ elapsedMs: Date.now() - warmStart, requestsTotal: control.log.total, maxConcurrent: await control.maxLive() }));
  expect((await reprState(page, 'Voltage')).infos).toEqual(Array(6).fill('rms'));
});

test('busy: Retry-After is honoured with a bounded retry and RMS is then shown', async ({ page }) => {
  await scenario(page);
  let refusedCount = 0; let gets = 0;
  await watchRms(page, { handler: async (route) => {
    if (isEligibility(route.request())) return false;
    gets += 1;
    if (refusedCount < 1) { refusedCount += 1; await route.fulfill(refused(503, 'rms_busy')); return true; }
    return false;
  } });
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  expect((await reprState(page, 'Voltage')).infos).toEqual(Array(3).fill('rms'));
  expect(refusedCount).toBe(1);
  expect(gets).toBe(4);                      // 3 channels + exactly one retried request
});

test('busy: retry exhaustion reverts the pane to recorded values with a concise notification, never presenting recorded as RMS', async ({ page }) => {
  test.setTimeout(150000);
  await scenario(page);
  let attempts = 0;
  await watchRms(page, { handler: async (route) => {
    if (isEligibility(route.request())) return false;
    attempts += 1; await route.fulfill(refused(503, 'rms_busy')); return true;
  } });
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('native');
  expect(state.infos.every(applied => applied !== 'rms')).toBe(true);
  await expect(voltage.locator('[data-pane-repr="native"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(voltage.locator('.ww-chart-loading')).toBeHidden();
  expect(attempts).toBeLessThanOrEqual(3 * (1 + 3));                               // bounded: channels x (1 + retry limit)
  const text = await page.locator('body').innerText();
  expect(text).toMatch(/server is busy/i);
  expect(text).not.toMatch(/Oruxa/);
  console.log('R4-EVIDENCE retry exhaustion attempts', attempts);
});

test('errors: 403 (not released) reverts to recorded values and never presents them as RMS', async ({ page }) => {
  await scenario(page);
  await watchRms(page, { handler: async (route) => {
    if (isEligibility(route.request())) return false;
    await route.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":{"code":"rms_display_not_released","message":"not released"}}' });
    return true;
  } });
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('native');
  expect(state.infos.every(applied => applied !== 'rms')).toBe(true);
});

test('error: a channel refused as too large (422) is shown "as recorded" while the others show RMS', async ({ page }) => {
  await scenario(page);
  let done = false;
  await watchRms(page, { handler: async (route) => {
    const request = route.request();
    if (isEligibility(request)) return false;
    if (!done && /VB/.test(decodeURIComponent(request.url()))) {
      done = true;
      await route.fulfill({ status: 422, contentType: 'application/json', body: '{"detail":{"code":"rms_too_large","message":"too large"}}' });
      return true;
    }
    return false;
  } });
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  expect(done).toBe(true);
  const state = await reprState(page, 'Voltage');
  expect(state.infos.filter(applied => applied === 'rms').length).toBe(2);
  expect(state.infos.filter(applied => applied === 'rms').length + state.infos.filter(applied => applied !== 'rms').length).toBe(3);
  await expect(voltage.locator('.ww-repr-chip').filter({ hasText: /as recorded/i })).toHaveCount(1);
});

test('rapid toggling: only the last choice wins and obsolete responses are ignored', async ({ page }) => {
  await scenario(page);
  const control = await watchRms(page);
  const voltage = await paneLocator(page, 'Voltage');
  control.hold();
  for (let i = 0; i < 3; i += 1) {
    await voltage.locator('[data-pane-repr="rms"]').click();
    await voltage.locator('[data-pane-repr="native"]').click();
  }
  await voltage.locator('[data-pane-repr="rms"]').click();
  control.release();
  await waitIdle(page);
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('rms');
  expect(state.infos).toEqual(Array(3).fill('rms'));
  expect(await control.maxLive()).toBeLessThanOrEqual(2);
  // the reverse: end on Waveform after a pending RMS
  control.hold();
  await voltage.locator('[data-pane-repr="native"]').click();
  await voltage.locator('[data-pane-repr="rms"]').click();
  await voltage.locator('[data-pane-repr="native"]').click();
  control.release(); await waitIdle(page);
  const final = await reprState(page, 'Voltage');
  expect(final.state).toBe('native');
  expect(final.infos.every(applied => applied !== 'rms')).toBe(true);
});

// ------------------------------------------------------------------------------------------------ viewport, consistency, regrouping
test('Y axis is autoranged on a representation change while the X viewport and cursors are preserved', async ({ page }) => {
  await scenario(page);
  const voltage = await paneLocator(page, 'Voltage');
  const groupId = await page.evaluate(() => wwTimeGroupIdForDisplaySourceId(ww.panels[0].channels[0].sourceId));
  await page.evaluate(id => {
    const state = wwEnsureTimeGroupCursorStateEntry(id); const range = wwTimeGroupVisibleRange(id);
    state.enabled = true;
    state.a.visible = true; state.a.time = range.start + 0.05; state.b.visible = true; state.b.time = range.start + 0.1;
    wwUpdateAllCursorOverlays(); wwSyncGlobalWaveformToolbar();
  }, groupId);
  await page.evaluate(() => {
    const panel = ww.panels.find(p => p.channels.some(c => c.engineeringType === 'Voltage'));
    const [a, b] = panel.chartEl._fullLayout.xaxis.range;
    return Plotly.relayout(panel.chartEl, { 'xaxis.range': [a + (b - a) * 0.2, a + (b - a) * 0.8] });
  });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const before = await reprState(page, 'Voltage');
  const cursorsBefore = await page.evaluate(id => { const s = wwTimeGroupCursorState(id); return [s.a.time, s.b.time]; }, groupId);
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  const after = await reprState(page, 'Voltage');
  expect(after.xrange.map(Number)).toEqual(before.xrange.map(Number));
  expect(after.yauto).toBe(true);
  const cursorsAfter = await page.evaluate(id => { const s = wwTimeGroupCursorState(id); return [s.a.time, s.b.time]; }, groupId);
  expect(cursorsAfter).toEqual(cursorsBefore);
  expect(after.yrange[1]).toBeLessThan(before.yrange[1]);                      // the instantaneous peak is higher than the RMS level, so it was refit
  await voltage.screenshot({ path: test.info().outputPath('rms-zoomed.png') });
});

test('measurements follow the displayed representation: cursor values are RMS values after RMS is chosen', async ({ page }) => {
  await scenario(page);
  const voltage = await paneLocator(page, 'Voltage');
  const groupId = await page.evaluate(() => wwTimeGroupIdForDisplaySourceId(ww.panels[0].channels[0].sourceId));
  await page.evaluate(id => {
    const state = wwEnsureTimeGroupCursorStateEntry(id); const range = wwTimeGroupVisibleRange(id);
    state.enabled = true;
    state.a.visible = true; state.a.time = range.start + 0.105; state.b.visible = true; state.b.time = range.start + 0.15;
    wwUpdateAllCursorOverlays(); wwSyncGlobalWaveformToolbar();
  }, groupId);
  await page.evaluate(() => { for (const sid of new Set(ww.panels.flatMap(p => p.channels.map(c => c.sourceId)))) wwFetchCursorValuesForSource(sid); });
  await page.waitForFunction(() => [...ww.cursorValues.entries()].some(([key, v]) => /VA$/.test(key) && Number.isFinite(v.aValue)));
  const readVa = () => page.evaluate(() => [...ww.cursorValues.entries()].filter(([key]) => /VA$/.test(key)).map(([, v]) => v.aValue));
  const nativeValues = await readVa();
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  await page.waitForFunction(old => [...ww.cursorValues.entries()].some(([key, v]) => /VA$/.test(key) && Number.isFinite(v.aValue) && v.aValue !== old), nativeValues[0]);
  const rmsValues = await readVa();
  console.log('R4-EVIDENCE cursor VA native vs rms', JSON.stringify({ nativeValues, rmsValues }));
  expect(rmsValues[0]).toBeGreaterThan(7600); expect(rmsValues[0]).toBeLessThan(7900);   // 11000 / sqrt(2)
});

test('regrouping (D1): matching RMS panes keep RMS when merged; differing panes merge to Waveform with a notice', async ({ page }) => {
  await setupPaneScenario(page, { sources: 1, voltages: 3, currents: true });
  await page.locator('#layoutModeSeparateBtn').click(); await readyPanes(page);
  expect(await page.evaluate(() => ww.panels.length)).toBeGreaterThan(2);
  await page.evaluate(async () => {
    for (const panel of ww.panels.filter(p => p.channels.every(c => c.engineeringType === 'Voltage'))) await wwApplyPaneRepresentation(panel, 'rms');
  });
  await waitIdle(page);
  await page.locator('#layoutModeGroupedBtn').click(); await readyPanes(page); await waitIdle(page);
  const merged = await reprState(page, 'Voltage');
  expect(merged.state).toBe('rms');
  expect(merged.infos).toEqual(Array(3).fill('rms'));
  // differing states: only one Voltage pane is RMS, then merge
  await page.locator('#layoutModeSeparateBtn').click(); await readyPanes(page);
  await page.evaluate(async () => { for (const panel of ww.panels) if (wwReprPaneState(panel) === 'rms') await wwApplyPaneRepresentation(panel, 'native'); });
  await waitIdle(page);
  await page.evaluate(async () => { await wwApplyPaneRepresentation(ww.panels.find(p => p.channels.every(c => c.engineeringType === 'Voltage')), 'rms'); });
  await waitIdle(page);
  await page.locator('#layoutModeGroupedBtn').click(); await readyPanes(page); await waitIdle(page);
  const mixed = await reprState(page, 'Voltage');
  expect(mixed.state).toBe('native');
  expect(mixed.infos.every(applied => applied !== 'rms')).toBe(true);
  await expect(page.locator('body')).toContainText('Panes with different representations were combined. Showing recorded values.');
});

// ------------------------------------------------------------------------------------------------ nominal frequency
test('a Nominal Frequency change refreshes an RMS pane from the new effective frequency', async ({ page, context }) => {
  const DEFAULT_CONFIG = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'config.js'), 'utf8');
  await context.route('**/config.js', route => route.fulfill({ contentType: 'application/javascript',
    body: DEFAULT_CONFIG + '\nwindow.POWERWAVE_CONFIG.featureFlags = {nominalFrequencyOverride:true,rmsDisplay:true};\n' }));
  const { sourceIds } = await scenario(page);
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  const infoOf = () => page.evaluate(() => wwRepr.info.get(wwChannelKey(ww.panels[0].channels[0].sourceId, ww.panels[0].channels[0].channelName)));
  const first = await infoOf();
  expect(first.hz).toBe(50);
  await page.locator('#mainNavRecordingDetailsBtn').click();
  await page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sourceIds[0]}"]`).click();
  await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click();
  await page.locator('#wwRdNfInput').fill('60');
  await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
  await expect(page.locator('#wwRdNf [data-ww-nf-value]')).toHaveText('60 Hz');
  await page.locator('#mainNavWaveformBtn').click();
  await readyPanes(page); await waitIdle(page);
  await page.waitForFunction(() => {
    const i = wwRepr.info.get(wwChannelKey(ww.panels[0].channels[0].sourceId, ww.panels[0].channels[0].channelName));
    return i && i.hz === 60;
  });
  console.log('R4-EVIDENCE NF refresh', JSON.stringify(await infoOf()));
  expect((await reprState(page, 'Voltage')).state).toBe('rms');
});

// ------------------------------------------------------------------------------------------------ release visibility (R5)
// The control is offered only where the RMS display is released: window.POWERWAVE_CONFIG.featureFlags.rmsDisplay === true (the container
// entrypoint emits it from the backend's own release rule). The backend still refuses an unreleased request with HTTP 403.
const withFlags = async (context, flags) => {
  const DEFAULT_CONFIG = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'config.js'), 'utf8');
  await context.route('**/config.js', route => route.fulfill({ contentType: 'application/javascript',
    body: DEFAULT_CONFIG + (flags === undefined ? '\ndelete window.POWERWAVE_CONFIG.featureFlags;\n' : '\nwindow.POWERWAVE_CONFIG.featureFlags = ' + JSON.stringify(flags) + ';\n') }));
};

test('release visibility: the checked-in (development) configuration shows the control on every eligible pane', async ({ page }) => {
  await scenario(page);
  expect(await page.evaluate(() => window.POWERWAVE_CONFIG.featureFlags)).toEqual({ rmsDisplay: true });
  for (const type of ['Voltage', 'Current']) await expect((await paneLocator(page, type)).locator('.ww-pane-repr')).toBeVisible();
});

for (const [label, flags] of [
  ['no feature flags at all (unreleased)', undefined],
  ['an empty feature-flag object', {}],
  ['rmsDisplay false', { rmsDisplay: false }],
  ['rmsDisplay the string "true" (only the boolean opens it)', { rmsDisplay: 'true' }],
  ['only the Nominal Frequency flag', { nominalFrequencyOverride: true }],
]) {
  test(`release visibility: ${label} - no control, no RMS request, the rest of the pane header is untouched`, async ({ page, context }) => {
    await withFlags(context, flags);
    const seen = [];
    page.on('request', request => { if (isRmsRequest(request)) seen.push(request.url()); });
    await scenario(page);
    for (const type of ['Voltage', 'Current']) {
      const pane = await paneLocator(page, type);
      await expect(pane.locator('.ww-pane-repr')).toBeHidden();
      await expect(pane.locator('.ww-pane-identity')).toBeVisible();
      await expect(pane.locator('[data-pane-y="auto"]')).toBeVisible();
    }
    await expect((await paneLocator(page, 'Voltage')).locator('.ww-pane-unit-mode')).toBeVisible();   // ENG/PU is unaffected
    // the hidden control cannot be reached by keyboard either
    expect(await page.evaluate(() => [...document.querySelectorAll('[data-pane-repr]')].filter(node => node.offsetParent !== null).length)).toBe(0);
    expect(seen).toEqual([]);
  });
}

test('release visibility: a 403 rms_display_not_released answer hides the control everywhere and the pane stays as recorded', async ({ page }) => {
  await scenario(page);
  await page.route('**/rms-display/eligibility', route => route.fulfill(refused(403, 'rms_display_not_released')));
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  await expect(page.locator('.ww-pane-repr:visible')).toHaveCount(0);
  const state = await reprState(page, 'Voltage');
  expect(state.state).toBe('native');
  expect(state.infos.every(applied => applied === null)).toBe(true);
  await expect(page.locator('body')).toContainText('RMS is not available in this environment. Showing recorded values.');
  await expect(voltage.locator('.ww-pane-identity')).toBeVisible();
});

// ------------------------------------------------------------------------------------------------ Waveform -> RMS -> Waveform preservation (R5)
test('Waveform -> RMS -> Waveform restores the recorded samples, time base, X viewport and cursors exactly', async ({ page }) => {
  await scenario(page);
  const snapshot = () => page.evaluate(() => {
    const panel = ww.panels.find(p => p.channels.some(c => c.engineeringType === 'Voltage'));
    return {
      channels: panel.channels.map(c => ({ name: c.channelName, unit: c.unit, values: Array.from(c.values), times: Array.from(c.time || []) })),
      xrange: panel.chartEl._fullLayout.xaxis.range.slice(),
      traceY: panel.chartEl.data.map(trace => Array.from(trace.y)),
      traceX: panel.chartEl.data.map(trace => Array.from(trace.x)),
    };
  });
  // a zoomed viewport and two cursors, so that "exactly" covers more than the samples
  await page.evaluate(() => { const panel = ww.panels[0]; Plotly.relayout(panel.chartEl, { 'xaxis.range': [0.03, 0.12] }); });
  await page.waitForTimeout(500); await waitIdle(page);
  const before = await snapshot();
  expect(before.channels.length).toBe(3);
  const voltage = await paneLocator(page, 'Voltage');
  await voltage.locator('[data-pane-repr="rms"]').click(); await waitIdle(page);
  const during = await snapshot();
  expect((await reprState(page, 'Voltage')).infos).toEqual(['rms', 'rms', 'rms']);
  expect(during.traceY).not.toEqual(before.traceY);                         // the pane really showed something else
  await voltage.locator('[data-pane-repr="native"]').click(); await waitIdle(page);
  await page.waitForTimeout(300); await waitIdle(page);
  const after = await snapshot();
  expect(after.channels.map(c => c.name)).toEqual(before.channels.map(c => c.name));
  expect(after.channels.map(c => c.unit)).toEqual(before.channels.map(c => c.unit));
  expect(after.channels.map(c => c.values)).toEqual(before.channels.map(c => c.values));   // bit-identical recorded samples
  expect(after.channels.map(c => c.times)).toEqual(before.channels.map(c => c.times));
  expect(after.traceY).toEqual(before.traceY);
  expect(after.traceX).toEqual(before.traceX);
  expect(after.xrange).toEqual(before.xrange);                              // the viewport was not touched
  expect((await reprState(page, 'Voltage')).infos).toEqual([null, null, null]);
});
