const { evidencePath } = require('./evidence_paths');
const {openOperation}=require('./calculated_channels_layer1');
// Real imported recording metadata and API-created non-power calculated fixture.
// Discovery overrides in individual tests are explicitly presentation-only DTOs.
const { expect } = require('@playwright/test');
const { recordingFixture } = require('./calculated_channels_navigator');
const { routeConfig } = require('./relay_import_helpers');
const fs = require('node:fs'), path = require('node:path');


const raw = (id, name = 'VA') => 'raw:analog:' + id + '::' + name;
const ref = (id, name = 'VA') => ({ kind: 'source', source_id: id, channel_name: name });
const session = page => page.evaluate(() => wwCcDraftWorkspace.session);
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function setup(page, { sharedBay = false } = {}) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    for (const [i, name] of ['power-one', 'power-two'].entries()) {
        const fixture = recordingFixture(), lines = fixture.cfg.toString().trim().split(/\r?\n/);
        lines[0] = (i ? 'BETA' : 'ALPHA') + ',POWER_INPUT_TEST,1999';
        // Keep duplicate VA/IA names across recordings for manual discrimination
        // and real ambiguous discovery. Add a distinct bay pair in each source
        // so ordinary automatic discovery is also exercised without mocking it.
        const bay = sharedBay ? 'SHARED BAY' : 'BAY' + (i + 1);
        lines[5] = '4,' + bay + ' VA,A,,kV,1,0,0,-999999,999999,110,1,P';
        lines[6] = '5,' + bay + ' IA,A,,kA,1,0,0,-999999,999999,1,1,P';
        lines[11] = '06/03/2026,10:00:0' + i + '.000000';
        await page.locator('#wwRdUploadBtn').click();
        await page.locator('#uploadModalFile_0').setInputFiles({ name: name + '.cfg', mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\r\n') + '\r\n') });
        await page.locator('#uploadModalFile_1').setInputFiles({ name: name + '.dat', mimeType: 'application/octet-stream', buffer: fixture.dat });
        await page.locator('#uploadModalSubmitBtn').click();
        await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    }
    const d = await page.evaluate(async () => {
        const [a, b] = [...ww.sourceChannelsData.keys()];
        const url = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId();
        const result = await fetch(url + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Reversed Current', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: a, channel_name: 'IA' }] }) });
        if (!result.ok) throw new Error(await result.text());
        const calc = await result.json(); await wwFetchCalculatedChannels();
        const pairs = await (await fetch(url + '/vi-pairs')).json();
        return { a, b, calc, pairs };
    });
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return d;
}
async function open(page, op = 'active_power') {
    await openOperation(page, op);
    await expect(page.locator('#wwCcOperandEditor')).toBeVisible();
    await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy', 'false');
    await frame(page);
}
async function choose(page, key) {
    await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy', 'false');
    await page.locator('#wwCcAvailableList [data-channel-key]').evaluateAll((nodes, key) => {
        const node = nodes.find(n => n.dataset.channelKey === key); if (!node) throw new Error('Missing channel ' + key); node.click();
    }, key); await frame(page);
}
async function assign(page, role, key) {
    await page.locator(`[data-power-role="${role}"]`).click(); await choose(page, key);
    await page.locator('#wwCcOperandAssign').click(); await frame(page);
}
async function leave(page) {
    await page.locator('#wwCcEditorCancel').click();
    if (await page.locator('#wwCcDraftDiscardOverlay').isVisible()) await page.locator('#wwCcDraftDiscard').click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
}
async function protection(page) {
    return page.evaluate(() => ({ saved: JSON.stringify([...ww.calculatedChannels]),
        displayed: [...ww.displayed], layer1: wwCcNavigator.selectedId, sizes: ['wwCcNavigatorResize'].map(id => document.getElementById(id).getAttribute('aria-valuenow')) }));
}
function candidates(d, reason = 'multiple_voltage', both = false) {
    const channel = (source_id, channel_name) => ({ source_id, channel_name, engineering_type: channel_name === 'IA' ? 'Current' : 'Voltage', unit: channel_name === 'IA' ? 'kA' : 'kV' });
    return { automatic_pairs: [], candidates_needing_confirmation: [{ pair_id: 'presentation-candidate', status: 'needs_confirmation', display_label: 'Presentation-only ambiguous pair', reason,
        voltage_refs: reason === 'cross_source' ? [channel(d.a, 'VA')] : [channel(d.a, 'VA'), channel(d.b, 'VA')],
        current_refs: both ? [channel(d.a, 'IA'), channel(d.b, 'IA')] : [channel(reason === 'cross_source' ? d.b : d.a, 'IA')],
        matching_evidence: { context_hint: 'Fixture', phase_token: 'A', phase_token_kind: 'letter' } }],
        total_input_channel_count: 10, three_phase_complete_sets: [], three_phase_incomplete_sets: [] };
}
async function capture(page, name, testInfo) { await frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png', testInfo) }); }
module.exports = { setup, open, choose, assign, leave, protection, candidates, capture, raw, ref, session, frame };
