// Synthetic repository fixtures, imported and calculated by the real backend.
// This helper creates engineering results; it never injects fake definitions.
const fs = require('node:fs');
const path = require('node:path');
const { expect } = require('@playwright/test');
const { recordingFixture } = require('./calculated_channels_navigator');
async function allOperations(page) {
  await page.goto('/index.html');
  const prefix = path.resolve(__dirname, '../../backend/tests/fixtures/comtrade/line_to_line_multibay');
  const full = { cfg: fs.readFileSync(prefix + '.cfg'), dat: fs.readFileSync(prefix + '.dat') };
  for (const [name, data] of [['information-one', full], ['information-two', full], ['information-frequency', recordingFixture()]]) {
    await page.locator('#wwRdUploadBtn').click();
    for (const [i, ext] of ['cfg', 'dat'].entries()) await page.locator('#uploadModalFile_' + i).setInputFiles({ name: name + '.' + ext, mimeType: 'application/octet-stream', buffer: data[ext] });
    await page.locator('#uploadModalSubmitBtn').click();
    await page.locator('#uploadModalOverlay').waitFor({ state: 'hidden' });
  }
  const result = await page.evaluate(async () => {
    const [a, b, f] = [...ww.sourceChannelsData.keys()];
    const base = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId();
    const raw = (source_id, channel_name) => ({ kind: 'source', source_id, channel_name });
    const ref = calculated_channel_id => ({ kind: 'calculated', calculated_channel_id });
    const created = {};
    async function create(operation, inputs, parameters = {}, key = operation) {
      const r = await fetch(base + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Inspection ' + key, operation, inputs, parameters }) });
      if (!r.ok) throw new Error(key + ': ' + r.status + ' ' + await r.text());
      return created[key] = await r.json();
    }
    const v = raw(a, 'KPDN1_VR'), i = raw(a, 'KPDN1_IR');
    const reverse = await create('reverse_polarity', [v]);
    await create('absolute_value', [ref(reverse.id)]);
    await create('multiply_constant', [v], { constant: 2.5 });
    await create('addition', [v, raw(b, 'KPDN1_VR'), v]);
    await create('subtraction', [raw(a, 'KPDN1_VY'), v, raw(a, 'KPDN1_VY')]);
    await create('rms', [ref(reverse.id)], { nominal_frequency_hz: 50, nominal_frequency_basis: 'recording' });
    await create('rocof', [raw(f, 'FREQ')], { method: 'rolling_linear_regression', window_ms: 100 });
    for (const op of ['active_power', 'reactive_power', 'apparent_power']) await create(op, [v, i], { nominal_frequency_hz: 50, nominal_frequency_basis: 'recording' });
    const six = ['KPDN1_VR', 'KPDN1_IR', 'KPDN1_VY', 'KPDN1_IY', 'KPDN1_VB', 'KPDN1_IB'].map(n => raw(a, n));
    for (const op of ['three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power']) await create(op, six, { nominal_frequency_hz: 50, nominal_frequency_basis: 'recording', voltage_reference_confirmed: true, phase_pairing_confirmed: true });
    const readiness = await (await fetch(base + '/calculated-channels/line-to-line-voltage/readiness')).json();
    const context = readiness.find(c => c.display_name === 'KPDN1' && c.status === 'ready');
    if (!context) throw new Error('No ready KPDN1 context: ' + JSON.stringify(readiness));
    const r = await fetch(base + '/calculated-channels/line-to-line-voltage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engineering_context_id: context.engineering_context_id, output: 'AB' }) });
    if (!r.ok) throw new Error('L-L: ' + r.status + ' ' + await r.text());
    created.line_to_line_voltage = (await r.json()).channels[0];
    await create('rms', [v], { nominal_frequency_hz: 50, nominal_frequency_basis: 'explicit' }, 'explicit');
    await create('rms', [i], { nominal_frequency_hz: 50 }, 'current');
    await wwFetchCalculatedChannels();
    return { a, b, f, created, workspaceId: currentWorkspaceId() };
  });
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('.ww-cc-navigator-row')).toHaveCount(16);
  return result;
}
module.exports = { allOperations };
