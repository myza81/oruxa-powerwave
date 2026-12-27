// Slice 2F: the Create lifecycle. Create exists only for a successful preview of the CURRENT configuration; presentation and name changes keep it;
// a material change withdraws it; overlapping, repeated and uncertain requests never create a duplicate; a refusal or a lost reply keeps the
// engineer's configuration and valid preview and allows a safe retry; nothing is shown as created until the backend registered it.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
test.setTimeout(150000);

async function ready(page, { second = 'VB' } = {}) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.setup(page);
    await h.open(page, 'addition');
    for (const n of ['VA', second]) await h.pick(page, h.raw(d.a, n));
    await h.whenValidated(page); await h.preview(page);
    return d;
}
const CREATE = /\/calculated-channels\/create-reviewed$/;
const channelsNamed = async (page, name) => (await h.saved(page)).filter(c => c.name === name);

test('Create is offered only for the current preview; presentation and name changes keep it, a material change withdraws it until previewed again', async ({ page }) => {
    const previews = h.trackPreviews(page), creates = h.trackCreates(page);
    const d = await ready(page);
    await expect(page.locator(h.runCreate)).toBeEnabled();
    const key = (await h.snapshot(page)).current.key, requests = previews.length;
    // Presentation: theme, size, search, filter, the name, the display preference.
    for (const theme of ['dark', 'light']) { await page.evaluate(t => PowerwaveTheme.setTheme(t), theme); await h.frame(page); }
    await page.setViewportSize({ width: 1500, height: 900 }); await h.frame(page);
    await page.locator('#wwCcAvailableSearch').fill('V'); await h.frame(page);
    await h.setName(page, 'A renamed result');
    await page.locator('#wwCcEditorCreateShow').check(); await page.locator('#wwCcEditorCreateShow').uncheck(); await h.frame(page);
    await page.waitForTimeout(500);
    const s = await h.snapshot(page);
    expect(s.state).toBe('ready'); expect(s.current.key).toBe(key); expect(previews).toHaveLength(requests);       // nothing recalculated
    await expect(page.locator(h.runCreate)).toBeEnabled();
    expect((await h.createSnapshot(page)).names[0].value).toBe('A renamed result');
    // A material change (a third input) withdraws the result AND Create at once.
    await h.pick(page, h.raw(d.a, 'VA')); await h.whenValidated(page);
    expect((await h.snapshot(page)).current).toBeNull();
    await expect(page.locator(h.runCreate)).toBeDisabled();
    await expect(page.locator(h.statusCreate)).toHaveText('Preview the result to create it.');
    expect(creates).toEqual([]);
    expect((await h.createSnapshot(page)).names[0].value).toBe('A renamed result');                                 // an edited name is never replaced
    await h.preview(page);
    await expect(page.locator(h.runCreate)).toBeEnabled();
});

test('name rules: empty, taken (also by a channel saved elsewhere) and repeated names are refused before any request; the name is trimmed', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    const taken = (await h.createSnapshot(page)).names[0].value;
    await h.setName(page, '   ');
    await expect(page.locator(h.runCreate)).toBeDisabled(); await expect(page.locator(h.statusCreate)).toHaveText('Enter a name.');
    // A channel with that name appears (created from another page): the client hint follows the shared list.
    await page.evaluate(async name => {
        const ws = currentWorkspaceId();
        const sid = [...ww.sourceChannelsData.keys()][0];
        const r = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + ws + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: sid, channel_name: 'VA' }] }) });
        wwCalculatedChannelsUpsert([await r.json()]);
    }, taken);
    await h.setName(page, taken);
    await expect(page.locator(h.runCreate)).toBeDisabled();
    await expect(page.locator(h.statusCreate)).toHaveText('A calculated channel named "' + taken + '" already exists.');
    expect((await h.createSnapshot(page)).names[0].invalid).toBe(true);
    await h.setName(page, '  Padded name  ');
    await expect(page.locator(h.runCreate)).toBeEnabled();
    await page.locator('#wwCcEditorCreateNames input').press('Enter');          // the keyboard path creates exactly like the button
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    expect(creates).toHaveLength(1); expect(creates[0].body.name).toBe('Padded name');
    expect(await channelsNamed(page, 'Padded name')).toHaveLength(1);
});

test('rapid repeated clicks create exactly one channel (one request, one channel)', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    await h.setName(page, 'Rapid');
    await page.locator(h.runCreate).dblclick({ delay: 0 });
    await page.locator(h.runCreate).click({ force: true, timeout: 500 }).catch(() => {});
    await expect(page.locator('#wwCcEditor')).toBeHidden(); await h.frame(page);
    expect(creates).toHaveLength(1);
    expect(await channelsNamed(page, 'Rapid')).toHaveLength(1);
});

test('a backend refusal keeps the configuration and the name, explains itself and allows a safe retry', async ({ page }) => {
    const creates = h.trackCreates(page), preflights = []; page.on('request', r => { if (/\/preflight$/.test(r.url())) preflights.push(r.url()); });
    await ready(page);
    await h.setName(page, 'Refused once');
    const flights = preflights.length;
    await page.route(CREATE, route => route.fulfill({ status: 409, contentType: 'application/json',
        body: JSON.stringify({ detail: { code: 'creation_configuration_changed', message: 'The configuration or its evidence changed since it was reviewed. Review it, preview it again, then create.' } }) }));
    await page.locator(h.runCreate).click(); await h.frame(page);
    await expect(page.locator(h.statusCreate)).toContainText('changed since it was reviewed');
    expect((await h.createSnapshot(page)).state).toBe('refused');
    await expect(page.locator('#wwCcEditor')).toBeVisible();                                   // never closed, nothing shown as created
    expect(await channelsNamed(page, 'Refused once')).toHaveLength(0);
    expect((await h.createSnapshot(page)).names[0].value).toBe('Refused once');               // the name and the draft are preserved
    await expect.poll(() => preflights.length).toBeGreaterThan(flights);                      // the findings were re-asked
    await page.waitForTimeout(500);
    await expect(page.locator(h.statusCreate)).toContainText('changed since it was reviewed');   // a transient re-validation does not clear the explanation
    await page.unroute(CREATE);
    // The re-validation either leaves the (still current) preview or withdraws it; a withdrawn preview is made again, a new preview clears the explanation.
    await h.whenValidated(page);
    if (await page.locator(h.run).isEnabled()) { await h.preview(page); await expect(page.locator(h.statusCreate)).toHaveText(''); }
    await expect(page.locator(h.runCreate)).toBeEnabled();
    await h.create(page);
    expect(creates.map(c => c.status)).toEqual([409, 201]);
    expect(await channelsNamed(page, 'Refused once')).toHaveLength(1);
});

test('a name taken after Create was offered is refused by the backend in plain words; another name then succeeds', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    await h.setName(page, 'Taken meanwhile');
    // Saved elsewhere without the page's list knowing (another tab).
    await page.evaluate(async () => {
        const sid = [...ww.sourceChannelsData.keys()][0];
        await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Taken meanwhile', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: sid, channel_name: 'VA' }] }) });
    });
    await page.locator(h.runCreate).click(); await h.frame(page);
    await expect(page.locator(h.statusCreate)).toHaveText("A calculated channel named 'Taken meanwhile' already exists.");
    await expect(page.locator('#wwCcEditor')).toBeVisible();
    expect(creates.map(c => c.status)).toEqual([400]);
    await h.setName(page, 'Another name');
    await expect(page.locator(h.statusCreate)).toHaveText('');
    await h.create(page);
    expect(creates.map(c => c.status)).toEqual([400, 201]);
    expect(await channelsNamed(page, 'Taken meanwhile')).toHaveLength(1);                      // the other tab's channel was never overwritten
    expect(await channelsNamed(page, 'Another name')).toHaveLength(1);
});

test('the reply is lost after the backend created the channel: the list is re-read, the channel is recognised and no second creation happens', async ({ page }) => {
    const creates = h.trackCreates(page), lists = []; page.on('request', r => { if (r.method() === 'GET' && /\/calculated-channels$/.test(new URL(r.url()).pathname)) lists.push(r.url()); });
    await ready(page);
    await h.setName(page, 'Lost reply');
    await page.route(CREATE, async route => { await route.fetch(); await route.abort('failed'); });      // the server really processed it; the page never hears
    const listed = lists.length;
    await page.locator(h.runCreate).click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    expect(lists.length).toBeGreaterThan(listed);                                              // the authoritative list was read
    await expect(page.locator(h.notice)).toHaveText('Created “Lost reply”.');
    expect(await channelsNamed(page, 'Lost reply')).toHaveLength(1);
    expect(creates).toHaveLength(1);
    expect(await page.evaluate(() => [...ww.calculatedChannels.values()].filter(c => c.name === 'Lost reply').length)).toBe(1);   // the shared mirror has it
});

test('the request never reached the backend: nothing was created, the engineer may retry, and the retry creates exactly one', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    await h.setName(page, 'Never sent');
    await page.route(CREATE, route => route.abort('failed'));
    await page.locator(h.runCreate).click(); await h.frame(page);
    await expect(page.locator(h.statusCreate)).toContainText('was not created');
    expect((await h.createSnapshot(page)).state).toBe('failed');
    await expect(page.locator('#wwCcEditor')).toBeVisible();
    expect(await channelsNamed(page, 'Never sent')).toHaveLength(0);
    await expect(page.locator(h.runCreate)).toBeEnabled();
    await page.unroute(CREATE);
    await h.create(page);
    expect(await channelsNamed(page, 'Never sent')).toHaveLength(1);
});

test('the outcome cannot be confirmed: Create is replaced by Check again and never creates a second channel', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    await h.setName(page, 'Unconfirmed');
    await page.route(CREATE, async route => { await route.fetch(); await route.abort('failed'); });
    const listUrl = url => url.pathname.endsWith('/calculated-channels');
    await page.route(listUrl, route => route.request().method() === 'GET' ? route.abort('failed') : route.continue());
    await page.locator(h.runCreate).click(); await h.frame(page);
    await expect(page.locator(h.statusCreate)).toContainText('Could not confirm');
    expect((await h.createSnapshot(page)).state).toBe('unknown');
    await expect(page.locator(h.runCreate)).toHaveText('Check again'); await expect(page.locator(h.runCreate)).toBeEnabled();
    await expect(page.locator('#wwCcEditor')).toBeVisible();
    await page.unroute(listUrl);
    await page.unroute(CREATE);
    await page.locator(h.runCreate).click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    expect(creates).toHaveLength(1);                                                           // checking again never re-sent the creation
    expect(await channelsNamed(page, 'Unconfirmed')).toHaveLength(1);
});

test('while a request is outstanding the draft cannot change or be left; the reply then completes it', async ({ page }) => {
    const creates = h.trackCreates(page);
    await ready(page);
    await h.setName(page, 'Held');
    let release; const gate = new Promise(resolve => { release = resolve; });
    await page.route(CREATE, async route => { await gate; await route.continue(); });
    await page.locator(h.runCreate).click(); await h.frame(page);
    const s = await h.createSnapshot(page);
    expect(s.state).toBe('creating'); expect(s.run).toEqual({ disabled: true, text: 'Creating…' }); expect(s.names.every(n => n.disabled)).toBe(true); expect(s.show.disabled).toBe(true);
    const before = (await h.snapshot(page)).current.key;
    await page.locator('#wwCcEditorCancel').click(); await page.locator('#wwCcEditorBack').click(); await h.frame(page);
    await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeHidden(); await expect(page.locator('#wwCcEditor')).toBeVisible();   // exits are ignored
    const refused = await page.evaluate(() => { const s = wwCcDraftWorkspace.session, c = wwCcDraftWorkspace.commands;
        return [c.removeOccurrence(s.sessionId, s.occurrences[0].instanceId), c.moveOccurrence(s.sessionId, s.occurrences[0].instanceId, 1), c.commitSettings(s.sessionId, { nullPolicy: 'treat_null_as_zero' })]; });
    expect(refused).toEqual([false, false, false]);                                             // the draft cannot be edited while the request is outstanding
    expect((await h.snapshot(page)).current.key).toBe(before);                                  // the configuration did not move
    release();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    expect(creates).toHaveLength(1);
    expect(await channelsNamed(page, 'Held')).toHaveLength(1);
});

test('a recording removed after the preview withdraws Create; a new editor starts empty and creates nothing by itself', async ({ page }) => {
    const creates = h.trackCreates(page);
    const d = await ready(page);
    await page.evaluate(id => performRemoveSource(id), d.a);
    await expect.poll(async () => (await h.snapshot(page)).current).toBeNull();
    await expect(page.locator(h.runCreate)).toBeDisabled();
    expect(creates).toEqual([]);
    await page.locator('#wwCcEditorBack').click(); await page.locator('#wwCcDraftDiscard').click().catch(() => {});
    await h.frame(page);
    expect(creates).toEqual([]);
});
