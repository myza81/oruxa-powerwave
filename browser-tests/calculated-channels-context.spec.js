const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, ready, select, leave, refresh, byName, capture,  frame, session, selector, output } = require('./support/calculated_channels_context');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(120000);

for (const theme of ['light', 'dark']) test(`L-L ${theme}: actual all-context inventory, explicit population, independent browsing and exact output intent`, async ({ page }) => {
    await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
    const d = await setup(page, { duplicate: true, abc: true }), requests = [];
    const saved = await page.evaluate(() => JSON.stringify([...ww.calculatedChannels]));
    page.on('request', r => { if (r.url().includes('/api/') && !/\/waveform(\?|$)/.test(r.url())) requests.push({ url: r.url(), method: r.method() }); });
    await open(page); await ready(page);
    expect((await session(page)).context.engineeringContextId).toBeNull(); expect((await session(page)).editVersion).toBe(0);
    expect(await page.evaluate(() => wwCcDraftWorkspace.populated)).toBe(false);
    await expect(page.locator(selector)).toHaveValue(''); await expect(page.locator(output)).toHaveValue('all_three');
    expect(await page.locator(selector + ' option').evaluateAll(nodes => nodes.slice(1).map(n => n.value))).toEqual(d.response.map(c => c.engineering_context_id));
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden(); await expect(page.locator('#wwCcOperandEditor')).toBeHidden(); await expect(page.locator('#wwCcOperandFoundation')).toBeHidden();
    const partial = byName(d, 'KPDN2'); await select(page, partial);
    const chosen = await session(page); expect(chosen.editVersion).toBe(1); expect(chosen.context.output).toBe('all_three');
    expect(chosen.context.applied.roles.Vc.channel_ref).toBeNull(); await expect(page.locator(output + ' option[value=all_three]')).toBeDisabled();
    await expect(page.locator(output)).toHaveValue('all_three'); await expect(page.locator('#wwCcContextSummary')).toContainText(partial.outputs.all_three.reason);
    await page.locator(output).focus(); await page.keyboard.press('Home'); await page.keyboard.press('Enter'); await frame(page);
    // Explicit native selection, independent of the retained unavailable default.
    await page.locator(output).selectOption('AB'); expect((await session(page)).context.output).toBe('AB');
    expect(await page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId))).toBeNull();
    const projections = await page.evaluate(() => {
        const s = wwCcDraftWorkspace.session;
        const deep = v => !v || typeof v !== 'object' || Object.isFrozen(v) && Object.values(v).every(deep);
        return { intent: wwCcDraftWorkspace.serializeContextIntent(s.sessionId), projection: wwCcDraftWorkspace.inspectContextInputs(s.sessionId), frozen: deep(s) };
    });
    expect(projections.frozen).toBe(true); expect(projections.intent).toEqual({ engineering_context_id: partial.engineering_context_id, output: 'AB' });
    expect(projections.projection.roles.map(r => r.role)).toEqual(['Va', 'Vb']); expect(projections.projection.readinessAvailable).toBe(true);
    await expectTrueSubscripts(page.locator('#wwCcContextRoles .ww-electrical-symbol'), 3);
    expect(await page.locator('.ww-cc-context-role-label').allTextContents()).toEqual(['VR', 'VY', 'VB']);
    const beforeBrowse = await session(page);
    await page.locator('#wwCcAvailableList [data-channel-key]').first().click();
    await page.locator('#wwCcAvailableSearch').fill('KPDN'); await frame(page);
    expect(await session(page)).toEqual(beforeBrowse);
    expect(await page.evaluate(() => wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId))).toBe(false);
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.selectContext('obsolete-session', id), partial.engineering_context_id)).toBe(false);
    expect(await page.evaluate(() => { const s = wwCcDraftWorkspace.session; return wwCcDraftWorkspace.commands.selectContext(s.sessionId, s.context.engineeringContextId); })).toBe(false);
    expect(await session(page)).toEqual(beforeBrowse);
    const unsupported = byName(d, 'MCRS'); await select(page, unsupported);
    expect((await session(page)).context.output).toBe('AB'); expect((await session(page)).context.applied.roles.Va.channel_ref).not.toBeNull();
    await expect(page.locator(output + ' option')).toHaveCount(4); await expect(page.locator(output + ' option:not(:disabled)')).toHaveCount(0);
    await capture(page, 'actual-unready-' + theme, require("@playwright/test").test.info());
    const complete = byName(d, 'KPDN1'); await select(page, complete);
    for (const [value, roles] of [['AB',['Va','Vb']],['BC',['Vb','Vc']],['CA',['Vc','Va']]]) {
        await page.locator(output).selectOption(value);
        const derived = await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId));
        expect(derived.roles.map(r => r.role)).toEqual(roles);
        expect(derived.roles.map(r => r.channelRef.source_id)).toEqual(roles.map(r => complete.roles[r].channel_ref.source_id));
        expect(derived.roles.map(r => r.channelRef.channel_name)).toEqual(roles.map(r => complete.roles[r].channel_ref.channel_name));
    }
    await page.locator(output).selectOption('all_three');
    const projection = await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId));
    expect(projection.roles.map(r => r.role)).toEqual(['Va', 'Vb', 'Vc']);
    await page.locator('[data-context-role=Va] .ww-cc-operand-content').focus();
    await expect(page.locator('[data-context-role=Va]')).toContainText('Recording 1');
    await capture(page, 'actual-duplicate-' + theme, require("@playwright/test").test.info());
    await select(page, byName(d, 'ALPHA1'));
    expect(await page.locator('.ww-cc-context-role-label').allTextContents()).toEqual(['VA', 'VB', 'VC']);
    expect(requests).toHaveLength(1); expect(requests[0].method).toBe('GET'); expect(requests[0].url.endsWith('/line-to-line-voltage/readiness')).toBe(true);
    expect(await page.evaluate(() => JSON.stringify([...ww.calculatedChannels]))).toBe(saved);
    fs.writeFileSync(evidencePath('actual-browser-' + theme + '.json'), JSON.stringify({ actualReadiness: d.response, projections, requests }, null, 2));
});

test('L-L structured evidence: unchanged/alias-only/unrelated publications preserve revision; changed refs require guarded atomic adoption', async ({ page }) => {
    const d = await setup(page, { abc: true }); let dto = structuredClone(d.response), gets = 0;
    await page.route('**/line-to-line-voltage/readiness', route => { gets++; return route.fulfill({ json: dto }); });
    await open(page); await ready(page); const c = byName(d, 'KPDN1'); await select(page, c); const original = await session(page);
    await refresh(page); expect(await session(page)).toEqual(original);
    dto = dto.map(item => ({ ...item, display_name: item.display_name + ' alias', roles: Object.fromEntries(Object.entries(item.roles).map(([k, r]) => [k, { ...r, channel_label: r.channel_label + ' alias' }])) }));
    await refresh(page); expect((await session(page)).editVersion).toBe(original.editVersion); expect((await session(page)).context.status).toBe('current');
    const beforeAlias = gets; await page.evaluate(() => wwSignalCataloguePublish({ type: 'presentation', origin: 'raw', keys: [] })); await frame(page); expect(gets).toBe(beforeAlias);
    // Deliberately projected DTO edge: one role rebinds under the same opaque ID.
    const updated = dto.find(item => item.engineering_context_id === c.engineering_context_id);
    updated.roles.Va.channel_ref = structuredClone(byName(d, 'ALPHA1').roles.Va.channel_ref);
    updated.roles.Va.channel_label = 'Projected replacement for lifecycle testing';
    await refresh(page);
    let s = await session(page); expect(s.context.status).toBe('review'); expect(s.editVersion).toBe(original.editVersion);
    expect(s.context.applied.roles.Va.channel_ref).toEqual(original.context.applied.roles.Va.channel_ref);
    await expect(page.locator('#wwCcContextAdopt')).toBeVisible(); await expect(page.locator('[data-context-role=Va]')).toContainText('Updated:');
    expect(await page.evaluate(() => wwCcDraftWorkspace.commands.adoptContextEvidence(wwCcDraftWorkspace.session.sessionId))).toBe(false);
    const oldGeneration = await page.evaluate(() => wwCcDraftWorkspace.contextEvidence.generation);
    await capture(page, 'projected-changed-evidence', require("@playwright/test").test.info()); await refresh(page);
    expect(await page.evaluate(g => wwCcDraftWorkspace.commands.adoptContextEvidence(wwCcDraftWorkspace.session.sessionId, g), oldGeneration)).toBe(false);
    await page.locator('#wwCcContextAdopt').focus(); await page.keyboard.press('Enter'); await frame(page);
    s = await session(page); expect(s.editVersion).toBe(original.editVersion + 1); expect(s.context.status).toBe('current');
    expect(s.context.applied.roles.Va.channel_ref.source_id).toBe(updated.roles.Va.channel_ref.source_id); await expect(page.locator('#wwCcContextAdopt')).toBeHidden();
    const version = s.editVersion;
    // A known metadata update whose hidden dependencies lack server revisions
    // conservatively requires review even when visible DTO fields are equal.
    await refresh(page, { type: 'updated', keys: ['raw:analog:' + updated.roles.Va.channel_ref.source_id + '::' + updated.roles.Va.channel_ref.channel_name] });
    expect((await session(page)).context.requiresReview).toBe(true); expect((await session(page)).editVersion).toBe(version);
    await page.locator('#wwCcContextAdopt').click(); expect((await session(page)).editVersion).toBe(version + 1);
    await capture(page, 'projected-adopted-evidence', require("@playwright/test").test.info());
});

test('L-L changed readiness with identical refs remains historical; adopting an unready snapshot is no override', async ({ page }) => {
    const d = await setup(page); let dto = structuredClone(d.response);
    await page.route('**/line-to-line-voltage/readiness', route => route.fulfill({ json: dto }));
    await open(page); await ready(page); await select(page, byName(d, 'KPDN1')); const original = await session(page);
    // Explicit frontend-only DTO projection; not actual engineering evidence.
    const c = dto[0]; for (const value of Object.values(c.outputs)) { value.available = false; value.reason = 'Projected authority change'; }
    await refresh(page); expect((await session(page)).context.status).toBe('review');
    expect(await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId).historical)).toBe(true);
    await expect(page.locator(output)).toHaveValue('all_three'); await page.locator('#wwCcContextAdopt').click();
    const s = await session(page); expect(s.editVersion).toBe(original.editVersion + 1); expect(s.context.output).toBe('all_three');
    expect(s.context.applied.roles.Va.channel_ref).toEqual(original.context.applied.roles.Va.channel_ref);
    expect(await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId).readinessAvailable)).toBe(false);
    await expect(page.locator('#wwCcContextSummary')).toContainText('Projected authority change');
});

test('L-L temporary failure/loading retains association; authoritative disappearance and reappearance require explicit adoption', async ({ page }) => {
    const d = await setup(page); let mode = 'normal'; const target = byName(d, 'KPDN1');
    await page.route('**/line-to-line-voltage/readiness', route => mode === 'error' ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ json: mode === 'absent' ? d.response.filter(c => c.engineering_context_id !== target.engineering_context_id) : d.response }));
    await open(page); await ready(page); await select(page, target); const original = await session(page);
    mode = 'error'; await page.evaluate(() => wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] }));
    await expect.poll(() => page.evaluate(() => wwCcDraftWorkspace.contextEvidence.status)).toBe('error');
    expect((await session(page)).context.retired).toBe(false); expect((await session(page)).context.engineeringContextId).toBe(target.engineering_context_id);
    await capture(page, 'projected-temporary-error', require("@playwright/test").test.info()); mode = 'normal'; await refresh(page); expect(await session(page)).toEqual(original);
    mode = 'absent'; await refresh(page); let s = await session(page); expect(s.context.retired).toBe(true); expect(s.context.status).toBe('unavailable');
    expect(s.context.applied).toEqual(original.context.applied); await expect(page.locator(selector)).toHaveValue(target.engineering_context_id);
    await capture(page, 'projected-retired-context', require("@playwright/test").test.info()); mode = 'normal'; await refresh(page);
    expect((await session(page)).context.status).toBe('review'); await expect(page.locator('#wwCcContextAdopt')).toBeVisible();
    await page.locator('#wwCcContextAdopt').click(); expect((await session(page)).context.retired).toBe(false);
});

test('L-L actual calculated input, RMS refusal and stale withholding preserve authoritative identity/readiness separation', async ({page})=>{
    const d=await setup(page,{abc:true}),target=byName(d,'ALPHA1'),ctx=d.contexts.find(c=>c.id===target.engineering_context_id);
    const source=target.roles.Va.channel_ref.source_id;
    const calculate=async operation=>{
        const response=await page.request.post(d.prefix+'/calculated-channels',{data:{name:'C2-C '+operation,operation,
            inputs:[{kind:'source',source_id:source,channel_name:'ALPHA1_VA'}],
            parameters:operation==='rms'?{nominal_frequency_hz:50,nominal_frequency_basis:'recording'}:{}}});
        expect(response.status()).toBe(201);return response.json();
    };
    const replace=async calc=>{
        const members=ctx.members.map(m=>({channel_ref:m.channel_ref.channel_name==='ALPHA1_VA'?{kind:'calculated',calculated_channel_id:calc.id}:m.channel_ref,phase:m.phase}));
        const response=await page.request.patch(d.prefix+'/engineering-contexts/'+ctx.id,{data:{members}});expect(response.status()).toBe(200);
        await page.evaluate(()=>wwFetchCalculatedChannels());
        const contexts=await(await page.request.get(d.prefix+'/engineering-contexts')).json();
        await page.evaluate(contexts=>wwAnalysisPublishContexts(contexts),contexts);await ready(page);
    };
    const reverse=await calculate('reverse_polarity');
    // Establish the actual calculated context before opening its configuration.
    const members=ctx.members.map(m=>({channel_ref:m.channel_ref.channel_name==='ALPHA1_VA'?{kind:'calculated',calculated_channel_id:reverse.id}:m.channel_ref,phase:m.phase}));
    expect((await page.request.patch(d.prefix+'/engineering-contexts/'+ctx.id,{data:{members}})).status()).toBe(200);
    await page.evaluate(()=>wwFetchCalculatedChannels());await open(page);await ready(page);await select(page,target);
    let s=await session(page);expect(s.context.applied.roles.Va.channel_ref).toEqual({kind:'calculated',calculated_channel_id:reverse.id});
    expect(s.context.applied.roles.Va.status).toBe('ready');await expect(page.locator('[data-context-role=Va]')).toContainText('C2-C reverse_polarity');
    const rms=await calculate('rms');await replace(rms);expect((await session(page)).context.applied.roles.Va.channel_ref.calculated_channel_id).toBe(reverse.id);
    await page.locator('#wwCcContextAdopt').click();s=await session(page);expect(s.context.applied.roles.Va.channel_ref.calculated_channel_id).toBe(rms.id);
    expect(s.context.applied.roles.Va.status).toBe('unsupported_representation');expect(s.context.applied.outputs.all_three.available).toBe(false);
    await capture(page, 'actual-calculated-rms', require("@playwright/test").test.info());
    expect((await page.request.put(d.prefix+'/sources/'+source+'/nominal-frequency',{data:{mode:'manual',value_hz:60}})).status()).toBe(200);
    await page.evaluate(()=>wwFetchCalculatedChannels());await ready(page);await expect(page.locator('#wwCcContextAdopt')).toBeVisible();await page.locator('#wwCcContextAdopt').click();
    s=await session(page);expect(s.context.applied.roles.Va.channel_ref).toBeNull();expect(s.context.applied.outputs.all_three.available).toBe(false);
    await capture(page, 'actual-stale-withheld', require("@playwright/test").test.info());
    fs.writeFileSync(evidencePath('actual-calculated-browser.json'),JSON.stringify({reverse,rms,staleSnapshot:s.context.applied},null,2));
});

test('L-L actual multi-recording NF conflict retains identified refs and per-recording provenance without available outputs',async({page})=>{
    const d=await setup(page,{duplicate:true});
    for(const c of d.contexts)expect((await page.request.delete(d.prefix+'/engineering-contexts/'+c.id)).status()).toBe(204);
    const response=await page.request.post(d.prefix+'/engineering-contexts',{data:{display_name:'C2-C multi-recording frequency conflict',members:[
        {channel_ref:{kind:'source',source_id:d.sources[0],channel_name:'KPDN1_VR'},phase:'A'},
        {channel_ref:{kind:'source',source_id:d.sources[1],channel_name:'KPDN1_VY'},phase:'B'},
        {channel_ref:{kind:'source',source_id:d.sources[1],channel_name:'KPDN1_VB'},phase:'C'}]}});expect(response.status()).toBe(201);const c=await response.json();
    expect((await page.request.put(d.prefix+'/sources/'+d.sources[1]+'/nominal-frequency',{data:{mode:'manual',value_hz:60}})).status()).toBe(200);
    await open(page);await ready(page);await select(page,{engineering_context_id:c.id});const s=await session(page);
    expect(Object.values(s.context.applied.roles).every(r=>r.channel_ref!==null)).toBe(true);
    expect(Object.values(s.context.applied.outputs).every(o=>!o.available)).toBe(true);
    await expect(page.locator('[data-context-role=Va]')).toContainText('Recording 1');await expect(page.locator('[data-context-role=Vb]')).toContainText('Recording 2');
    await capture(page, 'actual-multi-recording-nf-conflict', require("@playwright/test").test.info());
    fs.writeFileSync(evidencePath('actual-multi-recording-browser.json'),JSON.stringify(s.context.applied,null,2));
});

test('L-L actual L123/fallback and unknown phase use supplied conventions and withheld identities',async({page})=>{
    const d=await setup(page,{l123:true,fallback:true});await open(page);await ready(page);
    const numeric=byName(d,'L123');expect(numeric.phase_display.status).toBe('canonical_fallback');await select(page,numeric);
    expect(await page.locator('.ww-cc-context-role-label').allTextContents()).toEqual(['VA','VB','VC']);
    await expectTrueSubscripts(page.locator('#wwCcContextRoles .ww-electrical-symbol'),3);await capture(page, 'actual-l123-fallback', require("@playwright/test").test.info());
    const fallback=byName(d,'AMBG');expect(fallback.phase_display.status).toBe('canonical_fallback');await select(page,fallback);
    expect((await session(page)).context.output).toBe('all_three');await capture(page, 'actual-unknown-fallback', require("@playwright/test").test.info());
    const partial=byName(d,'KPDN2'),ctx=d.contexts.find(c=>c.id===partial.engineering_context_id);
    const member=ctx.members.find(m=>m.channel_ref.channel_name==='KPDN2_VR');
    expect((await page.request.patch(d.prefix+'/engineering-contexts/'+ctx.id+'/member-phase',{data:{channel_ref:member.channel_ref,phase:'unknown'}})).status()).toBe(200);
    const contexts=await(await page.request.get(d.prefix+'/engineering-contexts')).json();await page.evaluate(values=>wwAnalysisPublishContexts(values),contexts);await ready(page);
    await select(page,partial);const s=await session(page);expect(s.context.applied.roles.Va.status).toBe('phase_identity_missing');expect(s.context.applied.roles.Va.channel_ref).toBeNull();
    await capture(page, 'actual-unknown-phase', require("@playwright/test").test.info());fs.writeFileSync(evidencePath('actual-fallback-browser.json'),JSON.stringify({numeric,fallback,unknown:s.context.applied},null,2));
});
