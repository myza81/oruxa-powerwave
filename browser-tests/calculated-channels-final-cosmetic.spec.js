// Final Layer 2 cosmetic and responsive-layout refinements (owner, 2026-12-19): shared Recording Details spacing/tab values, the 400px stacked
// card minimum, the compact Settings presentation and the non-interactive validation status box. Presentation only: engineering behaviour
// is covered by the existing editor, validation, preview and create specs. Every interaction goes through the visible controls; no evidence
// files are written (screenshots come from the UAT scripts).
const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { openOperation } = require('./support/calculated_channels_layer1');
const v = require('./support/calculated_channels_validation');

const REM = 16;
const OPERATIONS = ['reverse_polarity', 'absolute_value', 'multiply_constant', 'rms', 'rocof', 'addition', 'subtraction',
  'active_power', 'reactive_power', 'apparent_power', 'three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'];
async function empty(page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await routeConfig(page);
  await page.goto('/index.html?ccEditor=foundation');
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcFoundation')).toBeVisible();
}
const cards = page => page.evaluate(() => Object.fromEntries(['Channels', 'Configuration', 'Input', 'Preview'].map(n => {
  const r = document.getElementById(`wwCcEditor${n}Card`).getBoundingClientRect(); return [n.toLowerCase(), [r.width, r.height]]; })));

test('shared Recording Details values: config-table and toolbar-row spacing, tab size and selected weight', async ({ page }) => {
  await empty(page);
  const probes = await page.evaluate(() => {
    const read = (cls, tag = 'div', attrs = {}) => { const n = document.createElement(tag); n.className = cls; for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, val); document.body.append(n);
      const css = getComputedStyle(n), out = { top: css.marginTop, bottom: css.marginBottom, size: css.fontSize, weight: css.fontWeight }; n.remove(); return out; };
    return { name: read('ww-rd-recording-item-name', 'span'), table: read('ww-rd-config-table'), row: read('ww-rd-toolbar-row'), tab: read('ww-rd-tab', 'button', { role: 'tab' }), selected: read('ww-rd-tab', 'button', { role: 'tab', 'aria-selected': 'true' }) };
  });
  expect(probes.table).toMatchObject({ top: '4px', bottom: '4px', size: 0.7 * REM + 'px' });   // margin-top added; 0.7rem and the bottom margin preserved
  expect(probes.row.top).toBe('4px');
  expect(await page.evaluate(() => { const n = document.createElement('div'); n.className = 'ww-cc-formula'; document.body.append(n); const size = getComputedStyle(n).fontSize; n.remove(); return size; })).toBe(0.7 * REM + 'px');   // formula display
  expect(probes.name).toMatchObject({ size: 0.7 * REM + 'px', weight: '600' });                  // recording / channel item names: 0.7rem, weight unchanged
  expect(probes.tab).toMatchObject({ size: 0.75 * REM + 'px', weight: '400' });
  expect(probes.selected).toMatchObject({ size: 0.75 * REM + 'px', weight: '700' });
  // The Calculated Channels consumers that already override the margin keep their own value (Layer 1 waveform label, both editors).
  const overridden = await page.evaluate(() => ['#wwCcWaveformLabel', '#wwCcOperandEditor', '#wwCcContextEditor'].map(s => getComputedStyle(document.querySelector(s)).marginTop));
  expect(overridden).toEqual(['0px', '0px', '0px']);
  // The Layer 1 view tabs (the shared tab class): selected tab bold, the other regular.
  const tabs = await page.locator('#wwCcViewTabs .ww-rd-tab').evaluateAll(nodes => nodes.map(n => [n.getAttribute('aria-selected'), getComputedStyle(n).fontWeight, getComputedStyle(n).fontSize]));
  for (const [selected, weight, size] of tabs) { expect(weight).toBe(selected === 'true' ? '700' : '400'); expect(size).toBe(0.75 * REM + 'px'); }
});

for (const width of [360, 480, 900]) {
  test(`stacked layout at ${width}px: all four cards are at least 400px tall and the editor stays within the page`, async ({ page }) => {
    await empty(page, width);
    await openOperation(page, 'rms');
    await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'true');
    const g = await cards(page);
    for (const [name, [, height]] of Object.entries(g)) expect(height, name).toBeGreaterThanOrEqual(400);
    expect(g.channels[1]).toBe(400); expect(g.configuration[1]).toBe(400); expect(g.input[1]).toBe(400); expect(g.preview[1]).toBe(400);
    expect(await page.locator('#wwCcEditorChannelsResize, #wwCcEditorWaveformResize').evaluateAll(nodes => nodes.every(n => n.hidden))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // the Configuration card still scrolls inside itself, and the stack scrolls as one
    const scroll = await page.evaluate(() => { const grid = document.getElementById('wwCcEditorGrid'), body = document.getElementById('wwCcOperandEditor');
      return { stack: grid.scrollHeight > grid.clientHeight, cardOverflow: getComputedStyle(body).overflowY }; });
    expect(scroll.stack).toBe(true); expect(scroll.cardOverflow).toBe('auto');
  });
}

test('desktop geometry is unchanged, and returning from the stacked layout restores the desktop minima', async ({ page }) => {
  await empty(page, 1440);
  await openOperation(page, 'rms');
  const fresh = await cards(page);
  await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'false');
  expect(fresh.input[1]).toBeGreaterThanOrEqual(260); expect(fresh.preview[1]).toBeGreaterThanOrEqual(260);
  // desktop sizing is the 260px split minimum, not the stacked 400px
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('wwCcEditorInspection')).getPropertyValue('--ww-cc-editor-wave-min').trim())).toBe('260px');
  await page.setViewportSize({ width: 480, height: 900 });
  await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'true');
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('wwCcEditorInspection')).getPropertyValue('--ww-cc-editor-wave-min').trim())).toBe('260px');   // still the desktop value while stacked
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'false');
  await expect.poll(async () => JSON.stringify(await cards(page))).toBe(JSON.stringify(fresh));
  // the vertical resizer is back, with the unchanged 260px minimum
  await expect(page.locator('#wwCcEditorWaveformResize')).toBeVisible();
  expect(await page.locator('#wwCcEditorWaveformResize').getAttribute('aria-valuemin')).toBe('260');
});

test('resizers and internal scrolling still work on desktop', async ({ page }) => {
  await empty(page, 1440);
  await openOperation(page, 'rms');
  const handle = page.locator('#wwCcEditorChannelsResize'); await expect(handle).toBeVisible();
  const before = Number(await handle.getAttribute('aria-valuenow'));
  await handle.focus(); await page.keyboard.press('ArrowRight');
  expect(Number(await handle.getAttribute('aria-valuenow'))).toBe(before + 10);
  const vertical = page.locator('#wwCcEditorWaveformResize'); const verticalBefore = Number(await vertical.getAttribute('aria-valuenow'));
  await vertical.focus(); await page.keyboard.press('ArrowDown');
  expect(Number(await vertical.getAttribute('aria-valuenow'))).toBe(verticalBefore + 10);
  expect(await page.locator('#wwCcOperandEditor').evaluate(n => getComputedStyle(n).overflowY)).toBe('auto');
});

for (const theme of ['light', 'dark']) {
  for (const width of [480, 900]) {
    test(`Settings are compact, left-aligned and readable for every operation (${theme}, ${width}px stacked)`, async ({ page }) => {
      test.setTimeout(180000);
      await empty(page, width);
      await page.evaluate(t => PowerwaveTheme.setTheme(t), theme);
      for (const operation of OPERATIONS) {
        await openOperation(page, operation);
        await expect(page.locator('#wwCcEditorGrid')).toHaveAttribute('data-stacked', 'true');
        await expect(page.locator('#wwCcNullDetails')).toBeVisible();                                   // the Settings section is built
        const m = await page.evaluate(() => {
          const card = document.getElementById('wwCcOperandEditor').getBoundingClientRect(), settings = document.getElementById('wwCcSettings');
          const controls = [...settings.querySelectorAll('select, input')].filter(n => n.getClientRects().length);
          const rect = n => n.getBoundingClientRect();
          return { cardRight: card.right, cardLeft: card.left, settingsLeft: rect(settings).left, count: controls.length,
            controls: controls.map(n => ({ id: n.id, left: rect(n).left, right: rect(n).right, width: rect(n).width, tag: n.tagName })),
            handlingLabels: [...settings.querySelectorAll('label, .ww-rd-config-label')].filter(n => n.textContent.trim() === 'Handling').length,
            nullLabels: [...settings.querySelectorAll('summary .ww-rd-config-label')].filter(n => n.textContent.trim() === 'Missing samples').length };
        });
        expect(m.handlingLabels, operation).toBe(0);
        expect(m.nullLabels, operation).toBe(1);                                                       // one Missing samples label
        for (const c of m.controls) {
          expect(c.right, operation + ' ' + c.id).toBeLessThanOrEqual(m.cardRight + 0.5);             // never past the card
          expect(c.width, operation + ' ' + c.id).toBeLessThanOrEqual(c.tag === 'SELECT' ? 18 * REM + 1 : 14 * REM + 1);   // a responsive maximum, not the whole card
        }
        await v.frame(page);
        // Missing samples: opened, there is one dropdown named by the disclosure title, its explanation, and no repeated current value
        const more = page.locator('#wwCcNullDetails'); await page.locator('#wwCcNullDetails > summary').click();
        await expect(page.locator('#wwCcSettingNullPolicy')).toBeVisible();
        await expect(page.locator('#wwCcSettingNullPolicy')).toHaveAccessibleName('Missing samples');
        await expect(page.locator('#wwCcNullCurrent')).toBeHidden();
        await expect(page.locator('#wwCcNullHint')).not.toHaveText('');
        expect(await page.locator('#wwCcNullHint').evaluate(n => n.parentElement.contains(document.getElementById('wwCcSettingNullPolicy')))).toBe(true);   // the helper text sits with its field
        const select = await page.locator('#wwCcSettingNullPolicy').boundingBox(), summary = await page.locator('#wwCcNullDetails > summary').boundingBox();
        expect(select.x).toBeLessThanOrEqual(summary.x + 24);                                             // left-aligned under its label
        await page.locator('#wwCcNullDetails > summary').click();
        await expect(more).not.toHaveAttribute('open', '');
        await expect(page.locator('#wwCcNullCurrent')).toBeVisible();                                      // collapsed: the current value is the summary
        await expect(page.locator('#wwCcNullCurrent')).toHaveText('Propagate Null');
        // required editable parameters are still visible without opening anything
        if (operation === 'multiply_constant') await expect(page.locator('#wwCcSettingConstant')).toBeVisible();
        if (operation === 'rms') await expect(page.locator('#wwCcSettingFrequency')).toBeVisible();
        if (operation === 'rocof') { await expect(page.locator('#wwCcSettingRocofMethod')).toBeVisible(); await expect(page.locator('#wwCcSettingRocofWindow')).toBeVisible(); }
        // the read-only engineering disclosure shows its value once: collapsed in the summary, opened in the rows
        if (await page.locator('#wwCcSettingsMore').count()) {
          await expect(page.locator('#wwCcSettingsSummary')).toBeVisible();
          await page.locator('#wwCcSettingsMore > summary').click();
          await expect(page.locator('#wwCcSettingsSummary')).toBeHidden();
          await expect(page.locator('#wwCcSettingWindow')).toBeVisible();
          await page.locator('#wwCcSettingsMore > summary').click();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), operation).toBeLessThanOrEqual(0);
        await page.locator('#wwCcEditorCancel').click();
        if (await page.locator('#wwCcDraftDiscardOverlay').isVisible()) await page.locator('#wwCcDraftDiscard').click();
        await expect(page.locator('#wwCcEditor')).toBeHidden();
      }
    });
  }
}

test('estimation fields keep their labels, values and options under the compact Settings presentation', async ({ page }) => {
  await empty(page, 900);
  await openOperation(page, 'reverse_polarity');
  await page.locator('#wwCcNullDetails > summary').click();
  const policy = page.locator('#wwCcSettingNullPolicy');
  expect(await policy.locator('option').evaluateAll(o => o.map(n => n.value))).toEqual(['propagate_null', 'treat_null_as_zero', 'estimate_missing_data', 'require_manual_value']);
  await policy.selectOption('estimate_missing_data');
  await expect(page.locator('#wwCcEstimation')).toBeVisible();
  await expect(page.locator('#wwCcEstimation > .ww-rd-config-label')).toHaveText(['Method', 'Maximum gap']);
  await expect(page.locator('#wwCcSettingMaxGap')).toBeVisible();
  expect(await page.locator('#wwCcSettingEstimationMethod').evaluate(n => n.getBoundingClientRect().width)).toBeLessThanOrEqual(18 * REM + 1);
  await expect(page.locator('#wwCcNullCurrent')).toBeHidden();
});

test('validation status box: rectangular, non-interactive, accessible, one sentence, no repetition of the workflow line', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    await empty(page, 900);
    await page.evaluate(t => PowerwaveTheme.setTheme(t), theme);
    await openOperation(page, 'active_power');
    const box = page.locator('#wwCcValidationStatus'), title = page.locator('#wwCcValidationChip'), detail = page.locator('#wwCcValidationDetail');
    await box.scrollIntoViewIfNeeded();
    await expect(box).toBeVisible();
    await expect(box).toHaveAttribute('role', 'status'); await expect(box).toHaveAttribute('aria-live', 'polite');
    await expect(title).toHaveText('Incomplete configuration');
    await expect(detail).toHaveText('Assign the Voltage and Current inputs to continue.');
    await expect(page.locator('#wwCcValidationIcon')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('#wwCcValidationIcon')).toHaveAttribute('data-ww-icon', 'CC_STATUS_WARNING');   // incomplete: warning triangle
    const icon = await page.locator('#wwCcValidationIcon').evaluate(n => { const s = n.querySelector('svg').getBoundingClientRect(), i = n.getBoundingClientRect(), t = document.getElementById('wwCcValidationChip').getBoundingClientRect();
      return { w: s.width, h: s.height, text: n.textContent, color: getComputedStyle(n).color, boxColor: getComputedStyle(n.closest('.ww-cc-status-box')).color, dy: Math.abs((i.top + i.height / 2) - (t.top + t.height / 2)) }; });
    expect(icon).toMatchObject({ w: 16, h: 16, text: '' }); expect(icon.color).toBe(icon.boxColor); expect(icon.dy).toBeLessThanOrEqual(6);
    // the workflow line does not repeat the status box
    await expect(page.locator('#wwCcFlowStatus')).toHaveText(''); expect(await page.locator('#wwCcFlowStatus').isVisible()).toBe(false);
    // not a button: no button semantics, not focusable, small radius, default cursor, and hovering changes nothing
    expect(await box.evaluate(n => n.tagName.toLowerCase() + '|' + n.getAttribute('tabindex') + '|' + n.closest('button, a') + '|' + n.querySelectorAll('button, a, input, [tabindex]').length)).toBe('div|null|null|0');
    const look = () => box.evaluate(n => { const c = getComputedStyle(n); return [c.cursor, c.borderRadius, c.backgroundColor, c.borderTopColor, c.borderLeftColor, c.boxShadow, c.color]; });
    const before = await look();
    expect(before[0]).toBe('default'); expect(before[1]).toBe('4px'); expect(before[1]).not.toBe('999px');
    await box.hover(); expect(await look()).toEqual(before);
    await page.mouse.down(); expect(await look()).toEqual(before); await page.mouse.up();
    // visually distinct from the real button beside it (the findings toggle is absent while empty; compare with the Cancel button instead)
    const button = await page.locator('#wwCcEditorCancel').evaluate(n => { const c = getComputedStyle(n); return [c.borderRadius, c.cursor]; });
    expect(button[1]).toBe('pointer'); expect(before[0]).not.toBe(button[1]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('status box: the ready state is title-only, the sentence follows the model, and the toggle stays a real button', async ({ page }) => {
  test.setTimeout(240000);
  await routeConfig(page);
  const d = await v.populate(page);
  await v.openAvailable(page, 'reverse_polarity');
  const box = page.locator('#wwCcValidationStatus'), detail = page.locator('#wwCcValidationDetail');
  await expect(v.chip(page)).toHaveText('Incomplete configuration');
  await expect(detail).toHaveText('Assign the input channel to continue.');
  await v.pick(page, v.raw(d.a, 'VA'));
  await v.settled(page, 'Configuration valid');
  await expect(box).toHaveAttribute('data-state', 'valid');
  await expect(page.locator('#wwCcValidationIcon')).toHaveAttribute('data-ww-icon', 'CC_STATUS_VALID');
  await expect(detail).toBeHidden();                                                                 // nothing to add to "Configuration valid"
  await expect(page.locator('#wwCcFlowStatus')).toHaveText('Ready for Preview.');                    // the workflow line now leads to Preview (a different sentence)
  expect(await v.chip(page).evaluate(n => getComputedStyle(n).cursor)).toBe('default');             // text, not a control
  await v.leave(page);
  // Multiply by Constant: the one missing required setting is named, not the inputs
  await v.openAvailable(page, 'multiply_constant');
  await v.pick(page, v.raw(d.a, 'VA'));
  await v.settled(page, 'Incomplete configuration');
  await expect(detail).toHaveText('Enter the constant to continue.');
  await expect(page.locator('#wwCcFlowStatus')).toHaveText('');
  await page.locator('#wwCcSettingConstant').fill('2');
  await v.settled(page, 'Configuration valid');
  await expect(detail).toBeHidden();
  await v.leave(page);
});

test('power role rows centre their role label, content and clear control vertically', async ({ page }) => {
  await empty(page, 900);
  await openOperation(page, 'active_power');
  const roles = page.locator('.ww-cc-power-role'); await expect(roles).toHaveCount(2);
  expect(await roles.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).alignItems))).toEqual(['center', 'center']);
  const drift = await roles.first().evaluate(row => { const box = row.getBoundingClientRect(); return [...row.children].filter(c => c.getClientRects().length).map(c => { const r = c.getBoundingClientRect(); return Math.abs((r.top + r.height / 2) - (box.top + box.height / 2)); }); });
  for (const d of drift) expect(d).toBeLessThanOrEqual(8);
});

test('operation labels are 0.75rem while the channel-assignment labels keep the shared 0.7rem', async ({ page }) => {
  await empty(page, 1440);
  const size = selector => page.locator(selector).first().evaluate(n => getComputedStyle(n).fontSize);
  expect(await size('[data-cc-category="basic"] .ww-rd-recording-item-name')).toBe(0.75 * REM + 'px');   // category rows
  await page.locator('[data-cc-category="all"]').click();
  expect(await size('[data-cc-operation="rms"] .ww-cc-op-name')).toBe(0.75 * REM + 'px');                  // operation items
  await openOperation(page, 'active_power');
  await page.locator('[data-power-role="voltage"]').click();
  expect(await size('.ww-cc-power-role .ww-rd-recording-item-name')).toBe(0.7 * REM + 'px');              // channel assignment (power role rows)
});

test('status icons follow the model state: error for a blocker, circled exclamation for a required confirmation, loading while validating', async ({ page }) => {
  test.setTimeout(240000);
  let inject = null, delayMs = 0;
  await routeConfig(page);
  await page.route('**/calculated-channels/preflight', async route => {
    if (delayMs) await new Promise(r => setTimeout(r, delayMs));
    const response = await route.fetch(), body = await response.json();
    if (inject === 'blocker') body.findings.push({ code: 'example_blocker', check_id: 'example', severity: 'blocker', input_index: null, message: 'Example blocking condition.', acknowledgement: null });
    if (inject === 'confirm') body.findings.push({ code: 'example_ack', check_id: 'example', severity: 'acknowledgement_required', input_index: null, message: 'The voltage reference is not named in the channels.', acknowledgement: { id: 'voltage_reference', digest: 'presentation', state: 'required' } });
    await route.fulfill({ response, json: body });
  });
  const d = await v.populate(page);
  const icon = page.locator('#wwCcValidationIcon');
  for (const [mode, state, key] of [['blocker', 'Blocked', 'CC_STATUS_BLOCKED'], ['confirm', 'Confirmation required', 'CC_STATUS_CONFIRM']]) {
    inject = mode; await v.openAvailable(page, 'reverse_polarity'); await v.pick(page, v.raw(d.a, 'VA')); await v.settled(page, state);
    await expect(icon).toHaveAttribute('data-ww-icon', key);
    expect(await icon.evaluate(n => n.querySelector('svg').getBoundingClientRect().width)).toBe(16);
    await v.leave(page);
  }
  inject = null; delayMs = 2500;
  await v.openAvailable(page, 'reverse_polarity'); await v.pick(page, v.raw(d.a, 'VA'));
  await expect(v.chip(page)).toHaveText('Validating…');
  await expect(icon).toHaveAttribute('data-ww-icon', 'CC_STATUS_VALIDATING');
  expect(await icon.locator('svg').evaluate(n => getComputedStyle(n).animationName)).toBe('spin');
  delayMs = 0; await v.settled(page, 'Configuration valid');
  await expect(icon).toHaveAttribute('data-ww-icon', 'CC_STATUS_VALID');
  expect(await icon.locator('svg').evaluate(n => getComputedStyle(n).animationName)).toBe('none');
});

test('the creation name field is 0.75rem and the footer keeps a single-row footer', async ({ page }) => {
  await empty(page, 1440);
  await openOperation(page, 'absolute_value');
  const input = page.locator('#wwCcEditorCreateNames input').first();
  await expect(input).toBeVisible();
  expect(await input.evaluate(n => getComputedStyle(n).fontSize)).toBe(0.75 * REM + 'px');
  const m = await page.evaluate(() => ({ input: document.querySelector('#wwCcEditorCreateNames input').getBoundingClientRect().height, create: document.getElementById('wwCcEditorCreateRun').getBoundingClientRect().height, footer: document.querySelector('.ww-cc-editor-footer').getBoundingClientRect().height }));
  expect(m.input).toBeLessThanOrEqual(m.create + 1);        // no taller than the row's primary control, so the footer is still one row
  expect(m.footer).toBeLessThan(m.create + 24);
});
