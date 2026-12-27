const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, leave, protection, candidates, raw, session, frame } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');
test('power local interactions and twelve sessions retain bounded resources and metadata-only request counts', async ({ page }) => {
    test.setTimeout(180000); await page.setViewportSize({ width: 1440, height: 1000 });
    await page.addInitScript(() => {
        const callbacks = new Map(); window.powerResources = { active: 0, adds: 0, beforeUnload: 0, mutation: 0, resize: 0 };
        const owned = () => /calculated-channels-editor(?:-layout|-navigator|-operands|-power)?\.js/.test(new Error().stack);
        const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
        EventTarget.prototype.addEventListener = function(type, callback, ...args) { if (owned() && !callbacks.has(callback)) { callbacks.set(callback, type); powerResources.active++; powerResources.adds++; if (type === 'beforeunload') powerResources.beforeUnload++; } return add.call(this, type, callback, ...args); };
        EventTarget.prototype.removeEventListener = function(type, callback, ...args) { if (owned() && callbacks.has(callback)) { callbacks.delete(callback); powerResources.active--; if (type === 'beforeunload') powerResources.beforeUnload--; } return remove.call(this, type, callback, ...args); };
        for (const [name, key] of [['MutationObserver', 'mutation'], ['ResizeObserver', 'resize']]) { const Native = window[name]; window[name] = class extends Native { constructor(callback) { super(callback); if (owned()) powerResources[key]++; } }; }
    });
    const d = await setup(page), before = await protection(page), dto = { ...d.pairs, candidates_needing_confirmation: candidates(d, 'cross_source').candidates_needing_confirmation };
    const requests = []; page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push({ url: r.url(), method: r.method() }); });
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    const initial = await page.evaluate(() => ({ ...powerResources, subscribers: wwSignalCatalogue.listeners.size }));
    await page.evaluate(() => { window.powerScans = { count: 0, original: wwSignalCatalogueList }; wwSignalCatalogueList = (...args) => { if (/calculated-channels-editor-navigator\.js/.test(new Error().stack)) powerScans.count++; return powerScans.original(...args); }; });
    const times = { target: [], assign: [], automaticPair: [], candidateConfirm: [], manualTransition: [] }, cycles = [];
    const timed = async (kind, action) => { const start = performance.now(); await action(); await frame(page); times[kind].push(performance.now() - start); };
    for (let i = 0; i < 12; i++) {
        await open(page, ['active_power', 'reactive_power', 'apparent_power'][i % 3]);
        await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        const scans = await page.evaluate(() => powerScans.count);
        await choose(page, raw(d.a)); await timed('target', () => page.locator('[data-power-role=voltage]').click());
        await timed('assign', () => page.locator('#wwCcOperandAssign').click());
        await page.locator('#wwCcPowerChoose').click(); await timed('automaticPair', () => page.locator('#wwCcPowerPair').selectOption(dto.automatic_pairs[0].pair_id));
        await timed('manualTransition', () => page.locator('#wwCcPowerManual').click());
        await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption('presentation-candidate'); await timed('candidateConfirm', () => page.locator('#wwCcPowerConfirm').click());
        expect(await page.evaluate(() => powerScans.count)).toBe(scans);
        const occupied = await page.evaluate(() => ({ ...powerResources, subscribers: wwSignalCatalogue.listeners.size }));
        expect(occupied.active).toBe(initial.active + 1); expect(occupied.beforeUnload).toBe(1);
        expect(occupied.subscribers).toBe(initial.subscribers); expect(occupied.mutation).toBe(initial.mutation); expect(occupied.resize).toBe(initial.resize);
        await leave(page); const closed = await page.evaluate(() => ({ ...powerResources, subscribers: wwSignalCatalogue.listeners.size }));
        expect(closed.active).toBe(initial.active); expect(closed.beforeUnload).toBe(0); expect(closed.subscribers).toBe(initial.subscribers);
        cycles.push({ occupied, closed });
    }
    expect(requests).toHaveLength(12); expect(requests.every(r => r.method === 'GET' && r.url.endsWith('/vi-pairs'))).toBe(true); expect(await protection(page)).toEqual(before);
    const summary = Object.fromEntries(Object.entries(times).map(([key, values]) => { const sorted = [...values].sort((a, b) => a - b); return [key, { samples: values, medianMs: (sorted[5] + sorted[6]) / 2, p95Ms: sorted[11] }]; }));
    fs.writeFileSync(evidencePath('performance.json'), JSON.stringify({ initial, cycles, summary, requests, note: 'Finite local Playwright click-to-two-animation-frame samples include automation/render overhead. Discovery uses explicit DTO routes here; real transport evidence is separate. No universal latency guarantee, calculation or large-catalogue optimization claim.' }, null, 2));
});
