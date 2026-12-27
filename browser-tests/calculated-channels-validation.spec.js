// C3 + 2C Stage 2: Settings, resolved formulas, centralized findings (Layout B) and the preflight client, in the real browser against the
// real backend. The engineering verdicts are the backend's; these tests prove WHEN the editor asks, what it shows, and that nothing
// presentation-only reaches the preflight.
const { test, expect } = require('./support/test');
const v = require('./support/calculated_channels_validation');

const text = (page, id) => page.locator('#' + id).innerText();
const formula = page => page.locator('#wwCcFormula');
const settingsRows = page => page.locator('#wwCcSettingsRows > .ww-rd-config-label');

async function leaveEditor(page) { await v.leave(page); }

test('all generic single-input and arithmetic operations: settings, resolved formula and honest status', async ({ page }) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    const sent = v.trackPreflight(page);

    // Reverse Polarity and Absolute Value: no operation setting, resolved formula, valid without any sample read.
    for (const [op, expected] of [['reverse_polarity', '−(VA)'], ['absolute_value', '|VA|']]) {
        await v.openAvailable(page, op);
        await expect(v.chip(page)).toHaveText('Incomplete configuration');          // nothing assigned yet; no request is made for an empty draft
        expect(sent.length).toBe(0);
        await expect(settingsRows(page)).toHaveCount(0);
        await expect(page.locator('#wwCcNullDetails summary')).toContainText('Missing samples');
        await v.pick(page, v.raw(d.a, 'VA'));
        await v.settled(page, 'Configuration valid');
        await expect(formula(page)).toHaveText(expected);
        expect((await v.snapshot(page)).depth).toBe('metadata');       // nothing reads samples, so nothing asks for them
        await expect(page.locator('#wwCcResultUnit')).toHaveText('kV');
        sent.length = 0; await leaveEditor(page);
    }

    // Multiply by Constant: the constant is the one editable setting and has no default; the formula shows the entered value.
    await v.openAvailable(page, 'multiply_constant');
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.settled(page, 'Incomplete configuration');
    await expect(formula(page)).toHaveText('k × VA');
    await expect(page.locator('#wwCcSettingConstant')).toHaveValue('');
    await page.locator('#wwCcSettingConstant').fill('2.5');
    await v.settled(page, 'Configuration valid');
    await expect(formula(page)).toHaveText('2.5 × VA');
    await page.locator('#wwCcSettingConstant').fill('-3');
    await expect(formula(page)).toHaveText('(−3) × VA');
    await leaveEditor(page);

    // RMS: nominal frequency follows the recording by default; the window is resolved and read-only.
    await v.openAvailable(page, 'rms');
    await v.pick(page, v.raw(d.a, 'VA'));
    await expect(page.locator('#wwCcSettingFrequency option').first()).toHaveText(/^Recording \(50 Hz\)$/);
    await expect(page.locator('#wwCcSettingFrequency')).toHaveValue('recording');
    await expect(page.locator('#wwCcSettingWindow')).toContainText('1 cycle (20 ms)');
    await v.settled(page, 'Configuration valid');
    await expect(formula(page)).toHaveText('RMS (VA), 1 cycle at 50 Hz (20 ms)');
    await page.locator('#wwCcSettingFrequency').selectOption('60');
    await expect(formula(page)).toHaveText('RMS (VA), 1 cycle at 60 Hz (16.67 ms)');
    await v.settled(page, 'Configuration valid');
    expect((await v.snapshot(page)).depth).toBe('samples');
    await leaveEditor(page);

    // ROCOF: method and window, the backend's "decided at preview" condition keeps it from being called valid.
    await v.openAvailable(page, 'rocof');
    await v.pick(page, v.raw(d.a, 'FREQ'));
    await v.settled(page, 'Further checks required');
    await expect(formula(page)).toHaveText('df/dt (FREQ), rolling frequency difference, 500 ms window');
    await page.locator('#wwCcSettingRocofMethod').selectOption('rolling_linear_regression');
    await page.locator('#wwCcSettingRocofWindow').selectOption('1000');
    await expect(formula(page)).toHaveText('df/dt (FREQ), rolling linear regression, 1000 ms window');
    await v.settled(page, 'Further checks required');
    await expect(page.locator('#wwCcFindingsToggle')).toBeVisible();
    await expect(page.locator('#wwCcSettingNullPolicy option[value="treat_null_as_zero"]')).toBeDisabled();
    await leaveEditor(page);

    // Addition and Subtraction keep operand order and repeated occurrences.
    for (const [op, expected, names] of [['addition', 'VA + VB', ['VA', 'VB']], ['subtraction', 'VA − VB − VA', ['VA', 'VB', 'VA']]]) {
        await v.openAvailable(page, op);
        await v.pick(page, v.raw(d.a, names[0]));
        await expect(formula(page)).toContainText(names[0] + (op === 'addition' ? ' + ' : ' − '));
        for (const name of names.slice(1)) await v.pick(page, v.raw(d.a, name));
        await expect(formula(page)).toHaveText(expected);
        await v.settled(page, 'Configuration valid');
        await leaveEditor(page);
    }
});

test('single-phase power: resolved read-only settings, formula by role, valid status and the three operations', async ({ page }, testInfo) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    for (const [op, expected] of [['active_power', 'P = Re{ VA · IA* }'], ['reactive_power', 'Q = Im{ VA · IA* }'], ['apparent_power', '|S| = | VA · IA* |']]) {
        await v.openAvailable(page, op);
        await v.assign(page, 'voltage', v.raw(d.a, 'VA'));
        await v.assign(page, 'current', v.raw(d.a, 'IA'));
        await v.settled(page, 'Configuration valid');
        await expect(formula(page)).toContainText(expected);
        await expect(page.locator('#wwCcSettingPowerFrequency')).toContainText('50 Hz');
        await expect(page.locator('#wwCcSettingWindow')).toContainText('1 cycle (20 ms)');
        await expect(page.locator('#wwCcSettingSign')).toContainText('Passive');
        await expect(page.locator('#wwCcResultUnit')).toHaveText({ active_power: 'MW', reactive_power: 'Mvar', apparent_power: 'MVA' }[op]);
        // Power parameters are not editable: only the resolved nominal frequency is shown.
        await expect(page.locator('#wwCcSettingsRows input, #wwCcSettingsRows select')).toHaveCount(0);
        if (op === 'active_power') await v.capture(page, 'single-phase-valid', testInfo);
        await v.leave(page);
    }
});

test('requests: none for an empty draft, one per committed change, typing is debounced, presentation never asks', async ({ page }) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    const sent = v.trackPreflight(page);
    await v.openAvailable(page, 'multiply_constant');
    await v.frame(page);
    expect(sent.length).toBe(0);                                    // initial operation configuration: nothing to ask
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.settled(page, 'Incomplete configuration');
    expect(sent.length).toBe(1);                                    // adding an input: one metadata request
    expect(sent[0].depth).toBe('metadata');
    expect(sent[0].draft.edit_version).toBe((await v.session(page)).editVersion);

    // Typing "125" quickly is ONE request after the debounce, never one per keystroke.
    await page.locator('#wwCcSettingConstant').pressSequentially('125', { delay: 40 });
    await v.settled(page, 'Configuration valid');
    expect(sent.length).toBe(2);
    expect(sent[1].parameters).toEqual({ constant: 125 });
    // Rapid successive committed edits collapse: only the newest is sent.
    await page.evaluate(() => { const id = wwCcDraftWorkspace.session.sessionId; for (const k of ['1', '2', '3', '4', '5'])
        wwCcDraftWorkspace.commands.commitSettings(id, { constant: k }, { typing: false }); });
    await v.settled(page, 'Configuration valid');
    expect(sent.length).toBe(3);
    expect(sent[2].parameters).toEqual({ constant: 5 });
    // Replacing the input is one more.
    await v.pick(page, v.raw(d.a, 'VB'));
    await v.settled(page, 'Configuration valid');
    expect(sent.length).toBe(4);
    expect(sent[3].inputs).toEqual([{ kind: 'source', source_id: d.a, channel_name: 'VB' }]);

    // Presentation-only interactions: search, filter, sort, expand, resize, theme, focus.
    const before = sent.length, stats = await v.stats(page);
    await page.locator('#wwCcAvailableSearch').fill('VA');
    await page.locator('#wwCcAvailableOrigin').selectOption('calculated');
    await page.locator('#wwCcAvailableOrigin').selectOption('all');
    await page.locator('#wwCcAvailableSort').selectOption('desc');
    await page.locator('#wwCcAvailableExpand').click();
    await page.locator('#wwCcAvailableCollapse').click();
    await page.locator('#wwCcAvailableSearch').fill('');
    await page.locator('#wwCcEditorChannelsResize').focus();
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dataset.theme = 'light'; });
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#wwCcSettingConstant').focus();
    await page.locator('#wwCcEditorHeading').focus();
    await v.frame(page);
    await page.waitForTimeout(700);
    expect(sent.length).toBe(before);
    expect(await v.stats(page)).toEqual(stats);

    // An alias is presentation: the formula repaints, the preflight is not asked again.
    await page.evaluate(id => wwSetChannelDisplayName(id, 'VB', 'Feeder alias'), d.a);
    await expect(formula(page)).toContainText('Feeder alias');
    await page.waitForTimeout(700);
    expect(sent.length).toBe(before);

    // Changing the operation, leaving the editor and a workspace reset retire any pending work.
    await v.leave(page);
    await v.openAvailable(page, 'rms');
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.settled(page, 'Configuration valid');
    const count = sent.length;
    await page.evaluate(() => { const id = wwCcDraftWorkspace.session.sessionId; wwCcDraftWorkspace.commands.commitSettings(id, { frequency: { chosen: true, mode: 'explicit', value: '60' } }, { typing: true }); });
    await page.locator('#wwCcEditorCancel').click();
    await page.locator('#wwCcDraftDiscard').click();                  // leave before the debounce fires
    await page.waitForTimeout(900);
    expect(sent.length).toBe(count);                                  // the cancelled edit never reached the backend
    expect(await page.evaluate(() => wwCcDraftWorkspace.validation.snapshot.state)).toBe('idle');
});

test('stale responses never validate a newer configuration', async ({ page }) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    await v.openAvailable(page, 'multiply_constant');
    await v.pick(page, v.raw(d.a, 'VA'));
    await page.locator('#wwCcSettingConstant').fill('2');
    await v.settled(page, 'Configuration valid');
    // A transport that ignores cancellation holds the reply for constant 7 until the newer edit (constant 9) has been answered, then
    // delivers it late: the worst case for stale-response protection.
    await page.evaluate(() => {
        const real = window.fetch; window.__hold = true; window.__late = [];
        window.fetch = (url, init) => String(url).includes('/calculated-channels/preflight') && window.__hold
            ? new Promise(resolve => window.__late.push(() => real(url, { ...init, signal: undefined }).then(resolve)))
            : real(url, init);
    });
    await page.locator('#wwCcSettingConstant').fill('7');
    await expect.poll(() => page.evaluate(() => window.__late.length)).toBe(1);
    await page.evaluate(() => { window.__hold = false; });
    await page.locator('#wwCcSettingConstant').fill('9');
    await v.settled(page, 'Configuration valid');
    await expect(formula(page)).toHaveText('9 \u00d7 VA');
    const before = await v.stats(page);
    await page.evaluate(() => window.__late[0]());                 // the old reply for constant 7 arrives now
    await expect.poll(() => v.stats(page).then(s => s.discarded)).toBeGreaterThan(before.discarded);
    const state = await page.evaluate(() => ({ shown: wwCcDraftWorkspace.validation.snapshot.response?.draft, edit: wwCcDraftWorkspace.session.editVersion,
        constant: wwCcDraftWorkspace.session.settings.constant }));
    expect(state.shown.edit_version).toBe(state.edit);                 // what is shown belongs to the current edit, not the late one
    expect(state.constant).toBe('9');
    await expect(v.chip(page)).toHaveText('Configuration valid');
});

test('a backend failure shows validation unavailable, never valid, with no automatic retry', async ({ page }) => {
    test.setTimeout(180000);
    const d = await v.populate(page);
    await v.openAvailable(page, 'absolute_value');
    let calls = 0;
    await page.route('**/calculated-channels/preflight', route => { calls++; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' }); });
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.settled(page, 'Validation unavailable');
    await page.waitForTimeout(1200);
    expect(calls).toBe(1);
    await expect(page.locator('#wwCcFindingsToggle')).toBeVisible();
});

test('line-to-line keeps its dedicated readiness: no generic Settings, Result, status or preflight request', async ({ page }) => {
    test.setTimeout(180000);
    await v.populate(page);
    const sent = v.trackPreflight(page);
    await v.openAvailable(page, 'line_to_line_voltage');
    await expect(page.locator('#wwCcContextEditor')).toBeVisible();
    for (const id of ['wwCcSettings', 'wwCcResult', 'wwCcFindings']) await expect(page.locator('#' + id)).toBeHidden();
    await page.waitForTimeout(600);
    expect(sent.length).toBe(0);
});

test('three-phase power: acknowledgements are explicit, evidence-bound and cleared when the inputs change', async ({ page }, testInfo) => {
    test.setTimeout(300000);
    const source = await v.setupGeneric(page);
    await v.open(page, 'three_phase_active_power');
    const roles = ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'];
    const names = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'];
    for (const [i, role] of roles.entries()) {
        await v.assign(page, role, v.raw(source, names[i]));
        if (i < 5) await expect(v.chip(page)).toHaveText('Incomplete configuration');
    }
    await v.settled(page, 'Confirmation required');
    await expect(page.locator('#wwCcFindingsList')).toBeVisible();      // a mandatory acknowledgement opens the details by itself
    const items = page.locator('#wwCcFindingsList .ww-cc-finding[data-kind="acknowledgement"]');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Phase pairing could not be confirmed from the channel names.');
    await expect(items.nth(0)).toContainText('Each voltage and current pair is the same phase');
    await expect(items.nth(1)).toContainText('The voltage reference is not named in the channels.');
    await expect(items.nth(1)).toContainText('These voltages are phase-to-ground');
    // Plain language: neither reason codes nor API flag names are ever shown.
    expect(await page.locator('#wwCcFindingsPanel').innerText()).not.toMatch(/_confirmed|phase_pairing|voltage_reference|\bTrue\b|unconfirmed/);
    // Nothing is pre-ticked (DEC-207: an assignment is provisional, never proof).
    await expect(page.locator('#wwCcFindingsList input[type="checkbox"]:checked')).toHaveCount(0);
    expect((await v.snapshot(page)).findings.filter(f => f.ack).map(f => f.ackState)).toEqual(['required', 'required']);
    await v.capture(page, 'three-phase-confirmation', testInfo);

    const stats0 = await v.stats(page);
    await page.locator('#wwCcFindingsList [data-ack-id="voltage_reference"]').check();
    await expect.poll(() => v.stats(page).then(s => s.requests)).toBeGreaterThan(stats0.requests);
    await expect(v.chip(page)).toHaveText('Confirmation required');   // pairing is still open
    await expect(page.locator('#wwCcFindingsList [data-ack-id="voltage_reference"]')).toBeChecked();
    await page.locator('#wwCcFindingsList [data-ack-id="phase_pairing"]').check();
    await v.settled(page, 'Configuration valid');
    expect((await v.snapshot(page)).findings.filter(f => f.ack).map(f => f.ackState).sort()).toEqual(['acknowledged', 'acknowledged']);
    await expect(page.locator('#wwCcResultUnit')).toHaveText('MW');

    // A different input changes the evidence the acknowledgements are bound to: both come back unticked, with a note.
    const reversed = await page.evaluate(async source => {
        const r = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Reversed CH1', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: source, channel_name: 'CH1' }] }) });
        if (!r.ok) throw new Error(await r.text()); const c = await r.json(); await wwFetchCalculatedChannels(); return c;
    }, source);
    await v.assign(page, 'pair1_voltage', 'calculated:' + reversed.id);
    await v.settled(page, 'Confirmation required');
    await expect(page.locator('#wwCcFindingsList input[type="checkbox"]:checked')).toHaveCount(0);
    await expect(page.locator('#wwCcFindingsList .ww-cc-finding-stale')).toHaveCount(2);
    await expect(page.locator('#wwCcFindingsList .ww-cc-finding-stale').first()).toHaveText('The inputs changed. Confirm again.');
});

test('a known RMS input is a blocker with no acknowledgement; the redesigned editor offers no escape hatch', async ({ page }, testInfo) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    await v.openAvailable(page, 'active_power');
    await v.assign(page, 'voltage', 'calculated:' + d.rms.id);        // the saved RMS calculated channel: an authoritatively known RMS waveform
    await v.assign(page, 'current', v.raw(d.a, 'IA'));
    await v.settled(page, 'Blocked');
    await expect(page.locator('#wwCcFindingsList')).toBeVisible();
    const blocker = page.locator('#wwCcFindingsList .ww-cc-finding[data-kind="blocker"]');
    await expect(blocker).toHaveCount(1);
    await expect(blocker).toContainText('holds RMS or magnitude values');
    await expect(blocker).toContainText('instantaneous');
    await expect(page.locator('#wwCcFindingsList input[type="checkbox"]')).toHaveCount(0);
    await expect(page.locator('#wwCcFindingsToggle')).toContainText('1 item to review');
    expect((await v.snapshot(page)).findings.find(f => f.severity === 'blocker').code).toBe('invalid_power_input_waveform_form');
    await v.capture(page, 'rms-input-blocked', testInfo);
    // Replacing the input with the instantaneous channel clears the blocker.
    await v.assign(page, 'voltage', v.raw(d.a, 'VA'));
    await v.settled(page, 'Configuration valid');
    await expect(page.locator('#wwCcFindingsList .ww-cc-finding[data-kind="blocker"]')).toHaveCount(0);
});

test('presentation: a known incompatible ROCOF quantity has no acknowledgement; Undefined keeps the frequency-in-Hz confirmation', async ({ page }) => {
    test.setTimeout(120000);
    await v.populate(page);
    const out = await page.evaluate(() => {
        const finding = status => ({ check_id: 'rocof_input_type', code: 'rocof_override_required', severity: 'acknowledgement_required', message: 'x', input_index: null,
            acknowledgement: { id: 'rocof_override', digest: 'd', state: 'required' }, detail: { status, engineering_type: status === 'not_frequency' ? 'Voltage' : 'Undefined' } });
        const snap = status => ({ state: 'ready', config: 'c', missing: [], stale: [], stage: 'samples', response: { findings: [finding(status)], deferred_checks: [] } });
        const session = { operationId: 'rocof', occurrences: [], settings: {} };
        const known = wwCcValidationPresentation(snap('not_frequency'), session), undefinedQuantity = wwCcValidationPresentation(snap('uncertain'), session);
        return { known: [known.state, known.items.map(i => [i.kind, !!i.ack, i.text])], undef: [undefinedQuantity.state, undefinedQuantity.items.map(i => [i.kind, i.ack?.label])] };
    });
    expect(out.known[0]).toBe('blocked');
    expect(out.known[1]).toEqual([['blocker', false, 'This channel is classified as Voltage. ROCOF needs a frequency channel.']]);
    expect(out.undef).toEqual(['confirm', [['acknowledgement', 'This channel is frequency in Hz']]]);
});

test('missing-sample handling: estimation settings are completed before anything is asked and are sent exactly', async ({ page }) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    const sent = v.trackPreflight(page);
    await v.openAvailable(page, 'absolute_value');
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.settled(page, 'Configuration valid');
    expect(sent.at(-1).null_policy).toBe('propagate_null');
    expect(Object.keys(sent.at(-1)).filter(k => /estimation|max_gap|local_mean/.test(k))).toEqual([]);   // omitted, never null
    await expect(page.locator('#wwCcNullDetails')).not.toHaveAttribute('open', '');                        // collapsed while default

    const count = sent.length;
    await page.locator('#wwCcNullDetails summary').click();                                                // the disclosure is collapsed while default
    await page.locator('#wwCcSettingNullPolicy').selectOption('estimate_missing_data');
    await expect(page.locator('#wwCcNullDetails')).toHaveAttribute('open', '');                            // a non-default policy is never hidden
    await v.settled(page, 'Incomplete configuration');
    await expect(page.locator('#wwCcEstimation')).toBeVisible();
    await page.locator('#wwCcFindingsToggle').click();
    await expect(page.locator('#wwCcFindingsList')).toContainText('Choose an estimation method.');
    await expect(page.locator('#wwCcFindingsList')).toContainText('maximum gap');
    expect(sent.length).toBe(count);                                                                         // an unfinished setting cannot be expressed: no request

    await page.locator('#wwCcSettingEstimationMethod').selectOption('hold_last');
    await page.locator('#wwCcSettingMaxGap').fill('3');
    await v.settled(page, 'Configuration valid');
    expect(sent.at(-1)).toMatchObject({ null_policy: 'estimate_missing_data', estimation_method: 'hold_last', max_gap_value: 3, max_gap_unit: 'samples' });
    expect(sent.at(-1).local_mean_radius).toBeUndefined();

    await page.locator('#wwCcSettingEstimationMethod').selectOption('local_mean');
    await expect(page.locator('#wwCcRadiusRow')).toBeVisible();
    await v.settled(page, 'Incomplete configuration');
    await page.locator('#wwCcSettingRadius').fill('2');
    await v.settled(page, 'Configuration valid');
    expect(sent.at(-1)).toMatchObject({ estimation_method: 'local_mean', max_gap_value: 3, local_mean_radius: 2 });

    await page.locator('#wwCcSettingNullPolicy').selectOption('require_manual_value');
    await v.settled(page, 'Configuration valid');
    expect(sent.at(-1).null_policy).toBe('require_manual_value');
    expect(Object.keys(sent.at(-1)).filter(k => /estimation|max_gap|local_mean/.test(k))).toEqual([]);
    await page.locator('#wwCcSettingNullPolicy').selectOption('propagate_null');
    await v.settled(page, 'Configuration valid');
    expect(sent.at(-1).null_policy).toBe('propagate_null');
});
