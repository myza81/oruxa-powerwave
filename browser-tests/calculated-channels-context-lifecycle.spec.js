const { test, expect } = require('./support/test');
const { setup, open, ready, select, leave, refresh, byName, frame, session, selector, output } = require('./support/calculated_channels_context');
test.setTimeout(120000);

test('L-L request generations reject superseded/session/workspace/epoch/timing responses before applying evidence', async ({ page }) => {
    const d = await setup(page), pending = [];
    await page.route('**/line-to-line-voltage/readiness', route => new Promise(resolve => pending.push({ route, resolve })));
    const finish = async (index, dto = d.response) => { const p = pending[index]; await p.route.fulfill({ json: dto }).catch(() => {}); p.resolve(); };
    await open(page); await expect.poll(() => pending.length).toBe(1);
    expect((await session(page)).context.applied).toBeNull(); await expect(page.locator('#wwCcContextEditor')).toHaveAttribute('aria-busy', 'true');
    await leave(page); await open(page); await expect.poll(() => pending.length).toBe(2);
    await finish(1); await ready(page); await select(page, byName(d, 'KPDN1')); const chosen = await session(page);
    await finish(0, []); await frame(page); expect(await session(page)).toEqual(chosen);
    // Timing invalidation publishes existing catalogue updates and immediately
    // removes current status before an asynchronous response can arrive.
    await page.evaluate(id => wwInvalidateAnalysisTiming([id]), d.sources[0]); await expect.poll(() => pending.length).toBe(3);
    expect((await session(page)).context.status).toBe('checking');
    expect(await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId).readinessAvailable)).toBe(false);
    const oldGeneration = await page.evaluate(() => wwCcDraftWorkspace.contextEvidence.generation);
    await page.evaluate(() => wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] })); await expect.poll(() => pending.length).toBe(4);
    await finish(3); await ready(page); await finish(2, []); await frame(page);
    expect((await session(page)).context.engineeringContextId).toBe(chosen.context.engineeringContextId);
    expect(await page.evaluate(g => wwCcDraftWorkspace.commands.adoptContextEvidence(wwCcDraftWorkspace.session.sessionId, g), oldGeneration)).toBe(false);
    await page.evaluate(() => wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] })); await expect.poll(() => pending.length).toBe(5);
    await page.evaluate(() => { ww.epoch++; void wwCcDraftWorkspace.session; }); expect(await session(page)).toBeNull();
    await finish(4); await frame(page); expect(await session(page)).toBeNull();
    await open(page); await expect.poll(() => pending.length).toBe(6);
    await page.evaluate(() => { const old = currentWorkspaceId(); localStorage.setItem(WORKSPACE_STORAGE_KEY, crypto.randomUUID()); window.dispatchEvent(new StorageEvent('storage', { key: WORKSPACE_STORAGE_KEY })); localStorage.setItem(WORKSPACE_STORAGE_KEY, old); });
    await finish(5); await frame(page); expect(await session(page)).toBeNull();
});

test('L-L context lifecycle publication reuses one fixed consumer and actual deletion cannot silently rebind', async ({ page }) => {
    const d = await setup(page), target = byName(d, 'KPDN1'); await open(page); await ready(page); await select(page, target);
    const before = await session(page), consumers = await page.evaluate(() => wwAnalysisContextConsumers.length);
    const response = await page.request.delete(d.prefix + '/engineering-contexts/' + target.engineering_context_id); expect(response.status()).toBe(204);
    const contexts = await (await page.request.get(d.prefix + '/engineering-contexts')).json();
    await page.evaluate(contexts => wwAnalysisPublishContexts(contexts), contexts); await ready(page);
    const gone = await session(page); expect(gone.context.status).toBe('unavailable'); expect(gone.context.applied).toEqual(before.context.applied);
    await expect(page.locator(selector)).toHaveValue(target.engineering_context_id);
    await leave(page); await open(page); await ready(page); expect(await page.evaluate(() => wwAnalysisContextConsumers.length)).toBe(consumers);
    expect((await session(page)).context.engineeringContextId).toBeNull();
});

test('L-L actual member phase correction refetches authoritative readiness and retains historical role identity until adoption', async ({ page }) => {
    const d = await setup(page), target = byName(d, 'KPDN1'); await open(page); await ready(page); await select(page, target);
    const before = await session(page), context = d.contexts.find(c => c.id === target.engineering_context_id);
    const member = context.members.find(m => m.channel_ref.channel_name === 'KPDN1_VY');
    const patched = await page.request.patch(d.prefix + '/engineering-contexts/' + context.id + '/member-phase', { data: { channel_ref: member.channel_ref, phase: 'A' } }); expect(patched.status()).toBe(200);
    const contexts = await (await page.request.get(d.prefix + '/engineering-contexts')).json();
    await page.evaluate(contexts => wwAnalysisPublishContexts(contexts), contexts); await ready(page);
    const review = await session(page); expect(review.context.status).toBe('review'); expect(review.context.applied).toEqual(before.context.applied);
    await page.locator('#wwCcContextAdopt').click();
    const after = await session(page); expect(after.context.applied.roles.Va.status).toBe('ambiguous'); expect(after.context.applied.roles.Va.channel_ref).toBeNull();
    expect(after.context.applied.outputs.all_three.available).toBe(false);
});

