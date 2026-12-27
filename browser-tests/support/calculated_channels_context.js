const { evidencePath } = require('./evidence_paths');
const {openOperation}=require('./calculated_channels_layer1');
// Real imported multibay/ABC data. Projected lifecycle DTOs are labelled by
// individual tests and never presented as backend engineering evidence.
const { expect } = require('@playwright/test');
const { routeConfig } = require('./relay_import_helpers');
const fs = require('node:fs'), path = require('node:path');


const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const session = page => page.evaluate(() => wwCcDraftWorkspace.session);
const selector = '#wwCcContextSelect', output = '#wwCcContextOutput';
async function setup(page, { duplicate = false, abc = false, fallback = false, l123 = false } = {}) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const stems = ['line_to_line_multibay', ...(duplicate ? ['line_to_line_multibay'] : []), ...(abc || l123 ? ['phasor_smoke_three_phase'] : []), ...(fallback ? ['phase_convention_mixed'] : [])];
    for (const stem of stems) {
        await page.locator('#wwRdUploadBtn').click();
        for (const [i, extension] of ['cfg', 'dat'].entries()) {
            const filename = path.resolve(__dirname, '../../backend/tests/fixtures/comtrade/' + stem + '.' + extension);
            if (l123 && stem === 'phasor_smoke_three_phase' && extension === 'cfg') {
                let text = fs.readFileSync(filename, 'utf8');
                for (const [phase, number] of [['A','1'],['B','2'],['C','3']]) text = text.replaceAll('ALPHA1_V' + phase, 'L123_VL' + number).replaceAll('ALPHA1_I' + phase, 'L123_IL' + number);
                await page.locator('#uploadModalFile_' + i).setInputFiles({name:'c2c-l123.cfg',mimeType:'application/octet-stream',buffer:Buffer.from(text)});
            } else await page.locator('#uploadModalFile_' + i).setInputFiles(filename);
        }
        await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    }
    const actual = await page.evaluate(async () => {
        const prefix = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId();
        const response = await fetch(prefix + '/calculated-channels/line-to-line-voltage/readiness');
        if (!response.ok) throw new Error(await response.text());
        const contexts = await (await fetch(prefix + '/engineering-contexts')).json();
        return { prefix, response: await response.json(), contexts, sources: [...ww.sourceChannelsData.keys()] };
    });
    await page.locator('#mainNavCalculatedChannelsBtn').click(); await page.waitForLoadState('networkidle');
    return actual;
}
async function open(page) {
    await openOperation(page, 'line_to_line_voltage');
    await expect(page.locator('#wwCcContextEditor')).toBeVisible();
}
async function ready(page) { await expect.poll(() => page.evaluate(() => wwCcDraftWorkspace.contextEvidence.status)).toBe('ready'); await frame(page); }
async function select(page, context) { await page.locator(selector).selectOption(context.engineering_context_id); await frame(page); }
async function leave(page) {
    await page.locator('#wwCcEditorCancel').click();
    if (await page.locator('#wwCcDraftDiscardOverlay').isVisible()) await page.locator('#wwCcDraftDiscard').click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
}
async function refresh(page, { type = 'added', keys = [] } = {}) {
    const before = await page.evaluate(() => wwCcDraftWorkspace.contextEvidence.generation);
    await page.evaluate(({ type, keys }) => wwSignalCataloguePublish({ type, origin: 'raw', keys }), { type, keys });
    await expect.poll(() => page.evaluate(() => wwCcDraftWorkspace.contextEvidence.generation)).toBeGreaterThan(before);
    await ready(page);
}
const byName = (d, name) => d.response.find(c => c.display_name === name);
async function capture(page, name, testInfo) { await frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png', testInfo) }); }
module.exports = { setup, open, ready, select, leave, refresh, byName, capture,  frame, session, selector, output };
