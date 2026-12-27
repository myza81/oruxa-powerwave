const { enableNfProfile } = require('./support/frontend_feature_profile');
const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const { openInformation, showSaved } = require('./support/calculated_channels_layer1');
const fs = require('node:fs'), path = require('node:path');
const row = (page, id) => page.locator(`.ww-cc-navigator-row[data-calculated-id="${id}"]`);
const field = (page, key) => page.locator(`[data-info-field="${key}"]`);
async function select(page, calc) {
  await row(page, calc.id).click();
  await openInformation(page);
  await expect(page.locator('#wwCcInformationBody')).toHaveAttribute('data-calculated-id', calc.id);
  if (['Voltage', 'Current'].includes(calc.engineering_type)) await expect(field(page, 'pu-status')).not.toHaveText('Loading…');
  if (calc.operation === 'rms' || calc.operation.endsWith('power')) await expect(field(page, 'current-frequency')).not.toContainText('Loading…');
}
test('all 14 API-created definitions preserve parameters, order, repeated operands, provenance and rich notation', async ({ page }) => {
  test.setTimeout(90000);
  const d = await allOperations(page);
  const requests = []; page.on('request', r => { if (r.url().includes('/api/')) requests.push({ method: r.method(), url: r.url() }); });
  for (const calc of Object.values(d.created)) {
    await select(page, calc);
    await expect(field(page, 'operation')).toHaveText(await page.evaluate(op => WW_CC_OPERATIONS[op].label, calc.operation));
    await expect(field(page, 'samples')).toHaveText(String(calc.sample_count));
    await expect(field(page, 'inputs').locator('li')).toHaveCount(calc.inputs.length);
    await expect(field(page, 'definition')).not.toHaveText('Unavailable');
    await expect(field(page, 'timing')).toHaveText('Compatible');
  }
  await select(page, d.created.addition);
  expect(await field(page, 'inputs').locator('li').allTextContents()).toEqual(['Original: KPDN1_VR', 'Original: KPDN1_VR', 'Original: KPDN1_VR']);
  await expect(field(page, 'recordings').locator('li')).toHaveCount(2);
  await expect(field(page, 'recordings')).toContainText('Multiple Sources');
  await expect(field(page, 'definition')).toHaveText('KPDN1_VR + KPDN1_VR + KPDN1_VR');
  await select(page, d.created.subtraction);
  await expect(field(page, 'definition')).toHaveText('KPDN1_VY − KPDN1_VR − KPDN1_VY');
  await select(page, d.created.multiply_constant); await expect(field(page, 'constant')).toHaveText('2.5');
  await select(page, d.created.rms); await expect(field(page, 'input-form')).toHaveText('Unknown');
  await select(page, d.created.rocof); await expect(field(page, 'rocof-method')).toHaveText('Rolling linear regression'); await expect(field(page, 'window-ms')).toHaveText('100 ms');
  await select(page, d.created.three_phase_apparent_power);
  await expect(field(page, 'definition')).toHaveText('Magnitude of the summed fundamental complex powers.');
  await expect(field(page, 'inputs')).toContainText('Current, phase position 3');
  await select(page, d.created.line_to_line_voltage);
  await expect(field(page, 'definition')).toContainText('VRY');
  await expectTrueSubscripts(field(page, 'definition').locator('.ww-electrical-symbol'));
  await expectTrueSubscripts(field(page, 'name').locator('.ww-electrical-symbol'));
  expect(requests.every(r => r.method === 'GET' && (/\/(per-unit-resolution|nominal-frequency)$/.test(r.url) || /\/calculated-channels\/[^/]+\/waveform\?/.test(r.url)))).toBe(true);
  expect(await page.evaluate(() => [...ww.displayed.keys()])).toEqual([]);
});

test('current frequency refresh distinguishes recording-following, explicit and inherited stale saved results', async ({ page }) => {
 await enableNfProfile(page);
  test.setTimeout(90000); const d = await allOperations(page);
  await select(page, d.created.rms);
  await expect(field(page, 'saved-frequency')).toHaveText('50 Hz'); await expect(field(page, 'frequency-intent')).toHaveText('Recording-following');
  const child = await page.evaluate(async id => {
    const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Inspection inherited frequency', operation: 'reverse_polarity', inputs: [{ kind: 'calculated', calculated_channel_id: id }] }) });
    if (!response.ok) throw new Error(await response.text()); const c = await response.json(); await wwFetchCalculatedChannels(); return c;
  }, d.created.rms.id);
  await page.locator('#mainNavRecordingDetailsBtn').click();
  await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${d.a}"]`).click();
  await page.locator('#wwRdNf [data-ww-nf-action="manual"]').click(); await page.locator('#wwRdNfInput').fill('60');
  await page.locator('#wwRdNf [data-ww-nf-action="apply"]').click();
  await expect.poll(() => page.evaluate(id => ww.calculatedChannels.get(id).frequency_staleness.state, d.created.rms.id)).toBe('stale');
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(field(page, 'frequency-status')).toHaveText('Stale saved result');
  await expect(field(page, 'saved-frequency')).toHaveText('50 Hz'); await expect(field(page, 'current-frequency')).toContainText('60 Hz');
  await select(page, child); await expect(field(page, 'frequency-status')).toHaveText('Stale saved result'); await expect(field(page, 'frequency-advisory')).toContainText('Depends on');
  await select(page, d.created.explicit); await expect(field(page, 'frequency-intent')).toHaveText('Explicit'); await expect(field(page, 'frequency-status')).toHaveText('No stale frequency dependency reported');
  // Saved definitions alone do not retain historical frequency intent. This
  // explicitly synthetic compatibility fixture is not a newly created result.
  await page.evaluate(id => { const c = ww.calculatedChannels.get(id); const p = { ...c.parameters }; delete p.nominal_frequency_basis; wwCalculatedChannelsUpsert([{ ...c, parameters: p }]); }, d.created.explicit.id);
  await expect(field(page, 'frequency-intent')).toHaveText('Not recorded (historical)');
});

test('metadata responses cannot overwrite a newer selection, and removal/reset clear inspection', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page);
  let release; const gate = new Promise(r => release = r);
  await page.route(`**/calculated-channels/${d.created.reverse_polarity.id}/per-unit-resolution`, async route => { const response = await route.fetch(); await gate; await route.fulfill({ response }); });
  await row(page, d.created.reverse_polarity.id).click(); await openInformation(page); await expect(field(page, 'pu-status')).toHaveText('Loading…');
  await select(page, d.created.current); release();
  await expect(field(page, 'name')).toHaveText(d.created.current.name);
  await page.evaluate(id => wwCalculatedChannelsRemove(id), d.created.current.id);
  await expect(page.locator('#wwCcInformationBody')).toHaveAttribute('data-state', 'removed');
  await row(page, d.created.rms.id).click();
  await page.evaluate(() => wwClearWorkspace({ resetSourceBounds: true }));
  await showSaved(page); await openInformation(page);   // a workspace reset returns to New Calculation (nothing is saved) and collapses Channel Information
  await expect(page.locator('#wwCcInformationBody')).toHaveAttribute('data-state', 'empty');
  await expect(page.locator('#wwCcInformationBody')).not.toHaveAttribute('data-calculated-id');
});

test('inspection selection uses cached provenance without catalogue scans or unrelated DOM mutations', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); await select(page, d.created.rms);
  const result = await page.evaluate(async ids => {
    let scans = 0, mutations = 0; const original = wwSignalCatalogueList;
    wwSignalCatalogueList = (...args) => { scans++; return original(...args); };
    const observer = new MutationObserver(records => mutations += records.length);
    observer.observe(document.getElementById('wwCcOperationsList'), { childList: true, subtree: true, attributes: true });
    const times = [];
    for (let i = 0; i < 40; i++) {
      const start = performance.now(); document.querySelector(`.ww-cc-navigator-row[data-calculated-id="${ids[i % ids.length]}"]`).click();
      await new Promise(r => queueMicrotask(r)); times.push(performance.now() - start);
    }
    observer.disconnect(); wwSignalCatalogueList = original;
    return { scans, mutations, maximumMs: Math.max(...times), meanMs: times.reduce((a, b) => a + b, 0) / times.length };
  }, [d.created.rms.id, d.created.explicit.id]);
  expect(result.scans).toBe(0); expect(result.mutations).toBe(0); expect(result.maximumMs).toBeLessThan(100);
    fs.writeFileSync(evidencePath('inspection-performance.json'), JSON.stringify(result, null, 2));
});

test('result-owned Current PU configuration, side refusal and revalidation remain authoritative on return', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); const c = d.created.current;
  const base = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/${d.workspaceId}/calculated-channels/${c.id}`;
  const groupsUrl = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/${d.workspaceId}/sources/${d.a}/measurement-groups`;
  for (const group of await (await page.request.get(groupsUrl)).json()) if (group.kind === 'current') {
    const response = await page.request.patch(groupsUrl + '/' + group.id, { data: { status: 'confirmed' } }); expect(response.status(), await response.text()).toBe(200);
    const configured = await page.request.put(groupsUrl + '/' + group.id + '/current-config', { data: { method: 'manual', manual_ibase_ka: 2, base_reference_side: 'primary' } }); expect(configured.status(), await configured.text()).toBe(200);
  }
  await select(page, c);
  const refused = await page.request.put(base + '/per-unit-config', { data: { mode: 'manual', current_base_value: 4, current_base_unit: 'kA', base_reference_side: 'unknown' } }); expect(refused.status()).toBe(400);
  for (const mode of ['manual', 'unassigned', 'automatic']) {
    await page.locator('#mainNavRecordingDetailsBtn').click();
    const r = await page.request.put(base + '/per-unit-config', { data: { mode, ...(mode === 'manual' ? { current_base_value: 4, current_base_unit: 'kA', base_reference_side: 'primary' } : {}) } });
    expect(r.status(), await r.text()).toBe(200);
    const authoritative = await (await page.request.get(base + '/per-unit-resolution')).json();
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await expect(field(page, 'pu-status')).not.toHaveText('Loading…');
    await expect(field(page, 'pu-status')).toContainText({ manual: 'Manual', unassigned: 'Unassigned', automatic: 'Automatic' }[mode]);
    await expect(field(page, 'measurement-side')).toHaveText(authoritative.measurement_side === 'primary' ? 'Primary' : authoritative.measurement_side === 'secondary' ? 'Secondary' : 'Unknown');
    if (mode === 'manual') { await expect(field(page, 'base-side')).toHaveText('Primary'); await expect(field(page, 'pu-base')).toHaveText('4.00 kA'); await expect(field(page, 'reference-check')).toContainText('Verified'); }
    if (mode === 'unassigned') await expect(field(page, 'pu-status')).toContainText('Needs configuration');
  }
});

test('explicit historical PU response fixture preserves Unknown and Unverified; failed lookups recover on later selection', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); const c = d.created.current;
  const pattern = `**/calculated-channels/${c.id}/per-unit-resolution`;
  // Historical provenance cannot be created through today's guarded writer.
  // This response fixture tests display only; no engineering claim is made.
  await page.route(pattern, async route => { const response = await route.fetch(); const data = await response.json(); await route.fulfill({ json: { ...data, status: 'configured', configuration_mode: 'manual', effective_base_amount: 4, effective_base_unit: 'kA', measurement_side: 'unknown', base_reference_side: 'unknown', verification_state: 'unverified_historical', reference_compatibility: 'unverified' } }); });
  await select(page, c); await expect(field(page, 'measurement-side')).toHaveText('Unknown'); await expect(field(page, 'base-side')).toHaveText('Unknown'); await expect(field(page, 'reference-check')).toHaveText('Unverified');
  await page.unroute(pattern); await page.route(pattern, route => route.fulfill({ status: 503, json: { detail: 'Synthetic metadata failure' } }));
  await page.locator('#mainNavRecordingDetailsBtn').click(); await page.locator('#mainNavCalculatedChannelsBtn').click(); await expect(field(page, 'pu-status')).toHaveText('Unavailable');
  await page.unroute(pattern); await select(page, d.created.rms); await select(page, c); await expect(field(page, 'pu-status')).not.toHaveText('Unavailable');
});
