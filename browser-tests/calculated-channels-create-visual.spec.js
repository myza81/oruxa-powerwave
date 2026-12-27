// Slice 2F: the compact creation area (name field(s), display preference, status, Create) in Light and Dark, desktop, medium and stacked layouts.
// The accepted card geometry must not change for a generic operation; the footer never overflows horizontally or leaves the viewport.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
const ctx = require('./support/calculated_channels_context');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
test.setTimeout(240000);

const cards = ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'];
const geometry = page => page.evaluate(ids => {
    const footer = document.querySelector('#wwCcEditor .ww-cc-editor-footer'), fr = footer.getBoundingClientRect();
    const create = document.getElementById('wwCcEditorCreate');
    return { cards: ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }),
        footer: { height: Math.round(fr.height), bottom: Math.round(fr.bottom), withinViewport: fr.bottom <= window.innerHeight + 0.5 && fr.right <= window.innerWidth + 0.5, overflowX: footer.scrollWidth > footer.clientWidth + 1 },
        controls: [...create.querySelectorAll('input, button')].every(n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right <= fr.right + 0.5 && r.left >= fr.left - 0.5; }),
        pageOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
}, cards);
const shot = async (page, name, testInfo) => { await h.frame(page); await page.mouse.move(1, 1); await page.locator('#wwCcEditor').screenshot({ path: require('./support/evidence_paths').evidencePath(name + '.png', testInfo) }); };

for (const theme of ['light', 'dark']) {
    test(`${theme}: the creation area in every state keeps the accepted card geometry and the footer inside the viewport`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.setup(page);
        await h.open(page, 'multiply_constant'); await h.frame(page);
        const empty = await geometry(page);
        expect(empty.footer.withinViewport).toBe(true); expect(empty.footer.overflowX).toBe(false); expect(empty.controls).toBe(true);
        await shot(page, 'create-unavailable-' + theme, testInfo);
        await h.pick(page, h.raw(d.a, 'VA')); await page.locator('#wwCcSettingConstant').fill('2'); await h.whenValidated(page);
        await h.preview(page);
        const ready = await geometry(page);
        expect(ready.cards).toEqual(empty.cards);                                  // the accepted card geometry is untouched by the creation area's states
        expect(ready.footer.height).toBe(empty.footer.height); expect(ready.footer.withinViewport).toBe(true); expect(ready.footer.overflowX).toBe(false); expect(ready.controls).toBe(true);
        await expect(page.locator(h.runCreate)).toBeEnabled();
        await shot(page, 'create-ready-' + theme, testInfo);
        // A taken name: the hint is a quiet status line, the field is flagged, Create is disabled.
        const taken = (await h.createSnapshot(page)).names[0].value;
        await page.evaluate(async name => { const sid = [...ww.sourceChannelsData.keys()][0];
            const r = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: sid, channel_name: 'VA' }] }) });
            wwCalculatedChannelsUpsert([await r.json()]); }, taken);
        await h.setName(page, taken);
        await expect(page.locator(h.statusCreate)).toContainText('already exists');
        const flagged = await geometry(page);
        expect(flagged.cards).toEqual(empty.cards); expect(flagged.footer.withinViewport).toBe(true); expect(flagged.controls).toBe(true);
        await shot(page, 'create-name-taken-' + theme, testInfo);
        await h.setName(page, 'Scaled result');
        // A refused creation keeps the configuration and explains itself.
        await page.route(/\/calculated-channels\/create-reviewed$/, route => route.fulfill({ status: 409, contentType: 'application/json',
            body: JSON.stringify({ detail: { code: 'creation_configuration_changed', message: 'The configuration or its evidence changed since it was reviewed. Review it, preview it again, then create.' } }) }));
        await page.locator(h.runCreate).click(); await h.frame(page);
        await expect(page.locator(h.statusCreate)).toContainText('changed since it was reviewed');
        expect((await geometry(page)).footer.withinViewport).toBe(true);
        await shot(page, 'create-refused-' + theme, testInfo);
        await page.unroute(/\/calculated-channels\/create-reviewed$/);
        // The re-validation either leaves the (still current) preview or withdraws it; either way the engineer ends with a current preview and Create.
        await h.whenValidated(page); if (await page.locator(h.run).isEnabled()) await h.preview(page);
        await expect(page.locator(h.runCreate)).toBeEnabled();
        await page.locator('#wwCcEditorCreateShow').check();
        await h.create(page);
        await expect(page.locator(h.notice)).toContainText('added to the Waveform');
        await page.locator('#pageCalculatedChannels').screenshot({ path: require('./support/evidence_paths').evidencePath('create-created-' + theme + '.png', testInfo) });
    });

    test(`${theme}: Line-to-Line All Three shows one name per output; medium and stacked layouts keep every control reachable`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await ctx.setup(page); await ctx.open(page);
        await ctx.select(page, { engineering_context_id: d.response.find(c => c.outputs.all_three.available).engineering_context_id }); await ctx.ready(page);
        await h.preview(page);
        const snapshot = await h.createSnapshot(page);
        expect(snapshot.names).toHaveLength(3);
        let g = await geometry(page);
        expect(g.footer.withinViewport).toBe(true); expect(g.footer.overflowX).toBe(false); expect(g.controls).toBe(true); expect(g.pageOverflowX).toBe(false);
        await shot(page, 'create-l-l-all-three-' + theme, testInfo);
        const labels = await page.locator('#wwCcEditorCreateNames .ww-cc-create-name-label').evaluateAll(nodes => nodes.map(n => n.innerHTML));
        expect(labels.every(html => html.includes('<sub'))).toBe(true);                                            // the shared electrical notation, true subscripts
        await expectTrueSubscripts(page.locator('#wwCcEditorCreateNames .ww-cc-create-name-label .ww-electrical-symbol'), 3);   // V<sub>AB</sub> ... measured as rendered glyphs (AGENTS rule 8)
        expect(await page.locator('#wwCcEditorCreateNames input').evaluateAll(nodes => nodes.map(n => n.value.includes('<sub') || n.value.includes('_')))).toEqual([false, false, false]);   // never rich notation or underscores in an editable field
        for (const [width, height, name] of [[1100, 800, 'medium'], [640, 900, 'stacked']]) {
            await page.setViewportSize({ width, height }); await h.frame(page);
            g = await geometry(page);
            expect(g.footer.overflowX).toBe(false); expect(g.controls).toBe(true); expect(g.pageOverflowX).toBe(false);
            await page.locator(h.runCreate).scrollIntoViewIfNeeded(); await expect(page.locator(h.runCreate)).toBeVisible(); await expect(page.locator(h.runCreate)).toBeEnabled();
            await shot(page, 'create-l-l-' + name + '-' + theme, testInfo);
        }
    });
}
