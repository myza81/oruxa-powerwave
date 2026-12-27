const { evidencePath } = require('./evidence_paths');
// Real COMTRADE fixture and existing non-power calculation. No engineering
// inference in the editor: DTO overrides in specs are explicitly labelled.
const { expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const { routeConfig } = require('./relay_import_helpers');
const common = require('./calculated_channels_power_assignment');


const operations = ['three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'];
const roleIds = ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'];
const names = (prefix, convention = 'ABC') => ({ ABC: ['A', 'B', 'C'], RYB: ['R', 'Y', 'B'], L123: ['L1', 'L2', 'L3'] })[convention]
    .flatMap(phase => [prefix + ' V' + phase, prefix + ' I' + phase]);
const raw = (id, name) => 'raw:analog:' + id + '::' + name;
const ref = (id, name) => ({ kind: 'source', source_id: id, channel_name: name });
async function setup(page, { convention = 'ABC' } = {}) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const fixture = path.resolve(__dirname, '../../backend/tests/fixtures/comtrade/phasor_smoke_three_phase');
    for (const prefix of ['FIRST BAY', 'SECOND BAY']) {
        const lines = fs.readFileSync(fixture + '.cfg', 'utf8').trim().split(/\r?\n/);
        lines[0] = prefix + ',THREE_PHASE_ASSIGNMENT,1999';
        for (let i = 0; i < 6; i++) {
            const fields = lines[i + 2].split(','); fields[1] = names(prefix, convention)[[0, 2, 4, 1, 3, 5][i]];
            lines[i + 2] = fields.join(',');
        }
        await page.locator('#wwRdUploadBtn').click();
        // Deliberately same filename/trigger, distinct recordings: exercise the
        // existing authoritative Recording N collision discriminator.
        await page.locator('#uploadModalFile_0').setInputFiles({ name: 'power-three.cfg', mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\r\n') + '\r\n') });
        await page.locator('#uploadModalFile_1').setInputFiles({ name: 'power-three.dat', mimeType: 'application/octet-stream', buffer: fs.readFileSync(fixture + '.dat') });
        await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    }
    const data = await page.evaluate(async currentName => {
        const [a, b] = [...ww.sourceChannelsData.keys()], url = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId();
        const response = await fetch(url + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Reversed first current', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: a, channel_name: currentName }] }) });
        if (!response.ok) throw new Error(await response.text());
        const calc = await response.json(); await wwFetchCalculatedChannels();
        const pairs = await (await fetch(url + '/vi-pairs')).json(); return { a, b, calc, pairs };
    }, names('FIRST BAY', convention)[1]);
    expect(data.pairs.three_phase_complete_sets).toHaveLength(2);
    await page.locator('#mainNavCalculatedChannelsBtn').click(); return data;
}
async function assign(page, role, key) {
    await page.locator(`[data-power-role="${role}"]`).click(); await common.choose(page, key);
    await page.locator('#wwCcOperandAssign').click(); await common.frame(page);
}
async function open(page, operation = operations[0]) { return common.open(page, operation); }
async function capture(page, name, testInfo) {
    await common.frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png', testInfo) });
}
async function serialized(page) { return page.evaluate(() => wwCcDraftWorkspace.serializeInputs(wwCcDraftWorkspace.session.sessionId)); }
module.exports = { ...common, setup, open, assign, raw, ref,  operations, roleIds, names, capture, serialized };
