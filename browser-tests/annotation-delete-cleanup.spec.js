// Waveform Analysis: deleting an annotation must remove EVERYTHING that annotation drew, at once - the box, the connector line, the anchor marker
// and the (invisible, pointer-events:all) anchor hit target - and leave every other annotation alone. Regression for the residual connector
// reported in owner UAT: wwDeleteAnnotation() removed the box and the state but not the group in #wwCalloutConnectorLayer, which only
// disappeared at the next unrelated wwRenderAnnotations() (e.g. removing the channel).
//
// Every check reads the DOM EXISTENCE of the pieces (never their visibility - an out-of-range group is already display:none) straight after the
// delete, with no resize / zoom / animation frame in between: any later wwRenderAnnotations() would sweep the orphan and hide the defect.
// Deletion goes through the real Annotations drawer button. Synthetic COMTRADE only.
const base = require('./support/test');
const { setupPaneScenario, readyPanes } = require('./support/waveform_pane_helpers');
const { expect } = base;
const test = base.test;
test.setTimeout(180000);

const ANCHORED = ['callout', 'peak_max', 'peak_min'];
const KINDS = [...ANCHORED, 'text_note'];

// Runs inside the page. Everything the annotation lifecycle owns, by DOM existence.
function snapshot() {
  const layer = document.getElementById('wwCalloutConnectorLayer');
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const groups = [...layer.children].map(group => {
    const line = group.querySelector('.ww-callout-connector');
    return {
      id: group.dataset.annotationId,
      display: group.style.display,
      line: line ? ['x1', 'y1', 'x2', 'y2'].map(name => Number(line.getAttribute(name))) : null,
      parts: { line: !!line, marker: !!group.querySelector('.ww-callout-anchor-marker'), hit: !!group.querySelector('.ww-callout-anchor-hit') },
    };
  }).sort(byId);
  const boxes = [...document.querySelectorAll('.ww-annotation[data-annotation-id]')].map(el => ({
    id: el.dataset.annotationId, display: el.style.display, left: parseFloat(el.style.left), top: parseFloat(el.style.top),
  })).sort(byId);
  const badge = document.getElementById('wwAnnotationCountBadge');
  return {
    state: [...ww.annotations.keys()].sort(),
    selected: ww.annotationSelectedId,
    boxes,
    groups,
    hits: [...layer.querySelectorAll('[data-callout-anchor-hit]')].map(el => el.getAttribute('data-callout-anchor-hit')).sort(),
    markers: layer.querySelectorAll('.ww-callout-anchor-marker').length,
    lines: layer.querySelectorAll('.ww-callout-connector').length,
    rows: [...document.querySelectorAll('#wwAnnotationListBody .ww-annotation-list-item')].map(el => el.dataset.annotationId).sort(),
    badge: badge && !badge.hidden ? badge.textContent : '',
  };
}
const snap = page => page.evaluate(snapshot);
// The "before" of a comparison with the survivors. A freshly created Peak's connector is first laid out before its two label lines are filled
// in, so it sits a few pixels off until the NEXT render of any kind (unrelated to deleting: a plain wwRenderAnnotations() corrects it too).
// Rendering once here, BEFORE the delete under test, keeps that out of the survivors-unmoved comparison; the delete assertions are unaffected.
const settledSnap = async page => { await page.evaluate(() => wwRenderAnnotations()); return snap(page); };

async function create(page, kind, panelIndex = 0, at = 0.0125) {
  return page.evaluate(async ({ kind, index, at }) => {
    const panel = ww.panels[index];
    const channel = panel.channels[0];
    const before = new Set(ww.annotations.keys());
    if (kind === 'callout') {
      await wwCreateCalloutFromClick(panel, channel, at);
      const made = [...ww.annotations.keys()].find(id => !before.has(id));
      wwEndAnnotationEdit(made, true);                       // leave edit mode, as a user does before moving on
    } else if (kind === 'peak_max') await wwCreatePeakFromClick(panel, channel, 'max');
    else if (kind === 'peak_min') await wwCreatePeakFromClick(panel, channel, 'min');
    else wwCreateAnnotation('text_note', 'main', { x: 40, y: 40 }, { text: 'Plain note' });
    const id = [...ww.annotations.keys()].find(key => !before.has(key));
    if (!id) throw new Error('annotation was not created: ' + kind);
    return id;
  }, { kind, index: panelIndex, at });
}

async function createAll(page, panelIndex = 0) {
  const ids = {};
  for (const kind of KINDS) ids[kind] = await create(page, kind, panelIndex);
  return ids;
}

const select = (page, id) => page.evaluate(selectId => wwSelectAnnotation(selectId), id);
const rowButton = (page, id) => page.locator(`#wwAnnotationListBody .ww-annotation-list-item[data-annotation-id="${id}"] .ww-annotation-delete-btn`);

// The real UI route: open the Annotations drawer and press the row's delete button.
async function deleteViaDrawer(page, id) {
  await page.evaluate(() => wwSetAnnotationDrawerOpen(true));
  await rowButton(page, id).click();
}

// Client position of the anchor marker, and what a pointer there would hit.
const anchorPoint = (page, id) => page.evaluate(annotationId => {
  const group = document.querySelector('#wwCalloutConnectorLayer [data-annotation-id="' + CSS.escape(annotationId) + '"]');
  if (!group) return null;
  const r = group.querySelector('.ww-callout-anchor-marker').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, id);
const hitAt = (page, point) => page.evaluate(({ x, y }) => {
  const el = document.elementFromPoint(x, y);
  const hit = el && el.closest('[data-callout-anchor-hit]');
  return hit ? hit.getAttribute('data-callout-anchor-hit') : (el && el.closest('#wwCalloutConnectorLayer') ? 'layer' : null);
}, point);

const sorted = list => [...list].sort();

// After deleting `deleted` from `all` (a kind -> id map): nothing of it is left anywhere, and `remaining` are all intact.
function expectOnlyRemaining(after, all, deletedKind) {
  const deletedId = all[deletedKind];
  const remaining = KINDS.filter(kind => kind !== deletedKind).map(kind => all[kind]);
  const remainingAnchored = ANCHORED.filter(kind => kind !== deletedKind).map(kind => all[kind]);
  expect(after.state, 'annotation state').toEqual(sorted(remaining));
  expect(after.boxes.map(box => box.id), 'annotation boxes in the DOM').toEqual(sorted(remaining));
  expect(after.groups.map(group => group.id), 'connector groups in the DOM').toEqual(sorted(remainingAnchored));
  expect(after.hits, 'invisible anchor hit targets').toEqual(sorted(remainingAnchored));
  expect(after.markers, 'anchor markers').toBe(remainingAnchored.length);
  expect(after.lines, 'connector lines').toBe(remainingAnchored.length);
  expect(after.rows, 'drawer rows').toEqual(sorted(remaining));
  expect(after.badge, 'count badge').toBe(String(remaining.length));
  for (const group of after.groups) expect(group.parts, 'group ' + group.id + ' is whole').toEqual({ line: true, marker: true, hit: true });
  if (after.selected !== null) expect(after.selected).not.toBe(deletedId);
}

// The surviving annotations draw exactly what they drew before the delete.
function expectOthersUnmoved(before, after, deletedId) {
  for (const group of before.groups.filter(group => group.id !== deletedId)) {
    const now = after.groups.find(candidate => candidate.id === group.id);
    expect(now, 'group ' + group.id + ' survives').toBeTruthy();
    expect(now.display).toBe(group.display);
    now.line.forEach((value, i) => expect(Math.abs(value - group.line[i]), 'line coordinate ' + i + ' of ' + group.id).toBeLessThan(0.75));
  }
  for (const box of before.boxes.filter(box => box.id !== deletedId)) {
    const now = after.boxes.find(candidate => candidate.id === box.id);
    expect(now, 'box ' + box.id + ' survives').toBeTruthy();
    expect(now.display).toBe(box.display);
    expect(Math.abs(now.left - box.left)).toBeLessThan(0.75);
    expect(Math.abs(now.top - box.top)).toBeLessThan(0.75);
  }
}

async function scenario(page, options = { sources: 1, voltages: 3, currents: true }) {
  const result = await setupPaneScenario(page, options);
  // Evidence runs only: EXPECT_BUILD=baseline (origin/main) or =adaptive (floating-card + adaptive-height build) proves which frontend was served.
  if (process.env.EXPECT_BUILD) {
    const adaptive = await page.evaluate(() => typeof wwAdaptiveSinglePaneHeight === 'function');
    expect(adaptive, 'served build is ' + process.env.EXPECT_BUILD).toBe(process.env.EXPECT_BUILD === 'adaptive');
  }
  await page.setViewportSize({ width: 1500, height: 900 });
  await readyPanes(page);
  return result;
}

for (const kind of KINDS) {
  for (const selected of [true, false]) {
    test(`${kind}: deleting a ${selected ? 'selected' : 'unselected'} annotation from the drawer removes all of it at once`, async ({ page }) => {
      await scenario(page);
      const ids = await createAll(page);
      const other = KINDS.find(candidate => candidate !== kind);
      await select(page, selected ? ids[kind] : ids[other]);
      const before = await settledSnap(page);
      expect(before.groups.map(group => group.id), 'precondition: one connector group per anchored annotation').toEqual(sorted(ANCHORED.map(k => ids[k])));
      expect(before.selected).toBe(selected ? ids[kind] : ids[other]);
      // Only a Callout's hit circle takes pointer events (a Peak's is pointer-events:none by design); the Peak's circle is still checked by existence below.
      const anchor = kind === 'callout' ? await anchorPoint(page, ids[kind]) : null;
      if (anchor) expect(await hitAt(page, anchor), 'precondition: the anchor hit target is what a pointer reaches').toBe(ids[kind]);

      await deleteViaDrawer(page, ids[kind]);
      const after = await snap(page);                              // no waiting, no resize, no frame in between
      expectOnlyRemaining(after, ids, kind);
      expectOthersUnmoved(before, after, ids[kind]);
      if (anchor) expect(await hitAt(page, anchor), 'the waveform is clickable again where the anchor was').not.toBe(ids[kind]);
    });
  }
}

test('the whole cleanup happens inside the click itself (no later frame or render is needed)', async ({ page }) => {
  await scenario(page);
  const ids = await createAll(page);
  await page.evaluate(() => wwSetAnnotationDrawerOpen(true));
  for (const kind of ['callout', 'peak_max', 'peak_min']) {
    const state = await page.evaluate(({ id, source }) => {
      document.querySelector('#wwAnnotationListBody .ww-annotation-list-item[data-annotation-id="' + id + '"] .ww-annotation-delete-btn').click();
      return new Function('return (' + source + ')')()();      // same task as the click
    }, { id: ids[kind], source: snapshot.toString() });
    expect(state.groups.map(group => group.id)).not.toContain(ids[kind]);
    expect(state.hits).not.toContain(ids[kind]);
    expect(state.boxes.map(box => box.id)).not.toContain(ids[kind]);
    expect(state.state).not.toContain(ids[kind]);
  }
  const final = await snap(page);
  expect(final.state).toEqual([ids.text_note]);
  expect(final.groups).toEqual([]);
  expect(final.markers + final.lines + final.hits.length).toBe(0);
});

test('every annotation can be deleted one after another, from the middle of the stack, with the others untouched at each step', async ({ page }) => {
  await scenario(page);
  const ids = await createAll(page);
  let remaining = [...KINDS];
  for (const kind of ['peak_max', 'text_note', 'callout', 'peak_min']) {
    const before = await settledSnap(page);
    await deleteViaDrawer(page, ids[kind]);
    remaining = remaining.filter(candidate => candidate !== kind);
    const after = await snap(page);
    expect(after.state).toEqual(sorted(remaining.map(k => ids[k])));
    expect(after.boxes.map(box => box.id)).toEqual(sorted(remaining.map(k => ids[k])));
    const anchored = remaining.filter(k => ANCHORED.includes(k)).map(k => ids[k]);
    expect(after.groups.map(group => group.id)).toEqual(sorted(anchored));
    expect(after.hits).toEqual(sorted(anchored));
    expectOthersUnmoved(before, after, ids[kind]);
  }
  const final = await snap(page);
  expect([final.state.length, final.boxes.length, final.groups.length, final.hits.length, final.markers, final.lines, final.rows.length, final.badge]).toEqual([0, 0, 0, 0, 0, 0, 0, '']);
});

// (Pre-existing, separate from this correction and deliberately not asserted here: a real mouse press on the drawer's delete button while a
// callout is being edited first blurs the textarea, the list re-renders under the pointer and the first click is lost; and Enter/Space on the
// delete button is swallowed by the row's own keydown handler, which only selects. See the correction report.)
test('deleting while the callout text is being edited leaves nothing behind, and a late blur cannot bring it back', async ({ page }) => {
  await scenario(page);
  const ids = await createAll(page);
  await page.evaluate(id => wwBeginAnnotationEdit(id), ids.callout);
  await expect(page.locator(`.ww-annotation[data-annotation-id="${ids.callout}"] .ww-annotation-textarea`)).toBeFocused();
  await page.keyboard.type('half-typed text');
  await page.evaluate(() => wwSetAnnotationDrawerOpen(true));
  await page.evaluate(id => {                                        // a click event without the mousedown that would blur the textarea first
    document.querySelector('#wwAnnotationListBody .ww-annotation-list-item[data-annotation-id="' + id + '"] .ww-annotation-delete-btn').click();
  }, ids.callout);
  expectOnlyRemaining(await snap(page), ids, 'callout');
  await page.waitForTimeout(800);
  expectOnlyRemaining(await snap(page), ids, 'callout');
  expect(await page.locator('.ww-annotation-textarea').count()).toBe(0);
});

test('a callout whose anchor is outside the visible plot range is cleaned up too (its connector is already display:none)', async ({ page }) => {
  await scenario(page);
  const callout = await create(page, 'callout', 0, 0.0125);
  const note = await create(page, 'text_note', 0);
  const kept = await create(page, 'callout', 0, 0.1);              // mid-record: stays in range while zoomed in
  for (let i = 0; i < 6; i++) {
    if (await page.evaluate(() => ww.viewport.start > 0.03)) break;
    await page.locator('#wwZoomXInBtn').click();
    await page.waitForTimeout(500);
  }
  await readyPanes(page);
  const before = await snap(page);
  expect(await page.evaluate(() => ww.viewport.start), 'zoomed past the first anchor').toBeGreaterThan(0.0125);
  const hiddenGroup = before.groups.find(group => group.id === callout);
  expect(hiddenGroup, 'the out-of-range callout still has its (hidden) connector group').toBeTruthy();
  expect(hiddenGroup.display).toBe('none');
  expect(before.groups.find(group => group.id === kept).display).toBe('');
  await deleteViaDrawer(page, callout);
  const after = await snap(page);
  expect(after.state).toEqual(sorted([note, kept]));
  expect(after.groups.map(group => group.id), 'no hidden orphan group either').toEqual([kept]);
  expect(after.hits).toEqual([kept]);
  expect(after.boxes.map(box => box.id)).toEqual(sorted([note, kept]));
  // zooming back out must not show anything of the deleted callout
  for (let i = 0; i < 8 && await page.locator('#wwZoomXOutBtn').isEnabled(); i++) { await page.locator('#wwZoomXOutBtn').click(); await page.waitForTimeout(300); }
  expect(await page.evaluate(() => ww.viewport.start), 'back at the full record').toBeLessThan(0.0125);
  await readyPanes(page);
  const out = await snap(page);
  expect(out.groups.map(group => group.id)).toEqual([kept]);
  expect(out.boxes.map(box => box.id)).toEqual(sorted([note, kept]));
});

test('deleting after zooming, panning and resizing the window', async ({ page }) => {
  await scenario(page);
  const first = await create(page, 'callout', 0, 0.1);
  const second = await create(page, 'peak_max', 0);
  const note = await create(page, 'text_note', 0);
  await page.locator('#wwZoomXInBtn').click();
  await page.waitForTimeout(500);
  await page.evaluate(() => {                                       // the same relayout a drag-pan produces
    const chart = ww.panels[0].chartEl;
    const [a, b] = chart._fullLayout.xaxis.range;
    return Plotly.relayout(chart, { 'xaxis.range': [a + 0.01, b + 0.01] });
  });
  await page.waitForTimeout(600);
  await page.setViewportSize({ width: 1180, height: 760 });
  await readyPanes(page);
  await page.waitForTimeout(600);
  const before = await snap(page);
  const present = before.groups.map(group => group.id);
  expect(present).toContain(first);
  await deleteViaDrawer(page, first);
  let after = await snap(page);
  expect(after.groups.map(group => group.id)).not.toContain(first);
  expect(after.hits).not.toContain(first);
  expect(after.boxes.map(box => box.id)).not.toContain(first);
  await page.waitForTimeout(1200);                                  // nothing in flight may bring it back
  after = await snap(page);
  expect(after.state).toEqual(sorted([second, note]));
  expect(after.groups.map(group => group.id).filter(id => id === first)).toEqual([]);
  expect(after.hits.filter(id => id === first)).toEqual([]);
});

test('a peak deleted while a zoom is still being applied cannot be recreated by it', async ({ page }) => {
  await scenario(page);
  const ids = await createAll(page);
  await page.locator('#wwZoomXInBtn').click();                       // do not wait: the redraw / re-render is still pending
  await deleteViaDrawer(page, ids.peak_max);
  await page.waitForTimeout(2000);
  const after = await snap(page);
  expect(after.state).not.toContain(ids.peak_max);
  expect(after.boxes.map(box => box.id)).not.toContain(ids.peak_max);
  expect(after.groups.map(group => group.id)).not.toContain(ids.peak_max);
  expect(after.hits).not.toContain(ids.peak_max);
});

test('single-pane adaptive height: a delete racing the pending resize re-render leaves nothing and resurrects nothing', async ({ page }) => {
  await scenario(page, { sources: 1, voltages: 3, currents: true });
  const hide = page.locator('#channelsPanel button[aria-label="Hide all Current channels"]');
  const show = page.locator('#channelsPanel button[aria-label="Show all Current channels"]');
  await hide.click();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => ww.panels.length), 'a lone pane').toBe(1);
  const ids = await createAll(page);
  const heightBefore = await page.evaluate(() => ww.panels[0].chartEl.getBoundingClientRect().height);
  if (process.env.EXPECT_BUILD !== 'baseline') expect(heightBefore, 'the lone pane is adaptive (taller than the default)').toBeGreaterThan(260);

  // 1) delete while the adaptive transition's own plotly_afterplot -> wwRenderAnnotations is still pending
  await show.click();                                                // two panes again: the lone pane's height transition starts
  await deleteViaDrawer(page, ids.callout);
  const right = await snap(page);
  expect(right.groups.map(group => group.id)).not.toContain(ids.callout);
  expect(right.hits).not.toContain(ids.callout);
  await page.waitForTimeout(2000);
  let after = await snap(page);
  expect(after.state).not.toContain(ids.callout);
  expect(after.groups.map(group => group.id)).toEqual(sorted([ids.peak_max, ids.peak_min]));
  expect(after.hits).toEqual(sorted([ids.peak_max, ids.peak_min]));

  // 2) back to a lone pane, delete after the redraw has settled
  await page.locator('#channelsPanel button[aria-label="Hide all Current channels"]').click();
  await page.waitForTimeout(1500);
  await deleteViaDrawer(page, ids.peak_min);
  after = await snap(page);
  expect(after.groups.map(group => group.id)).toEqual([ids.peak_max]);
  expect(after.hits).toEqual([ids.peak_max]);
  await page.waitForTimeout(1500);
  after = await snap(page);
  expect(after.state).toEqual(sorted([ids.peak_max, ids.text_note]));
  expect(after.boxes.map(box => box.id)).toEqual(sorted([ids.peak_max, ids.text_note]));
});

test('two Time Groups: deleting an annotation in one leaves the other group\'s annotations untouched', async ({ page }) => {
  await scenario(page, { sources: 2, voltages: 3, currents: true, separateTimeGroups: true });
  const panelIndexes = await page.evaluate(() => {
    const seen = new Map();
    ww.panels.forEach((panel, index) => { const source = panel.channels[0].sourceId; if (!seen.has(source)) seen.set(source, index); });
    return [...seen.values()];
  });
  expect(panelIndexes.length, 'two sources, each with its own pane').toBe(2);
  const a = { callout: await create(page, 'callout', panelIndexes[0]), peak: await create(page, 'peak_max', panelIndexes[0]) };
  const b = { callout: await create(page, 'callout', panelIndexes[1]), peak: await create(page, 'peak_min', panelIndexes[1]) };
  expect((await settledSnap(page)).groups.length).toBe(4);
  for (const [victim, survivors] of [[a.callout, [a.peak, b.callout, b.peak]], [b.peak, [a.peak, b.callout]], [a.peak, [b.callout]]]) {
    const before = await snap(page);                                // the state just before THIS delete
    await deleteViaDrawer(page, victim);
    const after = await snap(page);
    expect(after.state).toEqual(sorted(survivors));
    expect(after.groups.map(group => group.id)).toEqual(sorted(survivors));
    expect(after.hits).toEqual(sorted(survivors));
    expect(after.boxes.map(box => box.id)).toEqual(sorted(survivors));
    expectOthersUnmoved(before, after, victim);
  }
});

for (const theme of ['light', 'dark']) {
  test(`${theme} theme: delete leaves no residual connector`, async ({ page }) => {
    await scenario(page);
    await page.evaluate(name => PowerwaveTheme.setTheme(name), theme);   // never flip data-theme by hand: the Plotly charts follow the event
    await page.waitForTimeout(500);
    await readyPanes(page);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    const ids = await createAll(page);
    await deleteViaDrawer(page, ids.callout);
    expectOnlyRemaining(await snap(page), ids, 'callout');
    await deleteViaDrawer(page, ids.peak_max);
    const after = await snap(page);
    expect(after.groups.map(group => group.id)).toEqual([ids.peak_min]);
    expect(after.hits).toEqual([ids.peak_min]);
  });
}

test('Split View: delete leaves no residual connector', async ({ page }) => {
  await scenario(page);
  await page.locator('#wwSplitViewBtn').click();
  await expect(page.locator('#wwSplitViewBtn')).toHaveAttribute('aria-pressed', 'true');
  await readyPanes(page);
  await page.waitForTimeout(800);
  const ids = await createAll(page);
  await deleteViaDrawer(page, ids.peak_min);
  expectOnlyRemaining(await snap(page), ids, 'peak_min');
  await deleteViaDrawer(page, ids.callout);
  const after = await snap(page);
  expect(after.groups.map(group => group.id)).toEqual([ids.peak_max]);
  expect(after.hits).toEqual([ids.peak_max]);
});

test('the programmatic wwDeleteAnnotation (used by other specs and tools) cleans up as well', async ({ page }) => {
  await scenario(page);
  const ids = await createAll(page);
  await page.evaluate(id => wwDeleteAnnotation(id), ids.peak_max);
  expectOnlyRemaining(await snap(page), ids, 'peak_max');
  expect(await page.evaluate(id => { wwDeleteAnnotation(id); return ww.annotations.size; }, ids.peak_max), 'deleting an unknown id is a no-op').toBe(3);
});

test('removing the source still cleans up every annotation anchored to it (the existing per-source sweep)', async ({ page }) => {
  const { sourceIds } = await scenario(page);
  const ids = await createAll(page);
  await page.evaluate(sourceId => wwRemoveChannelsForSource(sourceId), sourceIds[0]);
  await page.waitForTimeout(800);
  const after = await snap(page);
  expect(after.state, 'only the free text note survives the source').toEqual([ids.text_note]);
  expect(after.groups).toEqual([]);
  expect(after.hits).toEqual([]);
  expect(after.markers + after.lines).toBe(0);
  expect(after.boxes.map(box => box.id)).toEqual([ids.text_note]);
});
