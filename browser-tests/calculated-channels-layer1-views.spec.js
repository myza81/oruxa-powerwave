// Layer 1 (owner-approved 2026-12-18): New Calculation / Saved Channels views, shared two-card geometry, direct operation launch and the
// collapsible Channel Information. Every interaction goes through the visible controls.
const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { populate } = require('./support/calculated_channels_navigator');
const { openOperation, showNew, showSaved, operationItem } = require('./support/calculated_channels_layer1');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');

const CATEGORIES = { all: 14, basic: 5, signal: 2, voltage: 1, single_phase_power: 3, three_phase_power: 3 };
const MEMBERS = {
  basic: ['reverse_polarity', 'absolute_value', 'multiply_constant', 'addition', 'subtraction'], signal: ['rms', 'rocof'], voltage: ['line_to_line_voltage'],
  single_phase_power: ['active_power', 'reactive_power', 'apparent_power'], three_phase_power: ['three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'],
};
const ALL_IDS = Object.values(MEMBERS).flat();
const visibleCards = page => page.evaluate(() => ['#wwCcCategoryPanel', '#wwCcOperationsPanel', '#wwCcNavigatorPanel', '#wwCcWaveformCard']
  .map(s => document.querySelector(s)).filter(e => e && e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { id: e.id, top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; }));
const close = (a, b, tolerance = 0.5) => Math.abs(a - b) <= tolerance;
async function empty(page, query = '') {
  await routeConfig(page);
  await page.goto('/index.html' + query);
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcFoundation')).toBeVisible();
}

test('empty workspace opens New Calculation with no top-level heading; the selector sits upper left, aligned with the cards', async ({ page }) => {
  await empty(page);
  await expect(page.locator('#wwCcViewNewTab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#wwCcNewView')).toBeVisible();
  await expect(page.locator('#wwCcSavedView')).toBeHidden();
  await expect(page.locator('#wwCcViewSavedTab')).toHaveText('Saved Channels (0)');
  await expect(page.locator('#wwCcFoundation').getByRole('heading', { name: 'Calculated Channels', exact: true })).toHaveCount(0);
  await expect(page.locator('#wwCcNavigatorHeading')).toHaveCount(0);
  const g = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const t = r('#wwCcViewTabs'), c = r('#wwCcCategoryPanel'), first = r('#wwCcViewNewTab'), f = r('#wwCcFoundation'); return { tabs: t.toJSON(), card: c.toJSON(), first: first.toJSON(), foundation: f.toJSON() }; });
  expect(close(g.tabs.left, g.card.left)).toBe(true);                // aligned with the floating cards
  expect(close(g.first.left, g.card.left)).toBe(true);              // the first tab starts at the card edge: upper left
  expect(g.tabs.bottom).toBeLessThanOrEqual(g.card.top);            // above the cards
  expect(g.tabs.height).toBeLessThanOrEqual(40);                    // compact, not a toolbar
  expect(g.card.top - g.tabs.bottom).toBeLessThanOrEqual(12);       // no extra vertical spacing
  expect(g.tabs.top - g.foundation.top).toBeLessThanOrEqual(2);
});

test('the six categories list their operations with counts; All Operations lists all 14', async ({ page }) => {
  await empty(page);
  const names = await page.locator('#wwCcCategoryList [data-cc-category] .ww-rd-recording-item-name').allTextContents();
  expect(names).toEqual(['All Operations', 'Basic Operations', 'Signal Processing', 'Voltage', 'Single-phase Power', 'Three-phase Power']);
  expect(await page.locator('#wwCcCategoryList .ww-cc-category-count').allTextContents()).toEqual(Object.values(CATEGORIES).map(String));
  await expect(page.locator('[data-cc-category="basic"]')).toHaveAttribute('aria-selected', 'true');   // initial category
  await expect(page.locator('#wwCcOperationsHeading')).toHaveText('Basic Operations');
  for (const [id, count] of Object.entries(CATEGORIES)) {
    await page.locator(`[data-cc-category="${id}"]`).click();
    await expect(page.locator('[data-cc-operation]')).toHaveCount(count);
    const ids = await page.locator('[data-cc-operation]').evaluateAll(es => es.map(e => e.dataset.ccOperation));
    expect([...ids].sort()).toEqual([...(id === 'all' ? ALL_IDS : MEMBERS[id])].sort());
    await expect(page.locator('[data-cc-category="' + id + '"]')).toHaveAttribute('aria-selected', 'true');
  }
});

test('items are flat buttons with name, symbol, description and chevron; the L-L symbol uses true subscripts; never more than two columns', async ({ page }) => {
  await empty(page);
  await page.locator('[data-cc-category="all"]').click();
  for (const id of ALL_IDS) {
    const item = page.locator(`[data-cc-operation="${id}"]`);
    expect(await item.evaluate(e => e.tagName)).toBe('BUTTON');
    for (const part of ['.ww-cc-op-name', '.ww-cc-op-symbol', '.ww-cc-op-desc', '.ww-cc-op-chevron']) await expect(item.locator(part)).not.toHaveText('');
  }
  await expectTrueSubscripts(page.locator('[data-cc-operation="line_to_line_voltage"] .ww-cc-op-symbol .ww-electrical-symbol'), 3);
  // Two columns once the right card is at least 600 px wide (viewport minus the 52 px navigation, 32 px page padding, 260 px left card and 10 px gap), otherwise one.
  for (const [width, columns] of [[1440, 2], [1100, 2], [960, 2], [940, 1]]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => new Set([...document.querySelectorAll('[data-cc-operation]')].map(e => Math.round(e.getBoundingClientRect().left))).size)).toBe(columns);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('search spans every category; clearing it restores the chosen category', async ({ page }) => {
  await empty(page);
  await page.locator('[data-cc-category="signal"]').click();
  const search = page.locator('#wwCcOperationsSearch');
  await search.fill('power');
  await expect(page.locator('#wwCcOperationsHeading')).toHaveText('Search results');
  const ids = await page.locator('[data-cc-operation]').evaluateAll(es => es.map(e => e.dataset.ccOperation));
  expect(ids.sort()).toEqual([...MEMBERS.single_phase_power, ...MEMBERS.three_phase_power].sort());
  await search.fill('rms'); await expect(page.locator('[data-cc-operation]')).toHaveCount(1);
  await search.fill('zzz'); await expect(page.locator('#wwCcOperationsList')).toContainText('No matching operations.');
  await search.fill('');
  await expect(page.locator('#wwCcOperationsHeading')).toHaveText('Signal Processing');
  await expect(page.locator('[data-cc-operation]')).toHaveCount(2);
  await expect(page.locator('[data-cc-category="signal"]')).toHaveAttribute('aria-selected', 'true');
});

test('with saved channels the workspace opens on Saved Channels (n); both views keep identical, aligned card geometry', async ({ page }) => {
  await populate(page);
  await expect(page.locator('#wwCcViewSavedTab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#wwCcViewSavedTab')).toHaveText('Saved Channels (12)');
  await expect(page.locator('#wwCcSavedView')).toBeVisible();
  await expect(page.locator('#wwCcNewView')).toBeHidden();
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1000, height: 700 }]) {
    await page.setViewportSize(size);
    const rects = [];
    await showSaved(page);
    const saved = await visibleCards(page);
    rects.push(saved);
    await page.locator('#wwCcNavigatorList [data-calculated-id]').first().click();
    rects.push(await visibleCards(page));
    await page.locator('#wwCcInformationToggle').click();
    rects.push(await visibleCards(page));
    await page.locator('#wwCcInformationToggle').click();
    await showNew(page);
    for (const category of ['all', 'basic', 'voltage', 'three_phase_power']) { await page.locator(`[data-cc-category="${category}"]`).click(); rects.push(await visibleCards(page)); }
    for (const cards of rects) {
      expect(cards).toHaveLength(2);
      expect(close(cards[0].top, cards[1].top)).toBe(true);
      expect(close(cards[0].bottom, cards[1].bottom)).toBe(true);
      expect(close(cards[0].height, cards[1].height)).toBe(true);
      expect(close(cards[0].width, 260)).toBe(true);                  // the compact left card, the same in both views
      expect(close(cards[0].right + 10, cards[1].left)).toBe(true);   // one consistent gap
    }
    for (const cards of rects) for (const key of ['top', 'bottom', 'left', 'right']) expect(close(cards[1][key], rects[0][1][key])).toBe(true);   // views and states never move the cards
  }
});

test('stacked layout at a narrow width: cards one above the other, no horizontal overflow, the page scrolls', async ({ page }) => {
  await populate(page);
  await page.setViewportSize({ width: 640, height: 800 });
  for (const view of ['saved', 'new']) {
    await (view === 'saved' ? showSaved(page) : showNew(page));
    await expect(page.locator('#wwCcFoundation')).toHaveAttribute('data-stacked', 'true');
    const cards = await visibleCards(page);
    expect(cards).toHaveLength(2);
    expect(cards[1].top).toBeGreaterThanOrEqual(cards[0].bottom - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await expect(page.locator('#wwCcNavigatorResize')).toBeHidden();
});

test('view, search, filter, category and selection state survive switching views', async ({ page }) => {
  await populate(page);
  await page.locator('#wwCcNavigatorSearch').fill('voltage');
  await page.locator('#wwCcNavigatorFilters [data-filter="Voltage"]').click();
  await page.locator('#wwCcNavigatorSort').selectOption('name-desc');
  const row = page.locator('#wwCcNavigatorList [data-calculated-id]').first();
  const id = await row.getAttribute('data-calculated-id');
  await row.click();
  await showNew(page);
  await page.locator('[data-cc-category="power"], [data-cc-category="single_phase_power"]').first().click();
  await page.locator('#wwCcOperationsSearch').fill('apparent');
  await showSaved(page);
  await expect(page.locator('#wwCcNavigatorSearch')).toHaveValue('voltage');
  await expect(page.locator('#wwCcNavigatorFilters [data-filter="Voltage"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#wwCcNavigatorSort')).toHaveValue('name-desc');
  await expect(page.locator(`#wwCcNavigatorList [data-calculated-id="${id}"]`)).toHaveAttribute('aria-selected', 'true');
  await showNew(page);
  await expect(page.locator('#wwCcOperationsSearch')).toHaveValue('apparent');
  expect(await page.evaluate(() => wwCcOperations.categoryId)).toBe('single_phase_power');
  // leaving the page and returning keeps the engineer's choice too
  await page.locator('#mainNavRecordingDetailsBtn').click();
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await expect(page.locator('#wwCcViewNewTab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#wwCcOperationsSearch')).toHaveValue('apparent');
});

test('view selector keyboard: arrows move and activate, Tab leaves the tab list on the selected tab', async ({ page }) => {
  await empty(page);
  await page.locator('#wwCcViewNewTab').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#wwCcViewSavedTab')).toBeFocused();
  await expect(page.locator('#wwCcSavedView')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.locator('#wwCcViewNewTab')).toBeFocused();
  await expect(page.locator('#wwCcNewView')).toBeVisible();
  expect(await page.locator('#wwCcViewSavedTab').getAttribute('tabindex')).toBe('-1');
});

test('every one of the 14 operations opens its editor directly from its item, with no Configure Operation step, and Back returns to that item', async ({ page }) => {
  test.setTimeout(240000);
  await empty(page, '?ccEditor=foundation');
  await expect(page.locator('#wwCcLegacyCreateBtn')).toHaveCount(0);
  await page.locator('[data-cc-category="all"]').click();
  for (const id of ALL_IDS) {
    const label = await page.locator(`[data-cc-operation="${id}"] .ww-cc-op-name`).textContent();
    await page.locator(`[data-cc-operation="${id}"]`).click();
    await expect(page.locator('#wwCcEditor')).toBeVisible();
    await expect(page.locator('#wwCcEditorHeading')).toHaveText(label); await expect(page.locator('#wwCcEditorHeading')).toHaveAttribute('aria-label', 'Configure ' + label);
    await expect(page.locator('#wwCcFoundation')).toBeHidden();
    await page.locator('#wwCcEditorBack').click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    await expect(page.locator('#wwCcFoundation')).toBeVisible();
    await expect(page.locator(`[data-cc-operation="${id}"]`)).toBeFocused();
    expect(await page.evaluate(() => wwCcOperations.categoryId)).toBe('all');
  }
});

test('keyboard activation launches an operation; arrows move between items and categories', async ({ page }) => {
  await empty(page, '?ccEditor=foundation');
  await page.locator('[data-cc-category="basic"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-cc-category="signal"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-cc-category="signal"]')).toHaveAttribute('aria-selected', 'true');
  const first = page.locator('[data-cc-operation="rms"]');
  await first.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-cc-operation="rocof"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#wwCcEditorHeading')).toHaveText('ROCOF');
});

// The populated-draft exit protection itself (Keep/Discard, retired old-session commands, unload warning) is Layer 2's and is covered by
// calculated-channels-operands.spec.js, which now reaches its drafts through these same visible Layer 1 controls.
test('returning from the editor keeps the Layer 1 view, category and search', async ({ page }) => {
  await populate(page);
  await page.goto('/index.html?ccEditor=foundation');
  await page.locator('#mainNavCalculatedChannelsBtn').click();
  await showNew(page);
  await page.locator('[data-cc-category="signal"]').click();
  await page.locator('#wwCcOperationsSearch').fill('rm');
  await openOperation(page, 'rms');
  await expect(page.locator('#wwCcEditor')).toBeVisible();
  await page.locator('#wwCcEditorBack').click();
  await expect(page.locator('#wwCcEditor')).toBeHidden();
  expect(await page.evaluate(() => [wwCcViews.view, wwCcOperations.categoryId, wwCcOperations.searchText])).toEqual(['new', 'signal', 'rm']);
  await expect(page.locator('[data-cc-operation="rms"]')).toBeFocused();
});

const alpha = page => page.locator('#wwCcNavigatorList [data-calculated-id]', { hasText: 'Alpha Voltage' }).first();
const plotHeight = page => page.locator('#wwCcWaveformPlot').evaluate(e => e.getBoundingClientRect().height);

test('Channel Information is collapsed, reads nothing while collapsed, and opening or closing it never changes the two cards', async ({ page }) => {
  await populate(page);
  const metadata = [];
  page.on('request', r => { if (/per-unit-resolution|nominal-frequency/.test(r.url())) metadata.push(new URL(r.url()).pathname); });
  await alpha(page).click();
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available');
  const toggle = page.locator('#wwCcInformationToggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#wwCcInformationCard')).toBeHidden();
  expect(metadata).toEqual([]);
  const closed = { cards: await visibleCards(page), plot: await plotHeight(page) };
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#wwCcInformationCard')).toBeVisible();
  await expect(page.locator('[data-info-field="name"]')).toContainText('Alpha Voltage');
  await expect.poll(() => metadata.length).toBeGreaterThan(0);
  const open = { cards: await visibleCards(page), plot: await plotHeight(page) };
  expect(open.cards).toEqual(closed.cards);                       // the outer geometry is untouched
  expect(open.plot).toBeLessThan(closed.plot);                    // the plot gave up the height
  expect(open.plot).toBeGreaterThan(100);
  await toggle.click();
  await expect(page.locator('#wwCcInformationCard')).toBeHidden();
  await expect.poll(() => plotHeight(page)).toBeCloseTo(closed.plot, 0);
  expect(await visibleCards(page)).toEqual(closed.cards);
});

test('the Channel Information action shows a compact indicator for a stale result, incompatible timing or doubtful calibration', async ({ page }) => {
  await populate(page);
  await alpha(page).click();
  const toggle = page.locator('#wwCcInformationToggle');
  await expect(toggle).toHaveAttribute('data-attention', 'false');
  const id = await alpha(page).getAttribute('data-calculated-id');
  await page.evaluate(id => wwCalculatedChannelsUpsert([{ ...ww.calculatedChannels.get(id), timing_status: 'incompatible' }]), id);
  await expect(toggle).toHaveAttribute('data-attention', 'true');
  await expect(toggle).toHaveAttribute('title', /Timing incompatible/);
  await expect(toggle).toHaveAttribute('aria-label', /needs attention: Timing incompatible/);
  await page.evaluate(id => wwCalculatedChannelsUpsert([{ ...ww.calculatedChannels.get(id), timing_status: 'valid' }]), id);
  await expect(toggle).toHaveAttribute('data-attention', 'false');
  // The other two conditions the card used to show permanently: a stale saved result (the exact shape wwCcIsFrequencyStale reads) and
  // input calibration that is not fully verified. Each raises the dot with its own plain-text reason; clearing it removes the dot.
  const set = (patch) => page.evaluate(({ id, patch }) => wwCalculatedChannelsUpsert([{ ...ww.calculatedChannels.get(id), ...patch }]), { id, patch });
  await set({ frequency_staleness: { state: 'stale', causes: [{ kind: 'recording_frequency_changed' }] } });
  await expect(toggle).toHaveAttribute('data-attention', 'true');
  await expect(toggle).toHaveAttribute('title', /Stale saved result/);
  await expect(toggle).toHaveAttribute('aria-label', /needs attention: Stale saved result/);
  await set({ frequency_staleness: { state: 'current', causes: [] } });
  await expect(toggle).toHaveAttribute('data-attention', 'false');
  await set({ calibration_provenance_status: 'not_fully_verified' });
  await expect(toggle).toHaveAttribute('data-attention', 'true');
  await expect(toggle).toHaveAttribute('title', /Input calibration not fully verified/);
  await expect(toggle).toHaveAttribute('aria-label', /needs attention: Input calibration not fully verified/);
  await set({ calibration_provenance_status: 'all_verified' });
  await expect(toggle).toHaveAttribute('data-attention', 'false');
  await expect(toggle).toHaveAttribute('title', '');
  // Several at once are all named.
  await set({ timing_status: 'unavailable', calibration_provenance_status: 'blocked_invalid' });
  await expect(toggle).toHaveAttribute('title', /Timing unavailable; Invalid input calibration/);
});

test('the saved waveform is read once on entering Saved Channels and never while New Calculation is shown; category, search and theme changes cost no request', async ({ page }) => {
  await populate(page);
  const reads = [], other = [];
  page.on('request', r => {
    const url = new URL(r.url());
    if (!url.pathname.includes('/api/')) return;
    (/\/waveform/.test(url.pathname) ? reads : other).push(r.method() + ' ' + url.pathname);
  });
  await alpha(page).click();
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available');
  expect(reads).toHaveLength(1);
  reads.length = 0; other.length = 0;
  await showNew(page);
  for (const category of ['all', 'signal', 'voltage', 'three_phase_power']) await page.locator(`[data-cc-category="${category}"]`).click();
  await page.locator('#wwCcOperationsSearch').fill('power');
  await page.locator('#wwCcOperationsSearch').fill('');
  await page.evaluate(() => PowerwaveTheme.setTheme('dark'));
  await page.evaluate(() => PowerwaveTheme.setTheme('light'));
  await page.waitForTimeout(400);
  expect(reads).toEqual([]);
  expect(other).toEqual([]);
  expect(await page.locator('#wwCcWaveformChart').evaluate(e => !!e.data)).toBe(false);   // the chart is released while the view is hidden
  await showSaved(page);
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available');
  expect(reads).toHaveLength(1);
});

test('stale waveform responses are rejected after a selection or view change', async ({ page }) => {
  await populate(page);
  await page.route('**/calculated-channels/*/waveform*', async route => { await new Promise(resolve => setTimeout(resolve, 700)); await route.continue(); });
  const other = page.locator('#wwCcNavigatorList [data-calculated-id]', { hasText: 'Beta Voltage' }).first();
  const alphaId = await alpha(page).getAttribute('data-calculated-id'), betaId = await other.getAttribute('data-calculated-id');
  await alpha(page).click();
  await other.click();                                       // the first answer arrives after the second selection
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available', { timeout: 15000 });
  await expect(page.locator('#wwCcWaveformChart')).toHaveAttribute('data-calculated-id', betaId);
  await alpha(page).click();
  await showNew(page);                                       // hidden before the answer arrives
  await page.waitForTimeout(1200);
  expect(await page.locator('#wwCcWaveformChart').evaluate(e => !!e.data)).toBe(false);
  await showSaved(page);
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available', { timeout: 15000 });
  await expect(page.locator('#wwCcWaveformChart')).toHaveAttribute('data-calculated-id', alphaId);
});

for (const theme of ['light', 'dark']) test(`evidence: both views in ${theme}`, async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
  await populate(page);
  await alpha(page).click();
  await expect(page.locator('#wwCcWaveformBody')).toHaveAttribute('data-state', 'available');
  await page.screenshot({ path: evidencePath(`saved-${theme}.png`) });
  await page.locator('#wwCcInformationToggle').click();
  await expect(page.locator('#wwCcInformationCard')).toBeVisible();
  await page.screenshot({ path: evidencePath(`saved-information-${theme}.png`) });
  await showNew(page);
  await page.locator('[data-cc-category="all"]').click();
  await page.screenshot({ path: evidencePath(`new-${theme}.png`) });
});

test('each view keeps its list scroll position while the other view is shown', async ({ page }) => {
  await populate(page);
  await page.setViewportSize({ width: 1280, height: 520 });          // a short window so both lists scroll
  const navigator = page.locator('#wwCcNavigatorList'), operations = page.locator('#wwCcOperationsList');
  await navigator.evaluate(e => { e.scrollTop = 80; });
  const saved = await navigator.evaluate(e => e.scrollTop);
  expect(saved).toBeGreaterThan(0);
  await showNew(page); await page.locator('[data-cc-category="all"]').click();
  await operations.evaluate(e => { e.scrollTop = 60; });
  const grid = await operations.evaluate(e => e.scrollTop);
  expect(grid).toBeGreaterThan(0);
  await showSaved(page);
  expect(await navigator.evaluate(e => e.scrollTop)).toBe(saved);
  await showNew(page);
  expect(await operations.evaluate(e => e.scrollTop)).toBe(grid);
});
