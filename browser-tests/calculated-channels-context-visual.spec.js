const { evidencePath } = require('./support/evidence_paths');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
const { test, expect } = require('./support/test');
const { setup, open, ready, select, refresh, byName, capture, frame, session,  selector, output } = require('./support/calculated_channels_context');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const fs = require('node:fs'), path = require('node:path');
const dimensions = [[1440,1000],[1280,800],[1100,800],[944,800],[943,800],[800,800],[720,800],[640,800]];
const css = locator => locator.evaluate(e => { const s = getComputedStyle(e); return Object.fromEntries(['fontSize','fontFamily','fontWeight','lineHeight','padding','borderWidth','borderRadius','appearance','backgroundImage','outlineWidth','outlineStyle','outlineColor','borderColor'].map(k => [k,s[k]])); });
const geometry = page => page.evaluate(() => {
    const rect = e => e.getBoundingClientRect().toJSON(), grid = document.getElementById('wwCcEditorGrid'), editor = document.getElementById('wwCcContextEditor');
    return { cards: ['wwCcEditorChannelsCard','wwCcEditorConfigurationCard','wwCcEditorInputCard','wwCcEditorPreviewCard'].map(id => rect(document.getElementById(id))),
        stacked: grid.dataset.stacked, split: document.getElementById('wwCcEditorInspection').dataset.split,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, zoom: visualViewport.scale,
        editor: { client: editor.clientHeight, scroll: editor.scrollHeight, top: editor.scrollTop }, grid: { client: grid.clientHeight, scroll: grid.scrollHeight } };
});

for (const theme of ['light','dark']) test(`L-L ${theme}: measured RD controls, eight viewport geometries, in-place identity, scrolling and both resize mechanisms`, async ({ page }) => {
    test.setTimeout(240000); await page.addInitScript(t => localStorage.setItem('powerwave.theme',t),theme);
    await page.setViewportSize({width:1440,height:1000}); const d = await setup(page,{duplicate:true});
    await page.locator('#mainNavRecordingDetailsBtn').click(); await installRecordingDetailsStyleProbe(page); const rd = await css(page.locator('#ic03RdSortProbe'));
    await capture(page, 'rd-reference-' + theme, require("@playwright/test").test.info()); await page.locator('#mainNavCalculatedChannelsBtn').click();
    let dto = structuredClone(d.response), network = 'normal', release = null;
    await page.route('**/line-to-line-voltage/readiness', route => network === 'hold' ? new Promise(resolve => {
        release = async () => { await route.fulfill({ status:503, json:{} }); resolve(); };
    }) : route.fulfill({json:dto}));
    await open(page); await ready(page); await capture(page, 'initial-' + theme, require("@playwright/test").test.info());
    const rows=[];
    for(const [width,height] of dimensions) {
        await page.setViewportSize({width,height}); await frame(page); await select(page,byName(d,'KPDN1'));
        await page.locator(selector).scrollIntoViewIfNeeded(); const normal = await css(page.locator(selector));
        for(const key of ['fontSize','fontFamily','fontWeight','lineHeight','padding','borderWidth','borderRadius','appearance','backgroundImage']) expect(normal[key], key).toBe(rd[key]);
        expect(normal.fontSize).toBe('11.2px');
        await page.locator(output).focus(); await page.keyboard.press('Tab'); await page.locator(output).focus();
        const focused = await css(page.locator(output)); expect(focused.outlineWidth).toBe('1px'); expect(focused.outlineStyle).toBe('solid');
        const g = await geometry(page); expect(g.zoom).toBe(1); expect(g.overflow).toBe(0);
        const rowName = await css(page.locator('#wwCcContextRoles .ww-rd-recording-item-name').first());
        expect(rowName.fontSize).toBe('11.2px'); expect(rowName.fontWeight).toBe('600');
        expect(g.cards[2].height).toBeGreaterThanOrEqual(260); expect(g.cards[3].height).toBeGreaterThanOrEqual(260);
        if(width<944) {
            expect(g.stacked).toBe('true'); expect(g.cards[0].height).toBeGreaterThanOrEqual(400); expect(g.cards[1].height).toBe(400);
            expect(g.editor.scroll).toBeGreaterThan(g.editor.client); expect(g.grid.scroll).toBeGreaterThan(g.grid.client);
        } else expect(g.stacked).toBe('false');
        rows.push({width,height,normal,focused,rowName,geometry:g}); await capture(page, `complete-${theme}-${width}`, require("@playwright/test").test.info());
    }
    await page.evaluate(id => wwSetChannelDisplayName(id,'KPDN1_VR','Long channel identity for focused inspection '.repeat(14)),d.sources[0]);
    const identity = page.locator('[data-context-role=Va] .ww-cc-operand-content'); await identity.focus();
    await expect(identity).toContainText('Long channel identity'); const expanded=await identity.evaluate(e=>({wrap:getComputedStyle(e.children[0]).whiteSpace,width:e.getBoundingClientRect().width}));
    expect(expanded.wrap).toBe('normal'); await capture(page, 'long-identity-' + theme, require("@playwright/test").test.info());
    await expectTrueSubscripts(page.locator('#wwCcContextRoles .ww-electrical-symbol'),3);
    await select(page,byName(d,'KPDN2')); await capture(page, 'partial-' + theme, require("@playwright/test").test.info()); await select(page,byName(d,'MCRS')); await capture(page, 'all-unready-' + theme, require("@playwright/test").test.info());
    // Projected lifecycle edge only: changed evidence with a very long message,
    // exposing the last action in the accepted 200px scrolling Configuration.
    const latest=dto.find(c=>c.engineering_context_id===byName(d,'MCRS').engineering_context_id);
    latest.roles.Va.message='Projected evidence change for scrolling coverage. '.repeat(8); await refresh(page);
    await expect(page.locator('#wwCcContextAdopt')).toBeVisible();
    await page.locator(selector).focus();
    const focus=[]; for(let i=0;i<6;i++){focus.push(await page.evaluate(()=>document.activeElement.id || document.activeElement.closest('[data-context-role]')?.dataset.contextRole));await page.keyboard.press('Tab');}
    expect(focus).toContain('Va');expect(focus).toContain('Vb');expect(focus).toContain('Vc');expect(focus).toContain('wwCcContextOutput');expect(focus).toContain('wwCcContextAdopt');
    const reach=await page.locator('#wwCcContextAdopt').evaluate(e=>{e.focus();const r=e.getBoundingClientRect(),p=e.closest('#wwCcContextEditor').getBoundingClientRect();return {bottom:r.bottom,parentBottom:p.bottom,top:r.top,parentTop:p.top};});
    expect(reach.bottom).toBeLessThanOrEqual(reach.parentBottom+1);expect(reach.top).toBeGreaterThanOrEqual(reach.parentTop-1);
    await page.locator('#wwCcEditorConfigurationCard').scrollIntoViewIfNeeded();
    await capture(page, 'review-last-control-' + theme, require("@playwright/test").test.info()); await page.keyboard.press('Enter'); await frame(page); await capture(page, 'adopted-unready-' + theme, require("@playwright/test").test.info());
    // Explicitly projected status edges, separate from actual backend fixtures.
    latest.roles.Va={...latest.roles.Va,status:'ambiguous',channel_ref:null,message:'Projected ambiguous role'};
    latest.roles.Vb={...latest.roles.Vb,status:'phase_identity_missing',channel_ref:null,message:'Projected unknown phase'};
    await refresh(page);await page.locator('#wwCcContextAdopt').click();await page.locator(selector).focus();
    await page.locator('#wwCcEditorConfigurationCard').scrollIntoViewIfNeeded();await capture(page, 'projected-missing-ambiguous-' + theme, require("@playwright/test").test.info());
    const inventory=dto;dto=dto.filter(c=>c.engineering_context_id!==latest.engineering_context_id);await refresh(page);
    await capture(page, 'projected-unavailable-context-' + theme, require("@playwright/test").test.info());dto=inventory;await refresh(page);
    network='hold';await page.evaluate(()=>wwSignalCataloguePublish({type:'added',origin:'raw',keys:[]}));
    await expect.poll(()=>!!release).toBe(true);await expect(page.locator('#wwCcContextEditor')).toHaveAttribute('aria-busy','true');
    await capture(page, 'projected-loading-' + theme, require("@playwright/test").test.info());await release();
    await expect.poll(()=>page.evaluate(()=>wwCcDraftWorkspace.contextEvidence.status)).toBe('error');await capture(page, 'projected-error-' + theme, require("@playwright/test").test.info());
    network='normal';await refresh(page);await page.locator('#wwCcContextAdopt').click();
    await page.setViewportSize({width:1440,height:1000});await frame(page);const before=await geometry(page),draft=await session(page);
    const h=page.locator('#wwCcEditorChannelsResize'),v=page.locator('#wwCcEditorWaveformResize');
    const hb=await h.boundingBox();await page.mouse.move(hb.x+hb.width/2,hb.y+30);await page.mouse.down();await page.mouse.move(hb.x+hb.width/2+45,hb.y+30,{steps:6});await page.mouse.up();await frame(page);
    const horizontal=await geometry(page);expect(horizontal.cards[0].width).toBeGreaterThan(before.cards[0].width);
    const vb=await v.boundingBox();await page.mouse.move(vb.x+vb.width/2,vb.y+vb.height/2);await page.mouse.down();await page.mouse.move(vb.x+vb.width/2,vb.y+vb.height/2-35,{steps:6});await page.mouse.up();await frame(page);
    const vertical=await geometry(page);expect(vertical.cards[2].height).toBeLessThan(horizontal.cards[2].height);expect(vertical.cards[3].height).toBeGreaterThan(horizontal.cards[3].height);
    await v.press('ArrowDown');await h.press('ArrowLeft');await frame(page);expect(await session(page)).toEqual(draft);
    expect((await geometry(page)).overflow).toBe(0);
    fs.writeFileSync(evidencePath('visual-' + theme + '.json'),JSON.stringify({rd,rows,expanded,focus,reach,resize:{before,horizontal,vertical}},null,2));
});
