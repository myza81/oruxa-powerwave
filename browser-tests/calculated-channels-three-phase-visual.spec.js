const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, raw, session, frame, operations, roleIds, names, capture } = require('./support/calculated_channels_three_phase_assignment');
const { populateAvailable, openAvailable } = require('./support/calculated_channels_available');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const fs = require('node:fs'), path = require('node:path');
const viewports = [{ width: 1440, height: 1000 }, { width: 1280, height: 800 }, { width: 1100, height: 800 },
    { width: 944, height: 800 }, { width: 943, height: 800 }, { width: 800, height: 800 }, { width: 720, height: 800 }, { width: 640, height: 800 }];
const geometry = page => page.evaluate(() => {
    const rect = e => { const r = e.getBoundingClientRect(); return { width: r.width, height: r.height }; };
    const editor = document.getElementById('wwCcOperandEditor'), select = document.getElementById('wwCcPowerPair');
    const s = getComputedStyle(select), name = getComputedStyle(document.querySelector('.ww-cc-power-role .ww-rd-recording-item-name'));
    return { stacked: document.getElementById('wwCcEditorGrid').dataset.stacked,
        cards: ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'].map(id => rect(document.getElementById(id))),
        name: { fontFamily: name.fontFamily, fontSize: name.fontSize, fontWeight: name.fontWeight, lineHeight: name.lineHeight },
        dropdown: { fontFamily: s.fontFamily, fontSize: s.fontSize, height: rect(select).height, border: s.borderTopWidth, radius: s.borderRadius, outline: s.outlineWidth },
        body: { client: editor.clientHeight, scroll: editor.scrollHeight, overflow: getComputedStyle(editor).overflowY, horizontal: editor.scrollWidth - editor.clientWidth },
        workspace: { client: document.getElementById('wwCcEditorGrid').clientHeight, scroll: document.getElementById('wwCcEditorGrid').scrollHeight },
        documentOverflow: document.documentElement.scrollWidth - innerWidth };
});

// Establish actual responsive/layout readiness after the stacked -> desktop
// transition. The historical resize failure's cause remains unproved; these
// conditions expose a real defect instead of assuming a key dispatch moved cards.
async function resizeReady(page, selector, axis) {
    const handle = page.locator(selector);
    await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'false');
    if (axis === 'vertical') await expect(page.locator('#wwCcEditorInspection')).toHaveAttribute('data-split', 'true');
    await expect(handle).toBeVisible(); await expect(handle).toBeEnabled();
    await handle.scrollIntoViewIfNeeded();
    const read = () => page.evaluate(async ({ selector, axis }) => {
        const sample = () => {
            const e = document.querySelector(selector), r = e.getBoundingClientRect();
            const cards = ['wwCcEditorChannelsCard','wwCcEditorConfigurationCard','wwCcEditorInputCard','wwCcEditorPreviewCard']
                .map(id => document.getElementById(id).getBoundingClientRect().toJSON());
            return { cards, stacked: document.getElementById('wwCcEditorGrid').dataset.stacked,
                split: document.getElementById('wwCcEditorInspection').dataset.split,
                min: Number(e.getAttribute('aria-valuemin')), max: Number(e.getAttribute('aria-valuemax')),
                value: Number(e.getAttribute('aria-valuenow')),
                hit: document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest(selector) === e,
                enabled: !e.hidden && e.getAttribute('aria-disabled') !== 'true',
                actual: axis === 'horizontal' ? cards[0].width : cards[2].height };
        };
        const before = sample(); await new Promise(requestAnimationFrame); const middle = sample();
        await new Promise(requestAnimationFrame); const after = sample();
        return { ...after, settled: JSON.stringify(before.cards) === JSON.stringify(middle.cards)
            && JSON.stringify(middle.cards) === JSON.stringify(after.cards) };
    }, { selector, axis });
    await expect.poll(async () => {
        const s = await read();
        return s.stacked === 'false' && (axis !== 'vertical' || s.split === 'true')
            && s.enabled && s.hit && s.max > s.min && s.settled && Math.abs(s.actual-s.value) < 1;
    }).toBe(true);
    await handle.focus(); await expect(handle).toBeFocused();
    return read();
}

function sameHeightBudget(before, after) {
    expect(Math.abs(after.cards[2].height + after.cards[3].height - before.cards[2].height - before.cards[3].height)).toBeLessThan(0.2);
    for (const i of [0,1]) expect(Math.abs(after.cards[i].height-before.cards[i].height)).toBeLessThan(0.2);
    for (const i of [2,3]) {
        expect(after.cards[i].height).toBeGreaterThanOrEqual(260);
        expect(after.cards[i].height).toBeLessThanOrEqual(before.cards[2].height+before.cards[3].height-260+0.2);
    }
}

for (const theme of ['light', 'dark']) test(`three-phase ${theme}: exact flat groups, identity inspection, geometry, all operations and accepted sizing`, async ({ page }) => {
    test.setTimeout(240000); await page.setViewportSize(viewports[0]);
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    const d = await setup(page), measurements = [], resizes = [], requests = [];
    await page.waitForLoadState('networkidle'); page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push({ url: r.url(), method: r.method() }); });
    const long = 'Identical displayed channel name - very long engineering label ' + 'EngineeringIdentifier'.repeat(7);
    await page.evaluate(({ a, b, long }) => { wwSetChannelDisplayName(a, 'FIRST BAY VA', long); wwSetChannelDisplayName(b, 'SECOND BAY VA', long); }, { a: d.a, b: d.b, long });
    for (const operation of operations) {
        await page.setViewportSize(viewports[0]); await open(page, operation); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        await capture(page, `${theme}-${operation}-empty-manual`, require("@playwright/test").test.info());
        await assign(page, 'pair1_voltage', raw(d.a, names('FIRST BAY')[0])); await capture(page, `${theme}-${operation}-voltage-targeted`, require("@playwright/test").test.info());
        await assign(page, 'pair1_current', raw(d.a, names('FIRST BAY')[1])); await capture(page, `${theme}-${operation}-current-targeted`, require("@playwright/test").test.info());
        // Duplicate selection while hidden; Cancel restores target and explanation.
        await page.locator('[data-power-role=pair2_voltage]').click(); await page.locator('#wwCcPowerChoose').click();
        await choose(page, raw(d.a, names('FIRST BAY')[0])); await page.locator('#wwCcPowerCancel').click(); await frame(page);
        await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Already assigned to Pair 1 Voltage.'); await capture(page, `${theme}-${operation}-duplicate-reference`, require("@playwright/test").test.info());
        await page.locator('[data-power-role=pair2_current]').click(); await expect(page.locator('#wwCcOperandActionReason')).toContainText('Voltage channel cannot');
        await capture(page, `${theme}-${operation}-incompatible-retained`, require("@playwright/test").test.info());
        for (const i of [2, 3, 4, 5]) await assign(page, roleIds[i], i === 5 ? 'calculated:' + d.calc.id : raw(d.a, names('FIRST BAY')[i]));
        await assign(page, 'pair2_voltage', raw(d.b, 'SECOND BAY VA'));
        await expect(page.locator('[data-role=pair2_voltage]')).toContainText('Recording 2');
        await capture(page, `${theme}-${operation}-all-six`, require("@playwright/test").test.info());
        for (let pair = 1; pair <= 3; pair++) {
            await page.locator(`[data-power-role=pair${pair}_voltage]`).click(); await capture(page, `${theme}-${operation}-pair-${pair}`, require("@playwright/test").test.info());
        }
        const saved = await session(page);
        for (const size of viewports) {
            await page.setViewportSize(size); await frame(page);
            // Target click is the existing inspection control. Full long name and
            // filename/trigger/Recording N expand in this same row, without hover.
            await page.locator('[data-power-role=pair1_voltage]').click(); await frame(page);
            const label = page.locator('[data-role=pair1_voltage] .ww-cc-operand-content');
            await expect(page.locator('[data-power-role=pair1_voltage]')).toHaveAttribute('aria-description', /, V, /);
            await expect(label).toContainText(long); await expect(label).toContainText('Recording 1');
            const contained = await label.evaluate(e => ({ width: e.clientWidth, scroll: e.scrollWidth,
                nameWhitespace: getComputedStyle(e.children[0]).whiteSpace,
                nameClipped: e.children[0].scrollHeight > e.children[0].clientHeight + 1,
                metadataClipped: e.children[1].scrollHeight > e.children[1].clientHeight + 1 }));
            expect(contained.nameWhitespace).toBe('normal'); expect(contained.scroll).toBeLessThanOrEqual(contained.width + 1);
            expect(contained.nameClipped).toBe(false); expect(contained.metadataClipped).toBe(false);
            const g = await geometry(page); expect(g.documentOverflow).toBe(0); expect(g.body.horizontal).toBe(0); expect(g.body.overflow).toBe('auto');
            expect(g.name.fontSize).toBe('11.2px'); expect(g.name.fontWeight).toBe('600');
            if (g.stacked === 'true') { expect(g.cards[0].height).toBe(400); expect(g.cards[1].height).toBe(400); expect(g.body.scroll).toBeGreaterThan(g.body.client); expect(g.workspace.scroll).toBeGreaterThan(g.workspace.client); }
            else expect(g.cards[1].width).toBe(size.width > 1100 ? 320 : 280);
            expect(g.cards[2].height).toBeGreaterThanOrEqual(260); expect(g.cards[3].height).toBeGreaterThanOrEqual(260);
            await capture(page, `${theme}-${operation}-${size.width}-identity`, require("@playwright/test").test.info());
            // Last role and + remain actually reachable and hit-testable inside
            // accepted 200px stacked geometry, without enlarging that card.
            await page.locator('[data-power-role=pair3_current]').focus(); await expect(page.locator('[data-power-role=pair3_current]')).toBeFocused();
            await page.locator('#wwCcOperandAssign').scrollIntoViewIfNeeded();
            const hit = await page.locator('#wwCcOperandAssign').evaluate(e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#wwCcOperandAssign') === e; });
            expect(hit).toBe(true); expect(await session(page)).toEqual(saved);
            measurements.push({ operation, size, geometry: g, identity: contained });
        }
        await page.setViewportSize(viewports[0]);
        // Both accepted resize mechanisms still change actual containers only.
        const split = page.locator('#wwCcEditorWaveformResize'), horizontal = page.locator('#wwCcEditorChannelsResize');
        const initial = await resizeReady(page, '#wwCcEditorChannelsResize', 'horizontal');
        await horizontal.press('ArrowRight');
        await expect.poll(async () => (await geometry(page)).cards[0].width).toBeGreaterThan(initial.cards[0].width);
        const widened = await geometry(page); expect(widened.cards[0].width).toBeGreaterThan(260);
        expect(widened.cards[0].width).toBeLessThanOrEqual(initial.max+1); sameHeightBudget(initial,widened);
        expect(widened.cards[2].height).toBeCloseTo(initial.cards[2].height,1);
        await horizontal.press('Home');
        await expect.poll(async () => (await geometry(page)).cards[0].width).toBe(initial.min);
        const beforeSplit = await resizeReady(page, '#wwCcEditorWaveformResize', 'vertical');
        expect(beforeSplit.actual).toBeGreaterThan(beforeSplit.min+1);
        expect(beforeSplit.actual).toBeLessThan(beforeSplit.max-1);
        await split.press('ArrowUp');
        await expect.poll(async () => (await geometry(page)).cards[2].height).toBeLessThan(beforeSplit.actual);
        const up = await geometry(page); expect(up.cards[3].height).toBeGreaterThan(beforeSplit.cards[3].height);
        sameHeightBudget(beforeSplit,up); expect(up.cards[0].width).toBe(initial.min);
        await expect(split).toBeFocused(); await split.press('ArrowDown');
        await expect.poll(async () => (await geometry(page)).cards[2].height).toBeCloseTo(beforeSplit.actual,1);
        const down = await geometry(page); sameHeightBudget(beforeSplit,down);
        expect(down.cards[0].width).toBe(initial.min); expect(down.cards[3].height).toBeCloseTo(beforeSplit.cards[3].height,1);
        resizes.push({ operation, initial, widened, beforeSplit, up, down });
        expect(await session(page)).toEqual(saved);
        await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').focus(); await frame(page);
        const dropdown = await geometry(page); expect(dropdown.dropdown.height).toBe(24); expect(dropdown.dropdown.fontSize).toBe('11.2px'); expect(dropdown.dropdown.outline).toBe('1px');
        await capture(page, `${theme}-${operation}-set-picker`, require("@playwright/test").test.info());
        await page.locator('#wwCcPowerPair').selectOption(d.pairs.three_phase_complete_sets[0].set_id); await frame(page);
        await expect(page.locator('#wwCcOperandSelection')).toBeHidden(); await expect(page.locator('#wwCcOperandActionReason')).toBeHidden();
        const noBox = await page.locator('#wwCcOperandSelection').evaluate(e => ({ height: e.getBoundingClientRect().height, rectangles: e.getClientRects().length })); expect(noBox).toEqual({ height: 0, rectangles: 0 });
        // Locked labels are read-only focus targets: full identity remains
        // inspectable even while electrical assignment targets are disabled.
        await page.locator('[data-role=pair1_voltage] .ww-cc-operand-content').focus();
        await expect(page.locator('[data-role=pair1_voltage] .ww-cc-operand-content')).toBeFocused(); await capture(page, `${theme}-${operation}-locked-identity`, require("@playwright/test").test.info());
        const locked = await session(page); await page.locator('#wwCcPowerChange').click(); await capture(page, `${theme}-${operation}-change`, require("@playwright/test").test.info());
        await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(locked);
        await page.locator('#wwCcPowerManual').click(); await frame(page); expect((await session(page)).occurrences).toEqual(locked.occurrences);
        await capture(page, `${theme}-${operation}-manual-retains-six`, require("@playwright/test").test.info()); await leave(page);
    }
    expect(requests).toHaveLength(3); expect(requests.every(r => r.method === 'GET' && r.url.endsWith('/vi-pairs'))).toBe(true);
    fs.writeFileSync(evidencePath('visual-' + theme + '.json'), JSON.stringify({ theme, measurements, resizes, requests,
        note: 'Actual imported recordings and actual application geometry; long aliases are display-only fixtures. Native role focus/click expands the existing row labels. No mockup, waveform chart or engineering inference.' }, null, 2));
});

test('shared rich system symbols retain true subscripts in three-phase selected and assigned labels', async ({ page }) => {
    const d = await populateAvailable(page); await openAvailable(page, operations[0]);
    await page.locator('[data-power-role=pair2_voltage]').click(); await choose(page, 'calculated:' + d.ll.id);
    await expectTrueSubscripts(page.locator('#wwCcOperandSelectionName .ww-electrical-symbol'));
    await page.locator('#wwCcOperandAssign').click(); await frame(page);
    await expectTrueSubscripts(page.locator('[data-role=pair2_voltage] .ww-electrical-symbol')); await capture(page, 'shared-system-notation', require("@playwright/test").test.info());
});

for (const theme of ['light', 'dark']) test(`three-phase ${theme}: explicitly projected reference/incomplete evidence and historical/unresolved inspection`, async ({ page }) => {
    test.setTimeout(120000); await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    const d = await setup(page), dto = structuredClone(d.pairs), set = dto.three_phase_complete_sets[0];
    set.voltage_reference = null; set.voltage_reference_reason = 'no_pattern'; set.voltage_reference_confirmation_required = true;
    dto.three_phase_incomplete_sets = [{ status: 'incomplete', source_id: d.b, context_hint: 'Explicit presentation-only incomplete group',
        phase_convention: 'ABC', incomplete_reason: 'phases_need_confirmation', present_pairs: dto.three_phase_complete_sets[1].pairs.slice(0, 2),
        missing_phases: [{ phase: 'C', reason: 'needs_confirmation' }] }];
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto })); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await page.locator('#wwCcPowerIncomplete summary').click(); await expect(page.locator('#wwCcPowerIncomplete')).toContainText('C: needs confirmation');
    await capture(page, theme + '-presentation-incomplete-group', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const applied = await session(page); await expect(page.locator('#wwCcPowerReference')).toContainText('no_pattern');
    await expect(page.locator('#wwCcPowerReference input')).toHaveCount(0); await capture(page, theme + '-presentation-readonly-reference', require("@playwright/test").test.info());
    await page.evaluate(id => { const old = ww.sourceChannelsData.get(id); ww.sourceChannelsData.set('presentation-only-extra', { ...old, source: { ...old.source, source_id: 'presentation-only-extra' }, analog_channels: [] }); wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] }); }, d.b);
    await expect.poll(async () => (await session(page)).pairing.status).toBe('retired'); expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await capture(page, theme + '-presentation-historical-set', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerManual').click(); await assign(page, 'pair3_current', 'calculated:' + d.calc.id);
    const retained = await session(page);
    await page.evaluate(id => { ww.calculatedChannels.delete(id); wwSignalCataloguePublish({ type: 'removed', origin: 'calculated', keys: ['calculated:' + id] }); }, d.calc.id);
    await expect(page.locator('[data-role=pair3_current]')).toHaveAttribute('data-state', 'unresolved'); expect(await session(page)).toEqual(retained);
    await capture(page, theme + '-presentation-unresolved-role', require("@playwright/test").test.info());
    await page.locator('#wwCcEditorBack').click(); await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeVisible(); await capture(page, theme + '-populated-discard', require("@playwright/test").test.info());
});

// IC03-B3: native gestures must survive the existing full-identity focus reflow.
// These observers record browser events; they neither dispatch nor repair clicks.
async function observeRoleGestures(page) {
    await page.addInitScript(() => {
        window.wwB3RoleEvents = [];
        for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture', 'focusin', 'focusout', 'click']) {
            document.addEventListener(type, event => {
                if (!event.target.closest?.('#wwCcOperandList')) return;
                wwB3RoleEvents.push({ type, tag: event.target.tagName, role: event.target.dataset.powerRole || null,
                    pointerId: event.pointerId, pointerType: event.pointerType, trusted: event.isTrusted,
                    x: event.clientX, y: event.clientY,
                    ownerRevision: window.wwCcDraftWorkspace?.session?.editVersion,
                    rows: [...document.querySelectorAll('.ww-cc-power-role')].map(row => ({ role: row.dataset.role,
                        height: row.getBoundingClientRect().height, button: row.firstElementChild.getBoundingClientRect().toJSON() })) });
            }, true);
        }
    });
}
async function addRealRecording(page, name) {
    const fixture = path.resolve(__dirname, '../backend/tests/fixtures/comtrade/phasor_smoke_three_phase');
    return page.evaluate(async ({ name, cfg, dat }) => {
        const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
        const form = new FormData();
        form.append('cfg_file', new File([bytes(cfg)], name));
        form.append('dat_file', new File([bytes(dat)], name.replace(/\.cfg$/, '.dat')));
        const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/sources', { method: 'POST', body: form });
        if (response.status !== 201) throw new Error(await response.text());
        const source = await response.json();
        await refreshAllSourceViews(); // Existing metadata fetch/publication, never a projected catalogue event.
        return source;
    }, { name, cfg: fs.readFileSync(fixture + '.cfg').toString('base64'), dat: fs.readFileSync(fixture + '.dat').toString('base64') });
}
async function automaticSet(page, operation, set) {
    await open(page, operation); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await page.locator('#wwCcPowerChoose').click();
    await expect(page.locator('#wwCcPowerPair')).toBeEnabled();
    await expect(page.locator('#wwCcPowerPair option').filter({ hasText: set.display_label })).toHaveAttribute('value', set.set_id);
    await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    await expect.poll(async () => (await session(page)).occurrences.length).toBe(6);
}
async function manualUntargeted(page) {
    const locked = await session(page);
    await page.locator('#wwCcPowerManual').click(); await frame(page);
    const manual = await session(page);
    expect(manual.pairing).toBe(null); expect(manual.occurrences).toEqual(locked.occurrences);
    expect(manual.editVersion).toBe(locked.editVersion + 1);
    await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    await expect(page.locator('[data-power-role=pair1_voltage]')).toBeFocused();
    return manual;
}
async function nativeRolePress(page, role) {
    const button = page.locator(`[data-power-role=${role}]`);
    // Readiness (2G): the scrolling Configuration card can still change height after a validation reply or a step/status change (diagnostics showed
    // the card's scrollTop clamping 380 -> 309 and the button's centre off-screen, never covered). Wait for validation to settle and for the
    // button's box and its scrollers to be identical across two frames, THEN scroll it into view and take the pre-press measurement.
    await page.waitForFunction(() => wwCcDraftWorkspace.validation.snapshot.state !== 'validating');
    await expect.poll(async () => { const a = await button.boundingBox(); await frame(page); const c = await button.boundingBox(); return !!a && !!c && a.y === c.y && a.height === c.height; }, { timeout: 10000 }).toBe(true);
    await button.scrollIntoViewIfNeeded(); await frame(page);
    const r = await button.boundingBox();
    // Bounded diagnostics (2G): when the pre-press hit test fails, report WHAT covers the button's centre, whether its box is still moving
    // (two later samples) and the scroll state, so a failure is attributable (layout reflow, an overlay, or test readiness).
    const probe = () => button.evaluate(e => { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const scrollers = []; for (let n = e.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1) scrollers.push((n.id || n.className.toString().slice(0, 30)) + ':' + Math.round(n.scrollTop));
        return { ok: at === e, at: at ? at.tagName + '#' + at.id + '.' + String(at.className).slice(0, 60) : null, rect: [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10), scrollers, focus: document.activeElement?.dataset?.powerRole || document.activeElement?.id || null }; });
    const first = await probe();
    if (!first.ok) {
        const second = await (async () => { await page.waitForTimeout(120); return probe(); })(), third = await (async () => { await page.waitForTimeout(400); return probe(); })();
        await require('@playwright/test').test.info().attach('hit-test-failure.json', { body: JSON.stringify({ role, first, second, third }, null, 2), contentType: 'application/json' });
        console.log('HITTEST-FAIL ' + JSON.stringify({ role, first, second, third }));
    }
    expect(first.ok, JSON.stringify(first)).toBe(true);
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down();
    return { button, id: await button.evaluate(e => { for (let id = 0; id < 32; id++) if (e.hasPointerCapture(id)) return id; return null; }) };
}
async function gestureEvidence(page, testInfo, name) {
    const events = await page.evaluate(() => wwB3RoleEvents);
    await testInfo.attach(name + '.json', { body: JSON.stringify(events, null, 2), contentType: 'application/json' });
    return events;
}

for (const theme of ['light', 'dark']) for (const [index, operation] of operations.entries()) {
    test(`role pointer ${theme}: real source-add retirement and exact replacement ${operation}`, async ({ page }, testInfo) => {
        test.setTimeout(120000);
        const size = [{ width: 1280, height: 800 }, { width: 1440, height: 1000 }, { width: 640, height: 800 }][index];
        await page.setViewportSize(size); await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
        await observeRoleGestures(page); const d = await setup(page);
        const long = index > 0 ? await addRealRecording(page, 'long-authoritative-recording-for-pointer-targeting-three-phase.cfg') : null;
        const pairs = await page.evaluate(async () => (await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/vi-pairs')).json());
        const set = long ? pairs.three_phase_complete_sets.find(set => set.source_id === long.source_id) : pairs.three_phase_complete_sets[0];
        const discoveries = []; page.on('request', r => { if (r.url().endsWith('/vi-pairs')) discoveries.push(r.url()); });
        await automaticSet(page, operation, set); const applied = await session(page);
        await page.locator('#wwCcPowerChange').click(); await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(applied);
        const response = page.waitForResponse(r => r.url().endsWith('/vi-pairs') && r.status() === 200);
        await addRealRecording(page, 'retirement-addition.cfg'); await response;
        await expect.poll(async () => (await session(page)).pairing.status).toBe('retired');
        await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        const retired = await session(page); expect(retired.occurrences).toEqual(applied.occurrences);
        expect(retired.pairing.pairId).toBe(null); expect(retired.pairing.historicalSetId).toBe(set.set_id);
        const manual = await manualUntargeted(page), count = discoveries.length;
        const metadata = page.locator('[data-role=pair1_voltage] .ww-rd-recording-item-meta');
        await expect(metadata).toContainText('2026-03-06');
        if (!long) await expect(metadata).toContainText('Recording 1');
        else await expect(metadata).toContainText('long-authoritative-recording-for-pointer-targeting-three-phase.cfg');
        await page.screenshot({ path: testInfo.outputPath('manual-before.png') });
        await page.evaluate(() => { wwB3RoleEvents.length = 0; });
        const { id } = await nativeRolePress(page, 'pair3_current'); expect(id).not.toBe(null);
        expect(await session(page)).toEqual(manual); // Pointer-down is not activation.
        await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
        await page.mouse.up(); await expect(page.locator('[data-power-role=pair3_current]')).toHaveAttribute('aria-pressed', 'true');
        expect(await session(page)).toEqual(manual); expect(discoveries).toHaveLength(count);
        const events = await gestureEvidence(page, testInfo, 'native-reflow');
        const clicks = events.filter(e => e.type === 'click'); expect(clicks).toHaveLength(1);
        expect(clicks[0]).toMatchObject({ tag: 'BUTTON', role: 'pair3_current', trusted: true });
        const down = events.find(e => e.type === 'pointerdown'), up = events.find(e => e.type === 'pointerup');
        expect(down).toMatchObject({ tag: 'BUTTON', role: 'pair3_current' }); expect(up).toMatchObject({ tag: 'BUTTON', role: 'pair3_current' });
        if (index < 2) expect(down.rows[0].height - up.rows[0].height).toBeGreaterThan(1);
        await page.screenshot({ path: testInfo.outputPath('native-targeted.png') });
        await choose(page, 'calculated:' + d.calc.id); await expect(page.locator('#wwCcOperandAssign')).toBeEnabled();
        await page.locator('#wwCcOperandAssign').click(); await frame(page);
        const replaced = await session(page), occurrence = replaced.occurrences.find(o => o.role === 'pair3_current');
        expect(replaced.editVersion).toBe(manual.editVersion + 1); expect(replaced.occurrences).toHaveLength(6);
        expect(occurrence.channelRef).toEqual({ kind: 'calculated', calculated_channel_id: d.calc.id });
        expect(occurrence.instanceId).not.toBe(manual.occurrences.find(o => o.role === 'pair3_current').instanceId);
        for (const old of manual.occurrences.filter(o => o.role !== 'pair3_current')) expect(replaced.occurrences.find(o => o.role === old.role)).toEqual(old);
        // Backward targeting also remains one native activation, without a draft edit.
        await nativeRolePress(page, 'pair1_voltage'); await page.mouse.up();
        await expect(page.locator('[data-power-role=pair1_voltage]')).toHaveAttribute('aria-pressed', 'true');
        expect(await session(page)).toEqual(replaced); expect(discoveries).toHaveLength(count);
    });
}

for (const theme of ['light', 'dark']) test(`role pointer ${theme}: cancelled, lost, abandoned, locked and retired gestures; native keyboard`, async ({ page }, testInfo) => {
    test.setTimeout(120000); await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme); await observeRoleGestures(page);
    const d = await setup(page); await automaticSet(page, operations[0], d.pairs.three_phase_complete_sets[0]);
    const locked = await session(page), target = page.locator('[data-power-role=pair3_current]');
    await expect(target).toBeDisabled(); const lockedRect = await target.boundingBox();
    await page.mouse.click(lockedRect.x + lockedRect.width / 2, lockedRect.y + lockedRect.height / 2);
    expect(await session(page)).toEqual(locked); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    const manual = await manualUntargeted(page);
    for (const kind of ['cancel', 'lost', 'abandoned']) {
        await page.locator('[data-power-role=pair1_voltage]').focus(); await frame(page);
        const press = await nativeRolePress(page, 'pair3_current'); expect(press.id).not.toBe(null);
        if (kind === 'cancel') await press.button.evaluate((e, id) => e.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, bubbles: true })), press.id);
        if (kind === 'lost') await press.button.evaluate((e, id) => e.releasePointerCapture(id), press.id);
        if (kind === 'abandoned') {
            await page.mouse.move(900, 200);
            const returned = await press.button.boundingBox();
            await page.mouse.move(returned.x + returned.width / 2, returned.y + returned.height / 2);
        }
        await page.mouse.up(); await frame(page);
        await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0); expect(await session(page)).toEqual(manual);
    }
    // Focus and Tab inspect identities but never select a role.
    await target.focus(); await expect(target).toBeFocused();
    await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    await target.press('Tab'); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    await target.focus(); await target.press('Enter'); await expect(target).toHaveAttribute('aria-pressed', 'true');
    const voltage = page.locator('[data-power-role=pair1_voltage]'); await voltage.focus();
    await voltage.press('Space'); await expect(voltage).toHaveAttribute('aria-pressed', 'true'); expect(await session(page)).toEqual(manual);
    // A pending exit invalidates an already captured press. Discard disposes it.
    const press = await nativeRolePress(page, 'pair2_current'); expect(press.id).not.toBe(null);
    const heldButton = await press.button.elementHandle();
    await page.locator('#wwCcEditorCancel').focus(); await page.locator('#wwCcEditorCancel').press('Enter');
    await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeVisible();
    await page.mouse.up(); await expect(voltage).toHaveAttribute('aria-pressed', 'true'); expect(await session(page)).toEqual(manual);
    await page.locator('#wwCcDraftDiscard').click(); expect(await session(page)).toBe(null);
    expect(await heldButton.evaluate((e, id) => e.hasPointerCapture(id), press.id)).toBe(false);
    await open(page, operations[1]); const retiring = await session(page);
    const held = await nativeRolePress(page, 'pair2_current'), retiredButton = await held.button.elementHandle();
    expect(held.id).not.toBe(null);
    // An empty session exits immediately while the native press is still held.
    await page.locator('#wwCcEditorCancel').focus(); await page.locator('#wwCcEditorCancel').press('Enter');
    expect(await session(page)).toBe(null);
    expect(await retiredButton.evaluate((e, id) => e.hasPointerCapture(id), held.id)).toBe(false);
    await page.mouse.up(); await open(page, operations[2]); const fresh = await session(page);
    expect(fresh.sessionId).not.toBe(retiring.sessionId);
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), retiring.sessionId)).toBe(false);
    expect(await session(page)).toEqual(fresh); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    await gestureEvidence(page, testInfo, 'pointer-safety-keyboard');
});

test.describe('role pointer touch', () => {
    test.use({ hasTouch: true });
    for (const theme of ['light', 'dark']) test(`${theme}: native touch activation and scrolling cancel`, async ({ page }, testInfo) => {
        test.setTimeout(120000); await page.setViewportSize({ width: 640, height: 800 });
        await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme); await observeRoleGestures(page);
        const d = await setup(page); await automaticSet(page, operations[0], d.pairs.three_phase_complete_sets[0]);
        const manual = await manualUntargeted(page), button = page.locator('[data-power-role=pair3_current]');
        await button.scrollIntoViewIfNeeded(); let r = await button.boundingBox();
        await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
        await expect(button).toHaveAttribute('aria-pressed', 'true'); expect(await session(page)).toEqual(manual);
        const editor = page.locator('#wwCcOperandEditor');
        expect(await editor.evaluate(e => e.scrollHeight > e.clientHeight)).toBe(true);
        await button.evaluate(e => e.scrollIntoView({ block: 'center' })); await frame(page);
        const before = await editor.evaluate(e => e.scrollTop); expect(before).toBeGreaterThan(30);
        await page.evaluate(() => { wwB3RoleEvents.length = 0; });
        r = await button.boundingBox(); const cdp = await page.context().newCDPSession(page);
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const dy of [20, 50, 90]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
        await expect.poll(() => editor.evaluate(e => e.scrollTop)).toBeLessThan(before);
        expect(await session(page)).toEqual(manual); await expect(button).toHaveAttribute('aria-pressed', 'true');
        const events = await gestureEvidence(page, testInfo, 'native-touch-scroll');
        expect(events.some(e => e.type === 'pointercancel' && e.trusted)).toBe(true);
        expect(events.filter(e => e.type === 'click')).toHaveLength(0);
    });
});
