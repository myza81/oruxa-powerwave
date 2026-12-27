// Shared helpers for the C3 + 2C Stage 2 specs: real recordings (synthetic COMTRADE through the real upload path), the real backend
// preflight, and the redesigned editor opened through the real Configure Operation button behind ?ccEditor=foundation.
const fs = require('node:fs');
const path = require('node:path');
const { expect } = require('@playwright/test');
const { routeConfig } = require('./relay_import_helpers');
const { evidencePath } = require('./evidence_paths');
const common = require('./calculated_channels_power_assignment');
const available = require('./calculated_channels_available');
const three = require('./calculated_channels_three_phase_assignment');

const raw = (id, name) => 'raw:analog:' + id + '::' + name;
const chip = page => page.locator('#wwCcValidationChip');
const stats = page => page.evaluate(() => ({ ...wwCcDraftWorkspace.validation.stats }));
const snapshot = page => page.evaluate(() => { const s = wwCcDraftWorkspace.validation.snapshot; return { state: s.state, stage: s.stage, verdict: s.response?.verdict ?? null, depth: s.response?.depth ?? null,
    findings: (s.response?.findings || []).map(f => ({ code: f.code, severity: f.severity, index: f.input_index, ack: f.acknowledgement?.id ?? null, ackState: f.acknowledgement?.state ?? null })),
    unit: s.response?.facts?.output_unit ?? null }; });
// The chip settles when no request is pending: wait for the named state (or any final state).
async function settled(page, text) {
    if (text) { await expect(chip(page)).toHaveText(text); return; }
    await expect(chip(page)).toHaveText(/^(Incomplete configuration|Blocked|Confirmation required|Further checks required|Configuration valid|Validation unavailable)$/);
}
async function frame(page) { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); }
// Generic three-phase recording: channel names carry no phase or reference evidence, so the backend must ask for acknowledgements.
async function setupGeneric(page) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const fixture = path.resolve(__dirname, '../../backend/tests/fixtures/comtrade/phasor_smoke_three_phase');
    const lines = fs.readFileSync(fixture + '.cfg', 'utf8').trim().split(/\r?\n/);
    lines[0] = 'GENERIC STATION,GENERIC_THREE_PHASE,1999';
    const generic = ['CH1', 'CH3', 'CH5', 'CH2', 'CH4', 'CH6'];
    for (let i = 0; i < 6; i++) { const fields = lines[i + 2].split(','); fields[1] = generic[i]; lines[i + 2] = fields.join(','); }
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'generic.cfg', mimeType: 'application/octet-stream', buffer: Buffer.from(lines.join('\r\n') + '\r\n') });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'generic.dat', mimeType: 'application/octet-stream', buffer: fs.readFileSync(fixture + '.dat') });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const source = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return source;
}
async function capture(page, name, testInfo) {
    await frame(page); await page.mouse.move(1, 1);
    await page.locator('#wwCcEditorConfigurationCard').screenshot({ path: evidencePath(name + '.png', testInfo) });
}
module.exports = { ...common, raw, chip, stats, snapshot, settled, frame, setupGeneric, capture, populate: available.populateAvailable, openAvailable: available.openAvailable, three };

// Unary / multi-input assignment: choose a catalogue row, then press the accepted "+" control.
async function pick(page, key) {
    await common.choose(page, key);
    await page.locator('#wwCcOperandAssign').click();
    await expect(page.locator('#wwCcOperandEditor')).toHaveAttribute('data-edit-version', String((await common.session(page)).editVersion));
    await frame(page);
}
// Every request the page makes to the preflight endpoint (and nothing else).
function trackPreflight(page) {
    const urls = [];
    page.on('request', r => { if (r.url().includes('/calculated-channels/preflight')) urls.push(r.postDataJSON()); });
    return urls;
}
Object.assign(module.exports, { pick, trackPreflight });
