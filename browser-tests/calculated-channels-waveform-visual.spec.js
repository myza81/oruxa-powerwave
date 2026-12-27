const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const { openInformation } = require('./support/calculated_channels_layer1');
const fs = require('node:fs'), path = require('node:path');

async function select(page, c) { await page.locator(`.ww-cc-navigator-row[data-calculated-id="${c.id}"]`).click(); await expect(page.locator('#wwCcWaveformChart')).toHaveAttribute('data-calculated-id', c.id); await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available'); }
async function geometry(page) { return page.evaluate(() => {
  const rect = id => document.getElementById(id).getBoundingClientRect().toJSON(), chart = document.getElementById('wwCcWaveformChart');
  return { information: rect('wwCcInformationCard'), waveform: chart.closest('section').getBoundingClientRect().toJSON(), plot: rect('wwCcWaveformPlot'), chart: rect('wwCcWaveformChart'), rendered: { width: chart._fullLayout.width, height: chart._fullLayout.height, innerHeight: chart._fullLayout._size.h }, viewport: { width: innerWidth, height: innerHeight, scale: visualViewport.scale }, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}); }
for (const theme of ['light', 'dark']) for (const size of [{ width: 1440, height: 1000 }, { width: 1280, height: 800 }]) {
  test(`Waveform Analysis presentation and responsive inspection ${theme} ${size.width}`, async ({ page }) => {
    test.setTimeout(90000); await page.setViewportSize(size); await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
    const d = await allOperations(page), c = d.created.line_to_line_voltage;
    await page.locator('#mainNavWaveformBtn').click(); await page.evaluate(() => { void wwApplyUnitMode('engineering'); });
    const toggle = page.locator(`tr.channel-row--toggle[data-source-id="${c.id}"]`); await toggle.click();
    await expect.poll(() => page.evaluate(id => { const e = [...ww.displayed.values()].find(e => e.channel.sourceId === id); return !!e?.panel.chartEl.data?.length; }, c.id)).toBe(true);
    const reference = await page.evaluate(id => { const e = [...ww.displayed.values()].find(e => e.channel.sourceId === id), p = e.panel.chartEl, trace = p.data[e.panel.channels.indexOf(e.channel)]; return { line: trace.line, type: trace.type, font: p.layout.font, grid: p.layout.xaxis.gridcolor, surface: p.layout.plot_bgcolor, unit: e.channel.unit }; }, c.id);
    await page.screenshot({ path: evidencePath(`waveform-analysis-${theme}-${size.width}.png`) });
    await toggle.click(); await page.locator('#mainNavCalculatedChannelsBtn').click(); await select(page, c);
    const current = await page.locator('#wwCcWaveformChart').evaluate(e => ({ line: e.data[0].line, type: e.data[0].type, font: e.layout.font, grid: e.layout.xaxis.gridcolor, surface: e.layout.plot_bgcolor, unit: document.getElementById('wwCcWaveformUnit').textContent }));
    expect(current).toEqual(reference); await expectTrueSubscripts(page.locator('#wwCcWaveformLabel .ww-electrical-symbol'));
    // Channel Information is collapsed by default: open it to compare the label with the metadata values, then collapse it again.
    await openInformation(page); expect(await page.locator('#wwCcWaveformLabel').evaluate(e => getComputedStyle(e).fontSize)).toBe(await page.locator('#wwCcInformationBody .ww-rd-config-value').first().evaluate(e => getComputedStyle(e).fontSize));
    await page.locator('#wwCcInformationToggle').click(); await expect(page.locator('#wwCcInformationCard')).toBeHidden();
    expect(await page.evaluate(() => ww.displayed.size)).toBe(0);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const normal = await geometry(page); expect(normal.overflow).toBe(0); expect(normal.viewport.scale).toBe(1); expect(normal.rendered.width).toBeCloseTo(normal.plot.width, 0); expect(normal.rendered.height).toBeCloseTo(normal.plot.height, 0);
    await page.screenshot({ path: evidencePath(`inspection-${theme}-${size.width}.png`) });
    const requests = []; page.on('request', r => { if (r.url().includes('/waveform')) requests.push(r.url()); });
    const before = await page.evaluate(() => { const c = document.getElementById('wwCcWaveformChart'); window.slice1eX = c.data[0].x; return { uid: c._fullLayout._uid, prepared: performance.getEntriesByName('ww-cc-inspection:prepare').at(-1).startTime, range: c.layout.xaxis.range }; });
    await page.locator('#wwCcNavigatorResize').focus(); await page.keyboard.press('End');
    await expect.poll(() => page.locator('#wwCcNavigatorPanel').evaluate(e => e.getBoundingClientRect().width)).toBe(500);
    await expect.poll(() => page.locator('#wwCcWaveformChart').evaluate(e => Math.abs(e._fullLayout.width - e.parentElement.clientWidth))).toBeLessThan(1);
    const widened = await geometry(page); expect(widened.overflow).toBe(0); expect(widened.plot.width).toBeLessThan(normal.plot.width);
    expect(await page.evaluate(() => { const c = document.getElementById('wwCcWaveformChart'); return { uid: c._fullLayout._uid, prepared: performance.getEntriesByName('ww-cc-inspection:prepare').at(-1).startTime, range: c.layout.xaxis.range, sameArray: c.data[0].x === window.slice1eX }; })).toEqual({ ...before, sameArray: true }); expect(requests).toEqual([]);
    await page.screenshot({ path: evidencePath(`widened-${theme}-${size.width}.png`) });
    const readonly = await page.locator('#wwCcWaveformChart').evaluate(e => ({ static: e._context.staticPlot, modebar: e._context.displayModeBar, drag: e.layout.dragmode, x: e.layout.xaxis.fixedrange, y: e.layout.yaxis.fixedrange })); expect(readonly).toEqual({ static: true, modebar: false, drag: false, x: true, y: true });
    const box = await page.locator('#wwCcWaveformChart').boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width * .7, box.y + box.height / 2); await page.mouse.up(); await page.mouse.wheel(0, -200); expect(await page.locator('#wwCcWaveformChart').evaluate(e => e.layout.xaxis.range)).toEqual(before.range);
    await page.locator('#wwCcNavigatorResize').press('Home'); const heights = [];
    for (const name of ['rms','rocof','three_phase_apparent_power']) { await select(page, d.created[name]); heights.push({ operation: name, ...await geometry(page) }); await page.screenshot({ path: evidencePath(`${name}-${theme}-${size.width}.png`) }); }
    await page.evaluate(c => wwSetChannelDisplayName(c.id, c.name, 'Long selected calculated channel name for engineering inspection'), c); await select(page, c); await page.screenshot({ path: evidencePath(`long-name-${theme}-${size.width}.png`) });
    let release; const gate = new Promise(r => release = r);
    await page.route(`**/calculated-channels/${d.created.absolute_value.id}/waveform?**`, async route => { const response = await route.fetch(); await gate; await route.fulfill({ response }); });
    await page.locator(`.ww-cc-navigator-row[data-calculated-id="${d.created.absolute_value.id}"]`).click(); await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'loading'); await page.screenshot({ path: evidencePath(`loading-${theme}-${size.width}.png`) }); release(); await select(page, d.created.absolute_value);
    await page.route(`**/calculated-channels/${d.created.rocof.id}/waveform?**`, route => route.fulfill({ status: 503, json: { detail: { code: 'synthetic_retrieval_failure', message: 'Saved waveform retrieval is temporarily unavailable (test fixture).' } } }));
    await page.locator(`.ww-cc-navigator-row[data-calculated-id="${d.created.rocof.id}"]`).click(); await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'unavailable'); await page.screenshot({ path: evidencePath(`failure-${theme}-${size.width}.png`) });
    fs.writeFileSync(evidencePath(`comparison-${theme}-${size.width}.json`), JSON.stringify({ reference, current, normal, widened, heights, readonly }, null, 2));
  });
}
