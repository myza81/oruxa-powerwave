const { installEditorResourceProbe, assertEditorResources } = require('./support/editor_resource_probe');
const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, leave, protection, raw, session, frame,  operations } = require('./support/calculated_channels_three_phase_assignment');
const fs = require('node:fs'), path = require('node:path');
test('three-phase twelve sessions: bounded shared resources, six-role local timings and discovery-only transport', async ({ page }) => {
    test.setTimeout(180000); await page.setViewportSize({ width: 1440, height: 1000 });
 await installEditorResourceProbe(page);
    const d = await setup(page), before = await protection(page); await page.waitForLoadState('networkidle');
    const requests = []; page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push({ method: r.method(), url: r.url() }); });
    const resources = () => page.evaluate(() => ({ ...threeResources, subscriptions: wwSignalCatalogue.listeners.size }));
    // Retain exact fixed callback ownership across sessions.
    const initial = await resources(); const owned=await assertEditorResources(page); expect(initial.mutation).toBe(2); expect(initial.resize).toBe(3); /* catalogue subscriptions: ownership (exactly the editor's nine module-lifetime ones) is asserted by assertEditorResources above; stability across sessions below */
    await page.evaluate(() => { window.threeScans = { count: 0, original: wwSignalCatalogueList }; wwSignalCatalogueList = (...args) => { if (/calculated-channels-editor-navigator\.js/.test(new Error().stack)) threeScans.count++; return threeScans.original(...args); }; });
    const times = { target: [], assign: [], replace: [], clear: [], automaticSet: [], manual: [] }, cycles = [], discoveryMs = [];
    const timed = async (name, action) => { const start = performance.now(); await action(); await frame(page); times[name].push(performance.now() - start); };
    for (let i = 0; i < 12; i++) {
        await open(page, operations[i % 3]); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        discoveryMs.push(await page.evaluate(() => performance.getEntriesByName('ww-cc-power:discovery').at(-1).duration));
        const scans = await page.evaluate(() => threeScans.count);
        await choose(page, raw(d.a, 'FIRST BAY VA'));
        await timed('target', () => page.locator('[data-power-role=pair1_voltage]').click());
        await timed('assign', () => page.locator('#wwCcOperandAssign').click());
        await choose(page, raw(d.b, 'SECOND BAY VA')); await timed('replace', () => page.locator('#wwCcOperandAssign').click());
        await timed('clear', () => page.locator('[data-power-clear=pair1_voltage]').click());
        await page.locator('#wwCcPowerChoose').click(); await timed('automaticSet', () => page.locator('#wwCcPowerPair').selectOption(d.pairs.three_phase_complete_sets[0].set_id));
        const automatic = await session(page); expect(automatic.occurrences).toHaveLength(6);
        await timed('manual', () => page.locator('#wwCcPowerManual').click()); expect((await session(page)).occurrences).toEqual(automatic.occurrences);
        expect(await page.evaluate(() => threeScans.count)).toBe(scans);
        const populated = await resources(); expect(populated.active).toBe(initial.active+1);await assertEditorResources(page,owned,true); expect(populated.beforeUnload).toBe(1);
        expect(populated.mutation).toBe(initial.mutation); expect(populated.resize).toBe(initial.resize); expect(populated.subscriptions).toBe(initial.subscriptions);
        await leave(page); const closed = await resources(); expect(closed.active).toBe(initial.active);await assertEditorResources(page,owned); expect(closed.beforeUnload).toBe(0);
        await expect(page.locator('#wwCcAvailableList [aria-disabled=true]')).toHaveCount(0); cycles.push({ populated, closed });
    }
    expect(requests).toHaveLength(12); expect(requests.every(r => r.method === 'GET' && r.url.endsWith('/vi-pairs'))).toBe(true);
    expect(await protection(page)).toEqual(before);
    const summary = Object.fromEntries(Object.entries(times).map(([key, values]) => { const sorted = [...values].sort((a, b) => a - b); return [key, { samples: values, medianMs: (sorted[5] + sorted[6]) / 2, p95Ms: sorted[11] }]; }));
    fs.writeFileSync(evidencePath('performance.json'), JSON.stringify({ initial, cycles, summary, discoveryMs, requests,
        note: 'Actual local Chromium click-to-two-frame samples include automation overhead. Network/JSON discovery duration is separate. No numerical correctness, universal latency or large-catalogue optimization claim.' }, null, 2));
});
