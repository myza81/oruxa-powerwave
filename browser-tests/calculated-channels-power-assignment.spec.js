const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, protection, candidates, capture, raw, ref, session, frame } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(120000);

test('all single-phase identities: explicit fixed roles, canonical refs, no-op identity, immutable provisional draft', async ({ page }) => {
    const d = await setup(page), before = await protection(page), requests = [];
    page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push({ url: r.url(), method: r.method() }); });
    for (const op of ['active_power', 'reactive_power', 'apparent_power']) {
        await open(page, op); const empty = await session(page);
        expect(empty.occurrences).toEqual([]); expect(empty.pairing).toBe(null);
        await expect(page.locator('[data-power-role][aria-pressed="true"]')).toHaveCount(0);
        await choose(page, raw(d.a)); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        expect(await session(page)).toEqual(empty);
        // Native buttons provide Enter/Space selection with no applied content edit.
        await page.locator('[data-power-role=current]').focus(); await page.keyboard.press('Enter'); await frame(page);
        expect(await session(page)).toEqual(empty);
        await choose(page, raw(d.b, 'IA')); await page.locator('#wwCcOperandSelectionName').click(); expect(await session(page)).toEqual(empty);
        await expect(page.locator('#wwCcOperandAssign')).toHaveAccessibleName(/Set Current input to IA, power-two.cfg/);
        await page.locator('#wwCcOperandAssign').focus(); await page.keyboard.press('Space'); await frame(page);
        const currentOnly = await session(page);
        expect(currentOnly.occurrences[0].role).toBe('current'); expect(currentOnly.occurrences[0].channelRef).toEqual(ref(d.b, 'IA'));
        expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toBe(null);
        await expect(page.locator('[data-power-role=current]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('[data-power-role=voltage]').focus(); await page.keyboard.press('Space'); await choose(page, raw(d.a));
        await page.locator('#wwCcOperandAssign').click(); await frame(page);
        const complete = await session(page);
        expect(complete.occurrences.find(o => o.role === 'current').instanceId).toBe(currentOnly.occurrences[0].instanceId);
        expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toEqual([ref(d.a), ref(d.b, 'IA')]);
        expect(await page.evaluate(() => { const s = wwCcDraftWorkspace.session; return [s, s.occurrences, ...s.occurrences, ...s.occurrences.map(o => o.channelRef), wwCcDraftWorkspace.serializeInputs(s.sessionId)].every(Object.isFrozen); })).toBe(true);
        await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        expect(await page.evaluate(() => wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId))).toBe(false);
        expect(await session(page)).toEqual(complete);
        await assign(page, 'current', 'calculated:' + d.calc.id);
        const replaced = await session(page);
        expect(replaced.occurrences.find(o => o.role === 'current').channelRef).toEqual({ kind: 'calculated', calculated_channel_id: d.calc.id });
        expect(replaced.occurrences.find(o => o.role === 'current').instanceId).not.toBe(currentOnly.occurrences[0].instanceId);
        await page.locator('[data-power-clear=voltage]').click(); await frame(page);
        await expect(page.locator('[data-power-role=voltage]')).toBeFocused();
        await expect(page.locator('[data-power-role=current]')).toHaveAttribute('aria-pressed', 'true');
        expect((await session(page)).occurrences.map(o => o.role)).toEqual(['current']);
        expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toBe(null);
        await expect(page.locator('[data-operand-action]')).toHaveCount(0);
        await expect(page.locator('#wwCcOperandStatus')).not.toContainText('validation'); // one overall status: the findings chip
        await leave(page);
    }
    expect(await protection(page)).toEqual(before);
    expect(requests.length).toBe(3); expect(requests.every(r => r.method === 'GET' && r.url.endsWith('/vi-pairs'))).toBe(true);
});

test('real discovery: atomic pair application, locked summary, Change/Cancel and Manual retain exact refs', async ({ page }) => {
    const d = await setup(page); expect(d.pairs.automatic_pairs.length).toBeGreaterThanOrEqual(2);
    const before = await protection(page); await open(page);
    await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    expect((await session(page)).occurrences).toEqual([]);
    await page.locator('#wwCcPowerChoose').click(); await capture(page, 'real-discovery-picker', require("@playwright/test").test.info());
    const pair = d.pairs.automatic_pairs[0];
    await page.locator('#wwCcPowerPair').selectOption(pair.pair_id); await frame(page);
    const applied = await session(page);
    expect(applied.pairing.mode).toBe('automatic'); expect(applied.pairing.status).toBe('current');
    expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toEqual([ref(pair.voltage_channel.source_id, pair.voltage_channel.channel_name), ref(pair.current_channel.source_id, pair.current_channel.channel_name)]);
    await expect(page.locator('#wwCcPowerChange')).toBeVisible(); await expect(page.locator('#wwCcPowerManual')).toBeVisible();
    await expect(page.locator('#wwCcPowerAssociation')).toContainText('Automatic pair.'); await expect(page.locator('#wwCcPowerAssociation')).not.toContainText('validation pending');
    await capture(page, 'real-discovery-locked', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChange').click(); expect(await session(page)).toEqual(applied); await capture(page, 'real-discovery-change', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(applied); await capture(page, 'real-discovery-cancel', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerManual').click(); await frame(page);
    const manual = await session(page); expect(manual.occurrences).toEqual(applied.occurrences); expect(manual.pairing).toBe(null); expect(manual.editVersion).toBe(applied.editVersion + 1);
    await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0); await capture(page, 'real-discovery-manual-retained', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(d.pairs.automatic_pairs[1].pair_id); await frame(page);
    expect((await session(page)).occurrences).toHaveLength(2); expect((await session(page)).pairing.pairId).toBe(d.pairs.automatic_pairs[1].pair_id);
    expect(await protection(page)).toEqual(before);
    const network = await page.evaluate(() => performance.getEntriesByName('ww-cc-power:discovery').map(e => e.toJSON()));
    fs.writeFileSync(evidencePath('real-discovery.json'), JSON.stringify({ pair: d.pairs, applied, manual, network, note: 'Actual existing discovery response from real imported synthetic recordings. No power calculation submitted.' }, null, 2));
});

test('real ambiguous discovery across all three operations requires exact references and explicit confirmation', async ({ page }) => {
    const d = await setup(page, { sharedBay: true }), candidate = d.pairs.candidates_needing_confirmation.find(c => c.voltage_refs.length > 1 && c.current_refs.length > 1);
    expect(candidate).toBeTruthy();
    for (const op of ['active_power', 'reactive_power', 'apparent_power']) {
        await open(page, op); await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(candidate.pair_id);
        await expect(page.locator('#wwCcPowerVoltageChoice')).toHaveValue(''); await expect(page.locator('#wwCcPowerCurrentChoice')).toHaveValue(''); await expect(page.locator('#wwCcPowerConfirm')).toBeDisabled();
        await page.locator('#wwCcPowerVoltageChoice').selectOption('1'); await page.locator('#wwCcPowerCurrentChoice').selectOption('0');
        expect((await session(page)).occurrences).toEqual([]); await capture(page, 'real-ambiguous-' + op, require("@playwright/test").test.info());
        await page.locator('#wwCcPowerConfirm').click(); await frame(page);
        expect((await session(page)).pairing.mode).toBe('confirmed_candidate');
        expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toEqual([ref(candidate.voltage_refs[1].source_id, candidate.voltage_refs[1].channel_name), ref(candidate.current_refs[0].source_id, candidate.current_refs[0].channel_name)]);
        await capture(page, 'real-ambiguous-' + op + '-confirmed', require("@playwright/test").test.info());
        await page.locator('#wwCcPowerManual').click(); await frame(page);
        expect((await session(page)).pairing).toBe(null); await leave(page);
    }
});

for (const kind of ['multiple_voltage', 'multiple_current', 'both', 'cross_source']) test(`presentation DTO candidate ${kind}: exact resolution, explicit confirmation, Cancel and atomic apply`, async ({ page }) => {
    const d = await setup(page), dto = candidates(d, kind === 'both' ? 'conflict' : kind, kind === 'both' || kind === 'multiple_current');
    if (kind === 'multiple_current') dto.candidates_needing_confirmation[0].voltage_refs.splice(1);
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    await open(page); await assign(page, 'voltage', raw(d.a, 'VB')); const before = await session(page);
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption('presentation-candidate'); await frame(page);
    const candidate = dto.candidates_needing_confirmation[0];
    await expect(page.locator('#wwCcPowerCandidateReason')).toContainText(candidate.reason);
    await expect(page.locator('#wwCcPowerVoltageChoice option')).toHaveCount(candidate.voltage_refs.length + 1);
    await expect(page.locator('#wwCcPowerCurrentChoice option')).toHaveCount(candidate.current_refs.length + 1);
    if (candidate.voltage_refs.length > 1) { await expect(page.locator('#wwCcPowerVoltageChoice')).toHaveValue(''); await expect(page.locator('#wwCcPowerConfirm')).toBeDisabled(); await page.locator('#wwCcPowerVoltageChoice').selectOption('1'); }
    if (candidate.current_refs.length > 1) { await expect(page.locator('#wwCcPowerCurrentChoice')).toHaveValue(''); await expect(page.locator('#wwCcPowerConfirm')).toBeDisabled(); await page.locator('#wwCcPowerCurrentChoice').selectOption('1'); }
    await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled(); expect(await session(page)).toEqual(before);
    await expect(page.locator('#wwCcPowerVoltageChoice')).toContainText('power-'); await expect(page.locator('#wwCcPowerCurrentChoice')).toContainText('power-');
    await capture(page, 'presentation-candidate-' + kind, require("@playwright/test").test.info());
    await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(before);
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption('presentation-candidate');
    if (candidate.voltage_refs.length > 1) await page.locator('#wwCcPowerVoltageChoice').selectOption('1');
    if (candidate.current_refs.length > 1) await page.locator('#wwCcPowerCurrentChoice').selectOption('1');
    await page.locator('#wwCcPowerConfirm').click(); await frame(page);
    const applied = await session(page); expect(applied.pairing.mode).toBe('confirmed_candidate'); expect(applied.occurrences).toHaveLength(2); expect(applied.editVersion).toBe(before.editVersion + 1);
    const v = candidate.voltage_refs.at(-1), i = candidate.current_refs.at(-1);
    expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toEqual([ref(v.source_id, v.channel_name), ref(i.source_id, i.channel_name)]);
    expect(await page.evaluate(() => Object.isFrozen(wwCcDraftWorkspace.session.pairing))).toBe(true);
    await capture(page, 'presentation-candidate-' + kind + '-confirmed', require("@playwright/test").test.info());
});

for (const outcome of ['loading', 'empty', 'failure']) test(`discovery ${outcome}: manual stays usable and late results never replace it`, async ({ page }) => {
    const d = await setup(page); let release; const pending = new Promise(r => { release = r; });
    await page.route('**/vi-pairs', async route => { if (outcome === 'loading') await pending; if (outcome === 'failure') await route.fulfill({ status: 503, body: 'Presentation fixture: unavailable' }); else await route.fulfill({ json: outcome === 'empty' ? { automatic_pairs: [], candidates_needing_confirmation: [] } : d.pairs }); });
    await open(page); await assign(page, 'current', raw(d.b, 'IA')); const before = await session(page);
    await expect(page.locator('#wwCcPowerDiscovery')).toContainText(outcome === 'failure' ? 'unavailable' : outcome === 'empty' ? 'No V-I' : 'Finding');
    if (outcome === 'loading') { release(); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden(); }
    expect(await session(page)).toEqual(before); await capture(page, 'discovery-' + outcome + '-manual', require("@playwright/test").test.info());
});
