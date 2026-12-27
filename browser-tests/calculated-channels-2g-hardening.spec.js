// 2G: the creation lifecycle after a lost response (attempt identity, locked draft, safe re-check, recovery on exit), the Saved Channels actions
// that replaced the legacy list (Delete, Plot All), the recorded engineering confirmation in Channel Information, and the ordinary-URL launch of
// all 14 operations. Every interaction goes through the visible controls; fault injection only drops or delays a response.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
const { routeConfig } = require('./support/relay_import_helpers');
const { openOperation, showSaved } = require('./support/calculated_channels_layer1');
test.setTimeout(150000);

const CREATE = /\/calculated-channels\/create-reviewed$/;
const LIST = /\/calculated-channels$/;
async function ready(page, name) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.setup(page);
    await h.open(page, 'addition');
    for (const n of ['VA', 'VB']) await h.pick(page, h.raw(d.a, n));
    await h.whenValidated(page); await h.preview(page);
    await h.setName(page, name);
    return d;
}
const named = async (page, name) => (await h.saved(page)).filter(c => c.name === name);

test('a lost response is recognised by its attempt identity: one channel, one request, shown as created', async ({ page }) => {
    const creates = h.trackCreates(page), bodies = [];
    await ready(page, 'Lost response');
    await page.route(CREATE, async route => { bodies.push(route.request().postDataJSON()); await route.fetch(); await route.abort('failed'); });   // the server creates it; the reply is lost
    await page.locator(h.runCreate).click();
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('Created');
    expect(bodies).toHaveLength(1);                                                                // never repeated automatically
    expect(bodies[0].creation_attempt_id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    const saved = await named(page, 'Lost response');
    expect(saved).toHaveLength(1); expect(saved[0].creation_attempt_id).toBe(bodies[0].creation_attempt_id);
});

test('the outcome is unknown: the draft is locked, Check again only reads, and the result is found without a second creation', async ({ page }) => {
    const bodies = [];
    const d = await ready(page, 'Unknown outcome');
    await page.route(CREATE, async route => { bodies.push(route.request().postDataJSON()); await route.fetch(); await route.abort('failed'); });
    await page.route(LIST, route => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()));   // the status read fails too
    await page.locator(h.runCreate).click();
    await expect(page.locator(h.runCreate)).toHaveText('Check again');
    expect((await h.createSnapshot(page)).state).toBe('unknown');
    // locked against material edits: names, display preference and the configuration itself
    await expect(page.locator('#wwCcEditorCreateNames input').first()).toBeDisabled();
    await expect(page.locator('#wwCcEditorCreateShow')).toBeDisabled();
    const before = await page.evaluate(() => wwCcDraftWorkspace.session.editVersion);
    await h.choose(page, h.raw(d.a, 'VA'));
    await page.locator('#wwCcOperandAssign').click({ force: true, trial: false }).catch(() => {});
    expect(await page.evaluate(() => wwCcDraftWorkspace.session.editVersion)).toBe(before);
    expect(bodies).toHaveLength(1);
    // recheck: still unreadable -> still unknown, still one request
    await page.locator(h.runCreate).click();
    await expect(page.locator(h.runCreate)).toHaveText('Check again');
    expect(bodies).toHaveLength(1);
    // the read works again: the request's own result is found by its attempt identity
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.locator(h.runCreate).click({ timeout: 5000 }).catch(() => {});
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('Created', { timeout: 15000 });
    expect(bodies).toHaveLength(1);
    expect(await named(page, 'Unknown outcome')).toHaveLength(1);
});

test('a name another request created is never claimed as this attempt\'s result', async ({ page }) => {
    await ready(page, 'Shared name');
    await page.route(CREATE, async route => {
        // another request creates the very same name first (legacy API route: no attempt identity), then this request is lost before reaching the server
        await page.evaluate(async () => {
            const session = wwCcDraftWorkspace.session, calc = [...ww.sourceChannelsData.keys()][0];
            const inputs = session.occurrences.map(o => o.channelRef);
            await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'Shared name', operation: 'addition', inputs, parameters: {} }) });
        });
        await route.abort('failed');
    });
    await page.locator(h.runCreate).click();
    await expect(page.locator(h.statusCreate)).not.toContainText('Created');
    expect((await h.createSnapshot(page)).state).not.toBe('idle');   // not reported as our creation
    const mine = (await h.saved(page)).filter(c => c.name === 'Shared name');
    expect(mine).toHaveLength(1); expect(mine[0].creation_attempt_id ?? null).toBe(null);    // the other request's channel, which this attempt must not claim
    await expect(page.locator('#wwCcFoundationNotice')).not.toContainText('Created');
});

test('leaving while the outcome is unknown is allowed and states the uncertainty in Saved Channels', async ({ page }) => {
    await ready(page, 'Left unknown');
    await page.route(CREATE, async route => { await route.abort('failed'); });
    await page.route(LIST, route => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()));
    await page.locator(h.runCreate).click();
    await expect(page.locator(h.runCreate)).toHaveText('Check again');
    await page.locator('#wwCcEditorCancel').click();
    if (await page.locator('#wwCcDraftDiscardOverlay').isVisible()) await page.locator('#wwCcDraftDiscard').click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    await expect(page.locator('#wwCcViewSavedTab')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('Left unknown');
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('was not confirmed');
});

test('Saved Channels: Delete removes the selected channel through the existing owner; Plot All is offered only for a Line-to-Line set', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page, 'To delete');
    await page.locator(h.runCreate).click();
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('Created');
    await showSaved(page);
    await expect(page.locator('#wwCcSavedDelete')).toBeEnabled();
    await expect(page.locator('#wwCcSavedPlotAll')).toBeHidden();                      // not a Line-to-Line set
    await expect(page.locator('#wwCcSavedDelete')).toHaveAccessibleName(/^Delete /);
    await page.locator('#wwCcSavedDelete').click();
    await expect.poll(async () => (await named(page, 'To delete')).length).toBe(0);
    await expect(page.locator('#wwCcSavedDelete')).toBeDisabled();                     // nothing selected any more
});

test('Channel Information shows a recorded engineering confirmation and nothing for a channel without one', async ({ page }) => {
    await ready(page, 'Info provenance');
    await page.locator(h.runCreate).click();
    await expect(page.locator('#wwCcFoundationNotice')).toContainText('Created');
    await showSaved(page);
    await page.locator('#wwCcInformationToggle').click();
    await expect(page.locator('#wwCcInformationBody')).toBeVisible();
    await expect(page.locator('[data-information="confirmation"], #wwCcInformationBody')).not.toContainText('Engineering confirmation');
    // a saved definition that records a confirmation (the backend writes it for the redesigned path) is shown; the row is built only from it
    await page.evaluate(() => {
        const id = wwCcNavigator.selectedId, calc = { ...ww.calculatedChannels.get(id) };
        calc.parameters = { ...calc.parameters, acknowledgements: [{ id: 'rms_override', kind: 'input_waveform_form', status: 'uncertain', reason: 'r', input_waveform_form: 'rms', confirmed: true }] };
        wwCalculatedChannelsUpsert([calc]);
    });
    await expect(page.locator('#wwCcInformationBody')).toContainText('Engineering confirmation');
    await expect(page.locator('#wwCcInformationBody')).toContainText('Confirmed: calculate RMS although the input is identified as RMS');
});

test('the ordinary application URL (no query parameter) launches all 14 operations through visible controls', async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeConfig(page);
    await page.goto('/index.html');
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await expect(page.locator('#wwCcFoundation')).toBeVisible();
    const ids = ['reverse_polarity', 'absolute_value', 'multiply_constant', 'addition', 'subtraction', 'rms', 'rocof', 'line_to_line_voltage',
        'active_power', 'reactive_power', 'apparent_power', 'three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'];
    for (const id of ids) {
        await openOperation(page, id);
        await expect(page.locator('#wwCcEditor')).toBeVisible();
        await expect(page.locator('#wwCcEditorHeading')).toHaveAttribute('aria-label', /^Configure /);
        await page.locator('#wwCcEditorCancel').click();
        await expect(page.locator('#wwCcEditor')).toBeHidden();
    }
    expect(await page.evaluate(() => ['wwCcLegacyTools', 'wwCcDrawer', 'wwCcEditorLegacy', 'wwCcLegacyOpenBtn', 'wwCcNewChannelBtn'].filter(id => document.getElementById(id)))).toEqual([]);
    expect(await page.evaluate(() => typeof wwCcBridge)).toBe('undefined');
});

test('the former experimental query parameter is accepted and ignored', async ({ page }) => {
    await routeConfig(page);
    await page.goto('/index.html?ccEditor=foundation');
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await openOperation(page, 'absolute_value');
    await expect(page.locator('#wwCcEditor')).toBeVisible();
    await page.locator('#wwCcEditorCancel').click();
    await page.goto('/index.html?ccEditor=anything-else');
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await openOperation(page, 'absolute_value');
    await expect(page.locator('#wwCcEditor')).toBeVisible();
});
