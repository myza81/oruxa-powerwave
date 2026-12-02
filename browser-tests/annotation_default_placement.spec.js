// RMS Waveform Toggle (R5): the default place of a NEW Callout / Peak box must not cover the pane header (pane identity, ENG/PU, Waveform/RMS,
// Y buttons) - checked in narrow panes with the Annotations drawer open - while keeping the established default whenever it fits, and while
// leaving the anchor, the measured value, the leader line and every manually positioned annotation alone. Synthetic COMTRADE only.
const base = require('./support/test');
const { setupPaneScenario, readyPanes } = require('./support/waveform_pane_helpers');
const { expect } = base;
const test = base.test;
test.setTimeout(120000);

const DEFAULT_OFFSET = { x: 80, y: -60 };

async function prepare(page, { width, drawer }) {
  await page.setViewportSize({ width, height: 900 });
  await setupPaneScenario(page, { sources: 1, voltages: 3, currents: true });
  if (drawer) {
    await page.evaluate(() => wwSetAnnotationDrawerOpen(true));
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
    await readyPanes(page);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 400)));
  }
}

// Everything the engineer needs from the header of the pane that carries the annotation, as viewport rectangles.
const controlRects = (page, panelIndex) => page.evaluate(index => {
  const header = ww.panels[index].headerEl;
  const rect = node => { const r = node.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const controls = [...header.querySelectorAll('.ww-pane-identity, .ww-pane-header-tools button')]
    .filter(node => !node.closest('[hidden]') && node.getBoundingClientRect().width > 0);
  return controls.map(node => ({ label: (node.getAttribute('aria-label') || node.title || node.textContent || '').trim(), rect: rect(node) }));
}, panelIndex);

const boxRectOf = (page, id) => page.evaluate(annotationId => {
  const r = document.querySelector('.ww-annotation[data-annotation-id="' + CSS.escape(annotationId) + '"]').getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, id);

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// Page-pixel position of the anchor marker and the end of the leader line, from the rendered SVG.
const anchorAndLeader = (page, id) => page.evaluate(annotationId => {
  const group = document.querySelector('#wwCalloutConnectorLayer [data-annotation-id="' + CSS.escape(annotationId) + '"]');
  const marker = group.querySelector('.ww-callout-anchor-marker').getBoundingClientRect();
  const line = group.querySelector('.ww-callout-connector');
  const layer = document.getElementById('wwCalloutConnectorLayer').getBoundingClientRect();
  return {
    anchor: { x: marker.left + marker.width / 2, y: marker.top + marker.height / 2 },
    lineEnd: { x: layer.left + Number(line.getAttribute('x2')) - (document.getElementById('activeViewArea').scrollLeft || 0), y: layer.top + Number(line.getAttribute('y2')) - (document.getElementById('activeViewArea').scrollTop || 0) },
  };
}, id);

async function create(page, kind, panelIndex) {
  return page.evaluate(async ({ kind, index }) => {
    const panel = ww.panels[index];
    const channel = panel.channels[0];
    const before = new Set(ww.annotations.keys());
    if (kind === 'callout') {
      await wwCreateCalloutFromClick(panel, channel, 0.005);         // a quarter cycle in: the first positive crest, near the top of the plot
      const created = [...ww.annotations.keys()].find(id => !before.has(id));
      wwEndAnnotationEdit(created, true);
    } else if (kind === 'callout-mid') {
      await wwCreateCalloutFromClick(panel, channel, 0.01);          // a zero crossing: the middle of the plot
      const created = [...ww.annotations.keys()].find(id => !before.has(id));
      wwEndAnnotationEdit(created, true);
    } else {
      await wwCreatePeakFromClick(panel, channel, 'max');
    }
    const id = [...ww.annotations.keys()].find(key => !before.has(key));
    const a = ww.annotations.get(id);
    return { id, offset: { ...a.data.boxOffset }, sampleIndex: a.data.sampleIndex, value: a.data.anchorValue !== undefined ? a.data.anchorValue : a.data.peakValue };
  }, { kind, index: panelIndex });
}

for (const scenario of [
  { name: 'wide window', width: 1500, drawer: false },
  { name: 'narrow window, Annotations drawer open', width: 760, drawer: true },
  { name: 'very narrow window, Annotations drawer open', width: 560, drawer: true },
]) {
  for (const kind of ['callout', 'peak']) {
    test(`${kind} near the top of a pane never covers the header controls (${scenario.name})`, async ({ page }) => {
      await prepare(page, scenario);
      const index = 0;
      const made = await create(page, kind, index);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const box = await boxRectOf(page, made.id);
      const controls = await controlRects(page, index);
      expect(controls.length).toBeGreaterThanOrEqual(4);            // identity, ENG, PU, Waveform, RMS, Y x3 as available
      const covered = controls.filter(control => overlaps(box, control.rect)).map(control => control.label);
      expect(covered).toEqual([]);
      // Every control still receives a click at its centre: nothing from the annotation layer sits over it. (At the narrowest width the Annotations
      // drawer itself overlays the right-hand Y buttons, with or without any annotation: that is the drawer, not an annotation box, and is not
      // what this correction is about - it is reported separately.)
      const blocked = await page.evaluate(index => {
        const header = ww.panels[index].headerEl;
        return [...header.querySelectorAll('.ww-pane-identity, .ww-pane-header-tools button')]
          .filter(node => !node.closest('[hidden]') && node.getBoundingClientRect().width > 0)
          .filter(node => {
            const r = node.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !(top === node || node.contains(top)) && !!top && !!top.closest('.ww-annotation, #wwCalloutConnectorLayer, #wwAnnotationOverlayMain');
          }).map(node => node.getAttribute('aria-label') || node.title);
      }, index);
      expect(blocked).toEqual([]);
      // The anchor, the measured value and the leader line keep their meaning: the leader still ends exactly at the anchor.
      const state = await page.evaluate(id => { const a = ww.annotations.get(id); return { sampleIndex: a.data.sampleIndex, offset: a.data.boxOffset }; }, made.id);
      expect(state.sampleIndex).toBe(made.sampleIndex);
      expect(state.offset.x).toBe(DEFAULT_OFFSET.x);                // moved straight down only
      const geometry = await anchorAndLeader(page, made.id);
      expect(Math.abs(geometry.anchor.x - geometry.lineEnd.x)).toBeLessThan(1.5);
      expect(Math.abs(geometry.anchor.y - geometry.lineEnd.y)).toBeLessThan(1.5);
      await page.screenshot({ path: test.info().outputPath(`placement-${kind}-${scenario.width}.png`) });
    });
  }
}

test('a box whose default position fits is left exactly at the established default', async ({ page }) => {
  await prepare(page, { width: 1500, drawer: false });
  const made = await create(page, 'callout-mid', 0);
  expect(made.offset).toEqual(DEFAULT_OFFSET);
  const box = await boxRectOf(page, made.id);
  const controls = await controlRects(page, 0);
  expect(controls.filter(control => overlaps(box, control.rect))).toEqual([]);
});

test('the correction is a placement decision only: a box the engineer positioned is never moved, before or after re-layout', async ({ page }) => {
  await prepare(page, { width: 760, drawer: true });
  const made = await create(page, 'callout', 0);
  // The engineer drags the box somewhere of their own choosing (including a spot over the header: it is their decision).
  await page.evaluate(id => wwUpdateAnnotation(id, { data: { boxOffset: { x: 30, y: -400 } } }), made.id);
  await page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
  await readyPanes(page);
  await page.evaluate(() => wwRenderAnnotations());
  // A second annotation is created afterwards: the first one is not revisited.
  await create(page, 'peak', 0);
  const offset = await page.evaluate(id => ww.annotations.get(id).data.boxOffset, made.id);
  expect(offset).toEqual({ x: 30, y: -400 });
});
