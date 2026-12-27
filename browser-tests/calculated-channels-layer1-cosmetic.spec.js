// Layer 1 cosmetic refinement (owner, 2026-12-19): category icons, the three shared Recording Details typography values, and the editor header.
// Every interaction goes through the visible controls. No evidence files are written (the screenshots are captured by the UAT scripts).
const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { openOperation, showNew, showSaved } = require('./support/calculated_channels_layer1');

const ICONS = { all: 'CC_CATEGORY_ALL', basic: 'CC_CATEGORY_BASIC', signal: 'CC_CATEGORY_SIGNAL', voltage: 'CC_CATEGORY_VOLTAGE',
  single_phase_power: 'CC_CATEGORY_SINGLE_PHASE_POWER', three_phase_power: 'CC_CATEGORY_THREE_PHASE_POWER' };
const COUNTS = { all: 14, basic: 5, signal: 2, voltage: 1, single_phase_power: 3, three_phase_power: 3 };
async function open(page, query = '?ccEditor=foundation') {
  await routeConfig(page);
  await page.goto('/index.html' + query);
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcFoundation')).toBeVisible();
}

for (const theme of ['light', 'dark']) {
  test(`all six category icons are present, compact, monochrome and aligned; the selected category takes the accent (${theme})`, async ({ page }) => {
    await open(page);
    await page.evaluate(t => PowerwaveTheme.setTheme(t), theme);
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    for (const [id, key] of Object.entries(ICONS)) {
      await page.locator(`[data-cc-category="${id}"]`).click();
      const row = page.locator(`[data-cc-category="${id}"]`);
      const probe = await page.evaluate(id => {
        const row = document.querySelector(`[data-cc-category="${id}"]`), icon = row.querySelector('.ww-cc-category-icon'), name = row.querySelector('.ww-rd-recording-item-name');
        const ib = icon.getBoundingClientRect(), nb = name.getBoundingClientRect(), css = getComputedStyle(icon);
        const asset = icon.classList.contains('ww-icon-asset');
        return { key: icon.dataset.wwIcon, w: ib.width, h: ib.height, dy: Math.abs((ib.top + ib.height / 2) - (nb.top + nb.height / 2)), color: css.color, asset,
          hasMask: asset ? /url\(/.test(icon.style.maskImage || icon.style.webkitMaskImage) : !!icon.querySelector('svg'), hidden: icon.getAttribute('aria-hidden'),
          bg: css.backgroundColor, nameLeftOfIcon: nb.left < ib.right, label: row.getAttribute('aria-label') };
      }, id);
      expect(probe.key, id).toBe(key);
      expect([probe.w, probe.h], id).toEqual([14, 14]);                    // one size for all six
      expect(probe.dy, id).toBeLessThanOrEqual(2);                         // vertically centred on the label
      expect(probe.hasMask, id).toBe(true);                                 // actually drawn (mask for an owner asset, <svg> for an inline placeholder)
      expect(probe.hidden, id).toBe('true');                                // decorative: the accessible name is unchanged
      expect(probe.nameLeftOfIcon, id).toBe(false);                         // beside, before the label
      expect(probe.label, id).toBe(`${{ all: 'All Operations', basic: 'Basic Operations', signal: 'Signal Processing', voltage: 'Voltage', single_phase_power: 'Single-phase Power', three_phase_power: 'Three-phase Power' }[id]}, ${COUNTS[id]} ${COUNTS[id] === 1 ? 'operation' : 'operations'}`);
      // selected: the accent; the others stay dim
      const color = await page.evaluate(id => { const probe = document.createElement('i'); document.body.append(probe); probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent'); const accent = getComputedStyle(probe).color; probe.remove();
        return { selected: getComputedStyle(document.querySelector(`[data-cc-category="${id}"] .ww-cc-category-icon`)).color, accent,
          other: getComputedStyle(document.querySelector(`[data-cc-category]:not([data-cc-category="${id}"]) .ww-cc-category-icon`)).color }; }, id);
      expect(color.selected, id).toBe(color.accent);
      expect(color.other, id).not.toBe(color.accent);
    }
    expect(accent).not.toBe('');
    // The counts, the selection behaviour and the operation symbols are unchanged.
    await expect(page.locator('[data-cc-category]')).toHaveCount(6);
    await page.locator('[data-cc-category="all"]').click();
    await expect(page.locator('#wwCcOperationsList [data-cc-operation]')).toHaveCount(14);
    await expect(page.locator('[data-cc-operation="absolute_value"] .ww-cc-op-symbol')).toHaveText('|x|');
    await expect(page.locator('#wwCcOperationsList .ww-cc-op .ww-icon')).toHaveCount(0);   // no redundant icon beside an operation name
  });
}

test('the category icons follow keyboard navigation and keep the card geometry', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => ['#wwCcCategoryPanel', '#wwCcOperationsPanel'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.top, b.bottom, b.left, b.right]; }));
  await page.locator('[data-cc-category="basic"]').focus();
  await page.keyboard.press('ArrowDown'); await expect(page.locator('[data-cc-category="signal"]')).toBeFocused();
  await page.keyboard.press('Enter'); await expect(page.locator('[data-cc-category="signal"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#wwCcOperationsHeading')).toHaveText('Signal Processing');
  expect(await page.evaluate(() => ['#wwCcCategoryPanel', '#wwCcOperationsPanel'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.top, b.bottom, b.left, b.right]; }))).toEqual(before);
});

test('the shared Recording Details classes carry the requested values everywhere they are consumed', async ({ page }) => {
  await open(page);
  const rem = 16, radius = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--radius').trim());
  // the rules themselves, on probes that carry only the shared class
  const probes = await page.evaluate(() => {
    const read = (cls, tag = 'div') => { const node = document.createElement(tag); node.className = cls; document.body.append(node); const css = getComputedStyle(node); const out = { size: css.fontSize, weight: css.fontWeight, radius: css.borderRadius }; node.remove(); return out; };
    return { cancel: read('ww-rd-cancel-btn', 'button'), title: read('ww-rd-panel-title', 'h2'), table: read('ww-rd-config-table') };
  });
  expect(probes.cancel.size).toBe(0.65 * rem + 'px');
  expect(probes.cancel.radius).toBe(radius);
  expect(probes.title.size).toBe((0.82 * rem) + 'px');
  expect(probes.title.weight).toBe('700');
  expect(probes.table.size).toBe((0.7 * rem) + 'px');
  // the Recording Details consumers (hidden pages still report computed style)
  const rd = await page.evaluate(() => ['#wwRdGroupsPanel .ww-rd-panel-title', '#wwRdRecordingsPanel .ww-rd-panel-title'].map(s => document.querySelector(s)).filter(Boolean).map(n => [getComputedStyle(n).fontSize, getComputedStyle(n).fontWeight]));
  expect(rd.length).toBeGreaterThan(0);
  for (const [size, weight] of rd) { expect(size).toBe(0.82 * rem + 'px'); expect(weight).toBe('700'); }
  // the Calculated Channels consumers
  await showSaved(page);
  expect(await page.locator('#wwCcNavigatorExpand').evaluate(n => [getComputedStyle(n).fontSize, getComputedStyle(n).borderRadius])).toEqual([0.65 * rem + 'px', radius]);
  expect(await page.locator('#wwCcInformationToggle').evaluate(n => getComputedStyle(n).fontSize)).toBe(0.65 * rem + 'px');
  await showNew(page);
  expect(await page.locator('#wwCcOperationsHeading').evaluate(n => [getComputedStyle(n).fontSize, getComputedStyle(n).fontWeight])).toEqual([0.82 * rem + 'px', '700']);
});

test('editor header: compact back control | operation name; accessible, keyboard operable, readable when narrow', async ({ page }) => {
  await open(page);
  await openOperation(page, 'absolute_value');
  const back = page.locator('#wwCcEditorBack'), heading = page.locator('#wwCcEditorHeading');
  await expect(heading).toHaveText('Absolute Value');                                   // no redundant "Configure" prefix
  await expect(heading).toHaveAttribute('aria-label', 'Configure Absolute Value');      // the task stays in the accessible name
  await expect(page.getByRole('heading', { name: 'Configure Absolute Value' })).toBeVisible();
  await expect(back).toHaveAccessibleName('Back to Calculated Channels');
  await expect(back).toContainText('Calculated Channels');                              // label in name
  expect(await back.locator('.ww-cc-editor-back-icon svg').count()).toBe(1);            // the left arrow icon
  const g = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), css = s => getComputedStyle(document.querySelector(s));
    return { back: r('#wwCcEditorBack'), sep: r('.ww-cc-editor-separator'), title: r('#wwCcEditorHeading'), sepBg: css('.ww-cc-editor-separator').backgroundColor, border: css('#wwCcEditorBack').borderTopWidth, bg: css('#wwCcEditorBack').backgroundColor, group: r('.ww-cc-editor-heading-group') }; });
  expect(g.back.height).toBeGreaterThanOrEqual(24); expect(g.back.width).toBeGreaterThanOrEqual(24);   // click target
  expect(g.border).toBe('0px'); expect(g.bg).toBe('rgba(0, 0, 0, 0)');                                   // not a heavy bordered button
  expect(g.sep.width).toBe(1); expect(g.sep.left).toBeGreaterThanOrEqual(g.back.right); expect(g.sep.right).toBeLessThanOrEqual(g.title.left);   // ← Calculated Channels | Absolute Value
  // keyboard: focus ring, Enter returns to the workspace (nothing assigned, so no protection prompt)
  await page.keyboard.press('Tab');
  await back.focus();
  expect(await back.evaluate(n => getComputedStyle(n).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.locator('#wwCcEditor')).toBeHidden();
  await expect(page.locator('[data-cc-operation="absolute_value"]')).toBeFocused();
});

