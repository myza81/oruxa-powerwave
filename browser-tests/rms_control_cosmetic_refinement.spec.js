// RMS Waveform Toggle, UAT cosmetic refinements 01, 02 and 03: the ENG/PU and Instantaneous/RMS pane controls share one visual pattern (8px corners, flat selected state).
// Synthetic COMTRADE only. Run one spec at a time (shared ports).
// `capture` writes screenshots and computed-style measurements and asserts nothing (so it also runs against the pre-refinement baseline);
// COSMETIC_LABEL ("before" / "after") names the output files, COSMETIC_OUT the directory.
const base = require('./support/test');
const fs = require('fs');
const path = require('path');
const { setupPaneScenario } = require('./support/waveform_pane_helpers');
const { expect } = base;
const test = base.test;
test.setTimeout(120000);

const LABEL = process.env.COSMETIC_LABEL || 'after';
const OUT = process.env.COSMETIC_OUT || path.join(__dirname, '..', 'test-results', 'cosmetic');

const UNIT = '.ww-pane-unit-mode';
const REPR = '.ww-pane-repr';
const PROPS = ['height', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderTopStyle', 'borderTopColor', 'borderRightWidth',
  'borderBottomWidth', 'borderLeftWidth', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius',
  'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'boxShadow', 'outlineStyle', 'outlineWidth', 'outlineOffset', 'opacity', 'cursor'];

async function open(page, theme) {
  await page.setViewportSize({ width: 1440, height: 800 });
  const scenario = await setupPaneScenario(page, { sources: 1, voltages: 3, currents: true });
  await page.evaluate(name => PowerwaveTheme.setTheme(name), theme);
  const pane = page.locator('.ww-panel').nth(await page.evaluate(() => ww.panels.findIndex(panel => panel.channels.some(channel => channel.engineeringType === 'Voltage'))));
  await expect(pane.locator(UNIT)).toBeVisible();
  await expect(pane.locator(REPR)).toBeVisible();
  return { scenario, pane, header: pane.locator('.ww-panel-header') };
}

// Computed style of one button plus its box, for the measurements file.
function styleOf(locator) {
  return locator.evaluate((el, props) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const out = { box: { x: box.x, y: box.y, width: box.width, height: box.height } };
    for (const prop of props) out[prop] = style[prop];
    return out;
  }, PROPS);
}

async function states(pane) {
  const buttons = {
    'unit-selected': pane.locator(`${UNIT} button[data-pane-unit-mode="engineering"]`),
    'unit-unselected': pane.locator(`${UNIT} button[data-pane-unit-mode="per_unit"]`),
    'repr-selected': pane.locator(`${REPR} button[data-pane-repr="native"]`),
    'repr-unselected': pane.locator(`${REPR} button[data-pane-repr="rms"]`),
  };
  const out = {};
  for (const [name, locator] of Object.entries(buttons)) out[name] = await styleOf(locator);
  return { buttons, out };
}

for (const theme of ['light', 'dark']) {
  test(`capture ${LABEL} ${theme}`, async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    const { pane, header } = await open(page, theme);
    const controls = header.locator('.ww-pane-header-tools');
    const shoot = async name => controls.screenshot({ path: path.join(OUT, `${LABEL}-${theme}-${name}.png`) });
    const measured = { rest: (await states(pane)).out };
    await shoot('1-default');
    await pane.locator(`${REPR} button[data-pane-repr="rms"]`).click();
    await expect(pane.locator(`${REPR} button[data-pane-repr="rms"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForFunction(() => wwRepr.active === 0 && ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)));
    await pane.locator(`${UNIT} button[data-pane-unit-mode="per_unit"]`).click();
    await page.waitForFunction(() => wwRepr.active === 0 && ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)));
    await page.mouse.move(0, 0);
    measured.rmsPu = (await states(pane)).out;
    await shoot('2-rms-and-pu-selected');
    const { buttons } = await states(pane);
    await buttons['unit-unselected'].focus();
    await page.keyboard.press('Tab');             // move off, then back with the keyboard so :focus-visible applies
    await page.keyboard.press('Shift+Tab');
    measured.focusUnit = await styleOf(pane.locator(`${UNIT} button:focus`));
    await shoot('3-focus-unit');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    measured.focusRepr = await styleOf(pane.locator(`${REPR} button:focus`));
    await shoot('4-focus-repr');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.locator(`${UNIT} button[data-pane-unit-mode="engineering"]`).first().hover();
    measured.hoverUnit = await styleOf(pane.locator(`${UNIT} button[data-pane-unit-mode="engineering"]`));
    await shoot('5-hover-unit-unselected');
    await pane.locator(`${REPR} button[data-pane-repr="native"]`).hover();
    measured.hoverRepr = await styleOf(pane.locator(`${REPR} button[data-pane-repr="native"]`));
    await shoot('6-hover-repr-unselected');
    fs.writeFileSync(path.join(OUT, `${LABEL}-${theme}-metrics.json`), JSON.stringify(measured, null, 2));
  });
}

for (const theme of ['light', 'dark']) {
  test(`both controls use one 8px-cornered pattern (${theme})`, async ({ page }) => {
    const { pane } = await open(page, theme);
    const { out, buttons } = await states(pane);
    const same = ['height', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderTopStyle', 'borderLeftWidth',
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'borderTopLeftRadius', 'borderBottomRightRadius'];
    for (const prop of same) {
      for (const name of ['unit-unselected', 'repr-unselected', 'repr-selected']) expect(out[name][prop], `${name} ${prop}`).toBe(out['unit-selected'][prop]);
    }
    // 8px corners on every button, selected and unselected; the group container draws nothing and stays unrounded (overflow visible).
    for (const [name, style] of Object.entries(out)) {
      for (const corner of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius']) expect(style[corner], `${name} ${corner}`).toBe('8px');
    }
    for (const group of [UNIT, REPR]) {
      const radius = await pane.locator(`${group} .theme-toggle`).evaluate(el => getComputedStyle(el).borderTopLeftRadius);
      expect(radius, `${group} container`).toBe('0px');
    }
    // Same unselected / selected look in both controls.
    expect(out['repr-unselected'].backgroundColor).toBe(out['unit-unselected'].backgroundColor);
    expect(out['repr-unselected'].color).toBe(out['unit-unselected'].color);
    expect(out['repr-selected'].backgroundColor).toBe(out['unit-selected'].backgroundColor);
    expect(out['repr-selected'].boxShadow).toBe(out['unit-selected'].boxShadow);
    // Refinement 02: no inset shadow / underline bar when selected; the selected segment keeps its tint and a visible border.
    expect(out['repr-selected'].boxShadow).toBe('none');
    expect(out['unit-selected'].boxShadow).toBe('none');
    for (const name of ['unit-selected', 'repr-selected']) {
      expect(out[name].borderTopWidth).toBe('1px');
      expect(out[name].borderTopColor, `${name} border is visible`).not.toBe('rgba(0, 0, 0, 0)');
      expect(out[name].borderTopColor).toBe(out['unit-selected'].borderTopColor);
    }
    expect(out['unit-unselected'].borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(out['repr-unselected'].borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(out['repr-unselected'].boxShadow).toBe('none');
    expect(out['unit-unselected'].boxShadow).toBe('none');
    // Vertical alignment: every button box shares one top edge and one height.
    for (const name of ['unit-unselected', 'repr-selected', 'repr-unselected']) {
      expect(Math.abs(out[name].box.y - out['unit-selected'].box.y), `${name} y`).toBeLessThan(0.6);
      expect(out[name].box.height).toBe(out['unit-selected'].box.height);
    }
    // Accessibility attributes are retained.
    await expect(buttons['unit-selected']).toHaveAttribute('aria-pressed', 'true');
    await expect(buttons['unit-unselected']).toHaveAttribute('aria-pressed', 'false');
    await expect(buttons['repr-selected']).toHaveAttribute('aria-pressed', 'true');
    await expect(buttons['repr-unselected']).toHaveAttribute('aria-pressed', 'false');
    await expect(pane.locator(UNIT)).toHaveAttribute('role', 'group');
    await expect(pane.locator(REPR)).toHaveAttribute('role', 'group');
    await expect(pane.locator(REPR)).toHaveAttribute('aria-label', 'Waveform representation');
    await expect(buttons['repr-selected']).toHaveAttribute('aria-label', 'Instantaneous waveform');
    await expect(buttons['repr-unselected']).toHaveText('RMS');
    await expect(buttons['repr-selected'].locator('.ww-icon')).toHaveCount(1);
  });

  test(`hover and keyboard focus are the same in both controls (${theme})`, async ({ page }) => {
    const { pane } = await open(page, theme);
    const unit = pane.locator(`${UNIT} button[data-pane-unit-mode="per_unit"]`);
    const repr = pane.locator(`${REPR} button[data-pane-repr="rms"]`);
    await unit.hover();
    const hoverUnit = await styleOf(unit);
    await repr.hover();
    const hoverRepr = await styleOf(repr);
    for (const prop of ['backgroundColor', 'color', 'borderTopWidth', 'borderTopStyle', 'boxShadow', 'height']) expect(hoverRepr[prop], `hover ${prop}`).toBe(hoverUnit[prop]);
    await page.mouse.move(0, 0);
    await unit.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(unit).toBeFocused();
    const focusUnit = await styleOf(unit);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(repr).toBeFocused();
    const focusRepr = await styleOf(repr);
    for (const prop of ['outlineStyle', 'outlineWidth', 'outlineOffset']) expect(focusRepr[prop], `focus ${prop}`).toBe(focusUnit[prop]);
    expect(focusUnit.outlineStyle).toBe('solid');
  });
}

test('the two controls stay functionally independent', async ({ page }) => {
  const { pane } = await open(page, 'light');
  const state = () => page.evaluate(() => ({
    repr: [...document.querySelectorAll('.ww-pane-repr button[aria-pressed="true"]')].map(el => el.dataset.paneRepr),
    unit: [...document.querySelectorAll('.ww-pane-unit-mode button[aria-pressed="true"]')].map(el => el.dataset.paneUnitMode),
  }));
  await pane.locator(`${REPR} button[data-pane-repr="rms"]`).click();
  await page.waitForFunction(() => wwRepr.active === 0 && ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)));
  let now = await state();
  expect(now.repr).toContain('rms');
  expect(now.unit.every(mode => mode === 'engineering')).toBe(true);
  await pane.locator(`${UNIT} button[data-pane-unit-mode="per_unit"]`).click();
  await page.waitForFunction(() => wwRepr.active === 0 && ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)));
  now = await state();
  expect(now.repr).toContain('rms');
  expect(now.unit).toContain('per_unit');
  await pane.locator(`${REPR} button[data-pane-repr="native"]`).click();
  await page.waitForFunction(() => wwRepr.active === 0 && ww.panels.every(panel => !panel.reprStage && (!panel.loadingEl || panel.loadingEl.hidden)));
  now = await state();
  expect(now.unit).toContain('per_unit');
  expect(now.repr.every(mode => mode === 'native')).toBe(true);
});
