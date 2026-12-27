// Guided Operation Configuration (owner, 2026-12-19): numbered steps, one next-action line, Automatic | Manual, compact Settings, and one
// workflow line that leads to the real Preview and Create buttons. Presentation only: the engineering behaviour is covered by the existing
// editor, power, validation, preview and create specs, which run unchanged. Every interaction goes through the visible controls.
const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { openOperation } = require('./support/calculated_channels_layer1');
const power = require('./support/calculated_channels_power_assignment');
const ctx = require('./support/calculated_channels_context');

const OPERATIONS = ['reverse_polarity', 'absolute_value', 'multiply_constant', 'rms', 'rocof', 'addition', 'subtraction', 'line_to_line_voltage',
  'active_power', 'reactive_power', 'apparent_power', 'three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'];
// Which operations have a Settings step (editable required parameters, or read-only engineering details on demand).
const SETTINGS = new Set(['multiply_constant', 'rms', 'rocof', 'active_power', 'reactive_power', 'apparent_power',
  'three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power']);
const POWER = new Set(['active_power', 'reactive_power', 'apparent_power', 'three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power']);
const FIRST_INSTRUCTION = op => ({ active_power: 'Select a Voltage or Current role.', reactive_power: 'Select a Voltage or Current role.', apparent_power: 'Select a Voltage or Current role.',
  three_phase_active_power: 'Select an electrical role.', three_phase_reactive_power: 'Select an electrical role.', three_phase_apparent_power: 'Select an electrical role.' })[op] || 'Choose a channel in Available Channels.';

// The status box's own sentence for an operation with nothing assigned yet.
const INPUTS_NEEDED = op => ({ active_power: 'Assign the Voltage and Current inputs to continue.', reactive_power: 'Assign the Voltage and Current inputs to continue.', apparent_power: 'Assign the Voltage and Current inputs to continue.',
  three_phase_active_power: 'Assign the Voltage and Current inputs of each pair to continue.', three_phase_reactive_power: 'Assign the Voltage and Current inputs of each pair to continue.', three_phase_apparent_power: 'Assign the Voltage and Current inputs of each pair to continue.',
  addition: 'Assign at least two inputs to continue.', subtraction: 'Assign at least two inputs to continue.' })[op] || 'Assign the input channel to continue.';
async function empty(page) {
  await routeConfig(page);
  await page.goto('/index.html?ccEditor=foundation');
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcFoundation')).toBeVisible();
}
const visible = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').length);

for (const operation of OPERATIONS) {
  test(`${operation}: initial state shows the numbered steps, one instruction and only the applicable sections`, async ({ page }) => {
    await empty(page);
    await openOperation(page, operation);
    const context = operation === 'line_to_line_voltage';
    const first = page.locator(context ? '#wwCcContextStepSelect' : '#wwCcStepInputs');
    await expect(first).toBeVisible();
    await expect(first.locator('.ww-cc-step-number')).toHaveText('1');
    await expect(first.locator('.ww-cc-step-title')).toHaveText(context ? 'Select context' : 'Assign inputs');
    await expect(first).toHaveAttribute('data-current', 'true');
    if (context) {
      await expect(page.locator('#wwCcContextStepPreview .ww-cc-step-number')).toHaveText('2');
      await expect(page.locator('#wwCcContextStepPreview .ww-cc-step-title')).toHaveText('Preview & create');
      await expect(page.locator('#wwCcContextSelect')).toBeVisible();
      await expect(page.locator('#wwCcOperandEditor')).toBeHidden();                                            // no manual assignment controls
      await expect(page.locator('[data-power-role]')).toHaveCount(0);
      await expect(page.locator('#wwCcContextFlowStatus')).not.toHaveText('');
      return;
    }
    const settings = page.locator('#wwCcSettingsHeading');
    if (SETTINGS.has(operation)) {
      await expect(settings).toBeVisible();
      await expect(settings.locator('.ww-cc-step-number')).toHaveText('2');
      await expect(page.locator('#wwCcStepPreview .ww-cc-step-number')).toHaveText('3');
    } else {
      await expect(settings).toBeHidden();                                                                      // no empty Settings section
      await expect(page.locator('#wwCcStepPreview .ww-cc-step-number')).toHaveText('2');
    }
    await expect(page.locator('#wwCcStepPreview .ww-cc-step-title')).toHaveText('Preview & create');
    // exactly one instruction is on screen; the old structure line is not shown
    await expect(page.locator('#wwCcOperandActionReason')).toHaveText(FIRST_INSTRUCTION(operation));
    await expect(page.locator('#wwCcOperandStatus')).toBeHidden();
    expect(await visible(page, '#wwCcOperandActionReason, #wwCcOperandStatus, #wwCcPowerDiscovery, #wwCcPowerAssociation')).toBeLessThanOrEqual(2);
    await expect(page.locator('#wwCcOperandSelectionName')).toHaveText('No channel selected');
    // Automatic | Manual exists only where a V-I pair/set can be chosen
    await expect(page.locator('.ww-cc-power-mode')).toBeVisible({ visible: POWER.has(operation) });
    if (POWER.has(operation)) {
      await expect(page.locator('#wwCcPowerManual')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#wwCcPowerChoose')).toHaveAttribute('aria-pressed', 'false');
    }
    // the validation status box says what is missing (once); the workflow line stays silent instead of repeating it; nothing is highlighted as next
    await expect(page.locator('#wwCcValidationDetail')).toHaveText(INPUTS_NEEDED(operation));
    await expect(page.locator('#wwCcFlowStatus')).toHaveText('');
    await expect(page.locator('#wwCcEditorPreviewRun')).toHaveAttribute('data-next', 'false');
    await expect(page.locator('#wwCcEditorCreateRun')).toHaveAttribute('data-next', 'false');
    // Required editable parameters stay visible; read-only details are collapsed behind one summary; Missing samples is collapsed
    if (operation === 'multiply_constant') await expect(page.locator('#wwCcSettingConstant')).toBeVisible();
    if (operation === 'rms') { await expect(page.locator('#wwCcSettingFrequency')).toBeVisible(); await expect(page.locator('#wwCcSettingsMore')).not.toHaveAttribute('open', ''); }
    if (operation === 'rocof') { await expect(page.locator('#wwCcSettingRocofMethod')).toBeVisible(); await expect(page.locator('#wwCcSettingRocofWindow')).toBeVisible(); await expect(page.locator('#wwCcSettingsMore')).toHaveCount(0); }
    if (POWER.has(operation)) {
      await expect(page.locator('#wwCcSettingsMore')).toHaveCount(1); await expect(page.locator('#wwCcSettingsMore')).not.toHaveAttribute('open', '');
      await expect(page.locator('#wwCcSettingsSummary')).toContainText('Passive sign convention');
      await expect(page.locator('#wwCcSettingsRows select, #wwCcSettingsRows input')).toHaveCount(0);           // nothing editable is hidden or shown here
    }
    await expect(page.locator('#wwCcNullDetails')).toBeVisible(); expect(await page.locator('#wwCcNullDetails').evaluate(n => n.open)).toBe(false);
  });
}

test('manual power workflow: one instruction at a time, distinct role rows, assigned versus unassigned, then Preview and Create are the accented next actions', async ({ page }) => {
  test.setTimeout(120000);
  const d = await power.setup(page);
  await power.open(page, 'active_power');
  const reason = page.locator('#wwCcOperandActionReason');
  await expect(reason).toHaveText('Select a Voltage or Current role.');
  // Automatic | Manual: Automatic opens the chooser and applies nothing; Manual closes it again
  await page.locator('#wwCcPowerChoose').click();
  await expect(page.locator('#wwCcPowerChoose')).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#wwCcPowerManual')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#wwCcPowerPicker')).toBeVisible(); expect((await power.session(page)).occurrences).toEqual([]);
  await page.locator('#wwCcPowerManual').click();
  await expect(page.locator('#wwCcPowerPicker')).toBeHidden(); await expect(page.locator('#wwCcPowerManual')).toHaveAttribute('aria-pressed', 'true');
  expect((await power.session(page)).occurrences).toEqual([]);
  // targeting: the targeted row carries the accent, the unassigned rows are dashed
  const voltage = page.locator('.ww-cc-power-role[data-role="voltage"]'), current = page.locator('.ww-cc-power-role[data-role="current"]');
  await expect(voltage).toHaveAttribute('data-state', 'empty'); await expect(current).toHaveAttribute('data-state', 'empty');
  const look = row => row.evaluate(n => { const css = getComputedStyle(n); return { style: css.borderTopStyle, color: css.borderTopColor }; });
  const idle = await look(voltage); expect(idle.style).toBe('dashed');
  await voltage.locator('[data-power-role]').click();                                                                // the role button selects the row
  await expect(voltage).toHaveAttribute('data-targeted', 'true');
  const targeted = await look(voltage); expect(targeted.style).toBe('solid'); expect(targeted.color).not.toBe(idle.color);
  await expect(reason).toHaveText('Select a voltage channel in Available Channels.');
  await power.choose(page, power.raw(d.a, 'VA'));
  await expect(reason).toHaveText('Click + to assign the selected channel.');
  await expect(page.locator('#wwCcOperandSelectionName')).toHaveText('VA');
  await page.locator('#wwCcOperandAssign').click(); await power.frame(page);
  await expect(voltage).not.toHaveAttribute('data-state', 'empty');
  await expect(page.locator('#wwCcStepInputsState')).toHaveText('1 of 2 assigned');
  await expect(page.locator('#wwCcStepInputs')).toHaveAttribute('data-current', 'true');
  // the same channel is still selected: one informational line, not a warning
  await expect(reason).toHaveText('This input is already assigned.'); await expect(reason).toHaveAttribute('data-kind', 'next');
  await page.locator('[data-power-role="current"]').click();
  await power.choose(page, power.raw(d.a, 'IA'));
  await expect(reason).toHaveText('Click + to assign the selected channel.'); await expect(reason).toHaveAttribute('data-kind', 'next');
  await page.locator('#wwCcOperandAssign').click(); await power.frame(page);
  await expect(page.locator('#wwCcStepInputsState')).toHaveText('Inputs assigned');
  await expect(page.locator('#wwCcStepInputs')).toHaveAttribute('data-done', 'true');
  // validation (the existing preflight) decides; the guide only echoes the next action
  await expect(page.locator('#wwCcFlowStatus')).toHaveAttribute('data-kind', /preview|confirm|busy/, { timeout: 20000 });
  await expect(page.locator('#wwCcFlowStatus')).toHaveText('Ready for Preview.', { timeout: 20000 });
  await expect(page.locator('#wwCcEditorPreviewRun')).toHaveAttribute('data-next', 'true');
  await expect(page.locator('#wwCcEditorCreateRun')).toHaveAttribute('data-next', 'false');
  expect(await page.locator('#wwCcEditorPreviewRun').evaluate(n => getComputedStyle(n).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await page.locator('#wwCcEditorPreviewRun').click();
  await expect(page.locator('#wwCcFlowStatus')).toHaveText('Preview calculated. Ready to create.', { timeout: 30000 });
  await expect(page.locator('#wwCcEditorCreateRun')).toHaveAttribute('data-next', 'true');
  await expect(page.locator('#wwCcEditorPreviewRun')).toHaveAttribute('data-next', 'false');
  // stale preview invalidation: replacing an input discards the preview and Create is no longer the next action
  await page.locator('[data-power-role="voltage"]').click(); await power.choose(page, power.raw(d.a, 'VB'));
  await page.locator('#wwCcOperandAssign').click(); await power.frame(page);
  await expect(page.locator('#wwCcEditorCreateRun')).toHaveAttribute('data-next', 'false');
  await expect(page.locator('#wwCcEditorCreateRun')).toBeDisabled();
  await expect(page.locator('#wwCcFlowStatus')).not.toHaveText('Preview calculated. Ready to create.');
});

test('Settings disclosure: read-only engineering details stay on demand, nothing editable or mandatory is hidden', async ({ page }) => {
  const d = await power.setup(page);
  await power.open(page, 'active_power');
  await power.assign(page, 'voltage', power.raw(d.a, 'VA')); await power.assign(page, 'current', power.raw(d.a, 'IA'));
  const more = page.locator('#wwCcSettingsMore');
  await expect(page.locator('#wwCcSettingsSummary')).toContainText(/\d+ Hz/, { timeout: 20000 });
  await expect(page.locator('#wwCcSettingsSummary')).toContainText('1 cycle');
  await expect(more).not.toHaveAttribute('open', '');
  await page.locator('#wwCcSettingsSummary').click();
  await expect(more).toHaveAttribute('open', '');
  for (const id of ['wwCcSettingPowerFrequency', 'wwCcSettingWindow', 'wwCcSettingSign']) await expect(page.locator('#' + id)).toBeVisible();   // the complete existing settings
  // the one editable engineering parameter (Missing samples) is still reachable and keeps its default
  await page.locator('#wwCcNullDetails > summary').click();
  await expect(page.locator('#wwCcSettingNullPolicy')).toHaveValue('propagate_null');
});

test('Line-to-Line: select the context, then preview; resolved inputs are read-only', async ({ page }) => {
  test.setTimeout(120000);
  const d = await ctx.setup(page);
  await ctx.open(page); await ctx.ready(page);
  await expect(page.locator('#wwCcContextStepSelect')).toHaveAttribute('data-current', 'true');
  await expect(page.locator('#wwCcContextFlowStatus')).toHaveText(/Engineering Context|context/i);
  await ctx.select(page, d.response[0]);
  await expect(page.locator('#wwCcContextStepSelect .ww-cc-step-state')).toHaveText('Context selected');
  await expect(page.locator('#wwCcContextStepSelect')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('#wwCcContextFlowStatus')).toHaveText('Ready for Preview.', { timeout: 20000 });
  await expect(page.locator('#wwCcEditorPreviewRun')).toHaveAttribute('data-next', 'true');
  await expect(page.locator('#wwCcContextRoles button, #wwCcContextRoles input, #wwCcContextRoles select')).toHaveCount(0);   // read-only resolved inputs
});

for (const [name, size] of [['desktop', { width: 1440, height: 900 }], ['stacked', { width: 760, height: 900 }], ['narrow Configuration card', { width: 1000, height: 800 }]]) {
  for (const theme of ['light', 'dark']) {
    test(`guided Configuration card stays contained and readable: ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize(size);
      const d = await power.setup(page);
      await page.evaluate(t => PowerwaveTheme.setTheme(t), theme);
      await power.open(page, 'active_power');
      await power.assign(page, 'voltage', power.raw(d.a, 'VA'));
      const m = await page.evaluate(() => { const card = document.querySelector('#wwCcOperandEditor'), r = card.getBoundingClientRect();
        const heads = ['#wwCcStepInputs', '#wwCcSettingsHeading', '#wwCcStepPreview'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return b.width > 0 && b.left >= r.left - 1 && b.right <= r.right + 1; });
        return { overflowX: card.scrollWidth > card.clientWidth + 1, heads, docX: document.documentElement.scrollWidth > window.innerWidth }; });
      expect(m.overflowX).toBe(false); expect(m.heads).toEqual([true, true, true]); expect(m.docX).toBe(false);
      await expect(page.locator('.ww-cc-power-mode')).toBeVisible(); await expect(page.locator('#wwCcValidationStatus')).toBeVisible();   // the status box carries the sentence; the workflow line is silent while it does
    });
  }
}

test('Automatic | Manual are keyboard operable with a visible focus ring', async ({ page }) => {
  await power.setup(page);
  await power.open(page, 'active_power');
  await page.locator('#wwCcPowerManual').focus(); await page.keyboard.press('Shift+Tab');                         // keyboard modality: the ring is a :focus-visible ring
  await expect(page.locator('#wwCcPowerChoose')).toBeFocused();
  expect(await page.locator('#wwCcPowerChoose').evaluate(n => getComputedStyle(n).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.locator('#wwCcPowerPicker')).toBeVisible(); await expect(page.locator('#wwCcPowerPair')).toBeFocused();
  await page.locator('#wwCcPowerManual').focus(); await page.keyboard.press('Space');
  await expect(page.locator('#wwCcPowerPicker')).toBeHidden();
});
