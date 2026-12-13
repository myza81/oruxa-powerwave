// Waveform Analysis floating cards (cosmetic): Card A #workspaceSidebar, Card B #wwToolbar, Card C #mainWorkspaceBody,
// 10px padding / 10px gaps / 12px radius, with the existing splitter (#workspaceSplitHandle) as the gap between A and
// the right-hand cards. Guards the layout AND that the splitter, plots, cursors, zoom, sticky rows and floating UI keep
// working. Desktop layout only: the drawer layout (<= 900px) and the other pages must be unchanged.
const { test, expect } = require("./support/test");
const path = require("path");

test.setTimeout(180000);
const FIXTURES = path.join(__dirname, "..", "backend", "tests", "fixtures", "comtrade");
const STORE_KEY = "powerwave.shell.workspaceSidebarWidth";

async function uploadRecording(page, stem) {
  await page.locator("#wwRdUploadBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, stem + ".cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, stem + ".dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
}

// Opens the Waveform page with the first recording's channels displayed. `copies` extra recordings make the sidebar long.
async function openWaveform(page, { copies = 1 } = {}) {
  await page.goto("/index.html");
  await page.locator("#mainNavRecordingDetailsBtn").click();
  for (let i = 0; i < copies; i++) await uploadRecording(page, "disturbance_record_multibay");
  await page.locator("#wwRdExpandAll").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await page.locator("#wwRdViewWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  if (copies > 1) await page.locator("#channelsPanel button:has-text('Expand all')").click();
  // Re-query after every click: the first click re-renders the sidebar and detaches handles taken from .all().
  for (let i = 0; i < 8; i++) {
    const buttons = page.locator("#channelsPanel button:has-text('Show all')");
    const before = await buttons.count();
    if (before === 0) break;
    await buttons.first().click();
    // synchronise on the effect (one group fewer offers "Show all"), not on a fixed sleep: a click that lands during the sidebar re-render is detected and repeated
    await expect(buttons, "the click took effect").toHaveCount(before - 1).catch(() => {});
    if (copies > 1) break;   // the extra recordings only need to exist in the sidebar
  }
  await page.locator(".ww-tg-panels .js-plotly-plot").first().waitFor({ state: "attached", timeout: 30000 });
  // every plot and the ruler have their Plotly layout before anything is measured
  await page.waitForFunction(() => {
    const plots = document.querySelectorAll(".ww-tg-panels .js-plotly-plot"), ruler = document.querySelector(".ww-tg-ruler-chart");
    return plots.length > 0 && Array.from(plots).every((g) => g._fullLayout) && !!(ruler && ruler._fullLayout);
  }, null, { timeout: 30000 });
  await page.waitForTimeout(1500);   // the accepted settle for the layout transitions that follow (adaptive height, docks) is unchanged
}

const setTheme = (page, theme) => page.evaluate(t => document.documentElement.setAttribute("data-theme", t), theme);


async function geometry(page) {
  return page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
    const get = id => document.getElementById(id);
    const px = css => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = css; x.fillRect(0, 0, 1, 1); return Array.from(x.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const root = getComputedStyle(document.documentElement);
    const style = id => { const s = getComputedStyle(get(id)); return { radius: s.borderTopLeftRadius, border: s.borderTopWidth + " " + s.borderRightWidth + " " + s.borderBottomWidth + " " + s.borderLeftWidth, bg: px(s.backgroundColor), shadow: s.boxShadow !== "none", overflow: s.overflowX + "/" + s.overflowY, margin: s.margin }; };
    return {
      row: box(get("workspaceRow")), rowPad: getComputedStyle(get("workspaceRow")).padding,
      sidebar: box(get("workspaceSidebar")), handle: box(get("workspaceSplitHandle")), main: box(get("mainWorkspace")),
      toolbar: box(get("wwToolbar")), body: box(get("mainWorkspaceBody")),
      styleA: style("workspaceSidebar"), styleB: style("wwToolbar"), styleC: style("mainWorkspaceBody"),
      panelToken: px(root.getPropertyValue("--panel")), bgToken: px(root.getPropertyValue("--bg")),
      pageBg: px(getComputedStyle(document.body).backgroundColor),
      rowOverflowsX: get("workspaceRow").scrollWidth > get("workspaceRow").clientWidth,
      docOverflowsX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
}

// Plot, ruler and container widths: what a resize must keep consistent.
async function plotState(page) {
  return page.evaluate(() => {
    const gds = Array.from(document.querySelectorAll(".ww-tg-panels .js-plotly-plot"));
    const ruler = document.querySelector(".ww-tg-ruler-chart");
    const size = gd => { const s = gd._fullLayout._size; return { l: s.l, r: s.r, w: s.w }; };
    return {
      count: gds.length,
      containerW: gds.map(g => Math.round(g.getBoundingClientRect().width)),
      svgW: gds.map(g => +g.querySelector("svg.main-svg").getAttribute("width")),
      plotArea: gds.map(size),
      ruler: ruler && ruler._fullLayout ? size(ruler) : null,
      range: gds.map(g => g._fullLayout.xaxis.range.slice()),
    };
  });
}
const expectPlotsMatchContainers = (state, label) => {
  expect(state.count, label).toBeGreaterThan(0);
  state.containerW.forEach((w, i) => expect(Math.abs(state.svgW[i] - w), `${label}: plot ${i} svg vs container`).toBeLessThanOrEqual(1));
  state.plotArea.forEach((a, i) => { expect(a.l, `${label}: plot ${i} left margin`).toBe(state.plotArea[0].l); expect(a.r, `${label}: plot ${i} right margin`).toBe(state.plotArea[0].r); });
  if (state.ruler) { expect(state.ruler.l, `${label}: ruler left aligned with plots`).toBe(state.plotArea[0].l); expect(state.ruler.r, `${label}: ruler right aligned with plots`).toBe(state.plotArea[0].r); }
};

// Drag the splitter by dx pixels from wherever it currently is; returns once the mouse is released.
// The pointer never leaves the window: a drag target outside the viewport is clamped to its edge (still beyond every width limit these tests probe).
// Firefox (through Playwright) does not deliver events at coordinates outside the viewport, so a release there never reaches the splitter's pointerup
// and the width is never persisted -- a property of the synthetic input, not of the splitter, whose pointer capture ends a real drag at any position.
async function dragHandle(page, dx, { handle = "#workspaceSplitHandle", hold = false } = {}) {
  const hb = await page.locator(handle).boundingBox();
  const x = hb.x + hb.width / 2, y = hb.y + hb.height * 0.3;
  const inside = (value) => Math.min(page.viewportSize().width - 2, Math.max(2, value));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(inside(x + dx / 2), y, { steps: 4 });
  await page.mouse.move(inside(x + dx), y, { steps: 4 });
  if (!hold) { await page.mouse.up(); await page.waitForTimeout(700); }
}
const sidebarWidth = page => page.evaluate(() => Math.round(document.getElementById("workspaceSidebar").getBoundingClientRect().width));

// ---------------------------------------------------------------------------------------------------------------------
for (const theme of ["light", "dark"]) {
  test(`WF cards (${theme}): three cards, 10px padding and gaps, 12px radius, 1px border, shadow, tokens`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openWaveform(page);
    await setTheme(page, theme);
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const g = await geometry(page);
      const at = `at ${width}x${height}`;
      expect(g.rowPad, at).toBe("10px");
      // Outer padding on every side.
      expect(g.sidebar.x - g.row.x, `A left ${at}`).toBeCloseTo(10, 0);
      expect(g.sidebar.y - g.row.y, `A top ${at}`).toBeCloseTo(10, 0);
      expect(g.row.b - g.sidebar.b, `A bottom ${at}`).toBeCloseTo(10, 0);
      expect(g.row.r - g.body.r, `C right ${at}`).toBeCloseTo(10, 0);
      expect(g.row.b - g.body.b, `C bottom ${at}`).toBeCloseTo(10, 0);
      // The splitter is the 10px gap between A and the main column; B and C are 10px apart.
      expect(g.handle.w, `handle ${at}`).toBeCloseTo(10, 0);
      expect(g.handle.x, at).toBeCloseTo(g.sidebar.r, 0);
      expect(g.main.x, at).toBeCloseTo(g.handle.r, 0);
      expect(g.toolbar.y - g.row.y, `B top ${at}`).toBeCloseTo(10, 0);
      expect(g.body.y - g.toolbar.b, `B to C ${at}`).toBeCloseTo(10, 0);
      expect(g.toolbar.x, at).toBeCloseTo(g.main.x, 0);
      expect(g.toolbar.r, at).toBeCloseTo(g.body.r, 0);
      // Card chrome.
      for (const [name, s] of [["A", g.styleA], ["B", g.styleB], ["C", g.styleC]]) {
        expect(s.radius, `${name} radius ${at}`).toBe("12px");
        expect(s.border, `${name} border ${at}`).toBe("1px 1px 1px 1px");
        expect(s.bg, `${name} background is --panel ${at}`).toEqual(g.panelToken);
        expect(s.shadow, `${name} shadow ${at}`).toBe(true);
      }
      expect(g.pageBg, `page background is --bg ${at}`).toEqual(g.bgToken);
      expect(g.styleB.overflow, `toolbar overflow stays visible ${at}`).toBe("visible/visible");
      expect(g.styleB.margin, `toolbar margin ${at}`).toBe("0px");
      expect(g.rowOverflowsX, `row horizontal overflow ${at}`).toBe(false);
      expect(g.docOverflowsX, `page horizontal overflow ${at}`).toBe(false);
    }
  });
}

test("WF cards: shadow property is Waveform-scoped, light and dark values match Recording Details", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  const shadow = async theme => { await setTheme(page, theme); return page.evaluate(() => getComputedStyle(document.getElementById("workspaceRow")).getPropertyValue("--ww-wf-card-shadow").trim()); };
  expect(await shadow("light")).toBe("0 1px 2px rgba(27, 35, 51, 0.06), 0 2px 8px rgba(27, 35, 51, 0.04)");
  expect(await shadow("dark")).toBe("0 1px 2px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.20)");
});

test("WF cards: the Card A sections are flattened (no card inside the card) and keep their content", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  const s = await page.evaluate(() => {
    const p = document.querySelector("#workspaceSidebar > section.panel"), cs = getComputedStyle(p);
    return { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, border: cs.borderTopWidth, heading: p.querySelector("h2").textContent.trim(), rows: document.querySelectorAll("#channelsPanel .channel-row, #channelsPanel [data-channel-name]").length };
  });
  expect(s.bg).toBe("rgba(0, 0, 0, 0)");
  expect(s.radius).toBe("0px");
  expect(s.shadow).toBe("none");
  expect(s.border).toBe("0px");
  expect(s.heading).toMatch(/Recordings/i);
  expect(s.rows).toBeGreaterThan(0);
});

// ---- the splitter -------------------------------------------------------------------------------------------------
test("WF cards: the splitter is the full 10px gap, keeps col-resize and accent feedback, with a short centred 2px indicator", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    await page.mouse.move(2, 2);
    const rest = await page.evaluate(() => {
      const h = document.getElementById("workspaceSplitHandle"), hr = h.getBoundingClientRect(), a = getComputedStyle(h, "::after"), root = getComputedStyle(document.documentElement);
      const probe = document.createElement("div"); document.body.appendChild(probe);
      const resolve = token => { probe.style.color = root.getPropertyValue(token); return getComputedStyle(probe).color; };
      const out = { cursor: getComputedStyle(h).cursor, width: hr.width, height: hr.height, aW: a.width, aH: a.height, aColor: a.backgroundColor, panelBorder: resolve("--panel-border"), accent: resolve("--accent"), indicatorTop: parseFloat(a.top), centered: a.transform };
      // every point across the full width and along the full height is the handle
      const xs = [hr.left + 0.5, hr.left + 4, hr.left + 9.5], ys = [hr.top + 2, hr.top + hr.height / 2, hr.bottom - 2];
      out.hits = xs.flatMap(x => ys.map(y => document.elementFromPoint(x, y) === h));
      probe.remove();
      return out;
    });
    expect(rest.cursor).toBe("col-resize");
    expect(rest.width).toBeCloseTo(10, 0);
    expect(rest.aW).toBe("2px");
    expect(rest.aH).toBe("40px");
    expect(rest.aColor).toBe(rest.panelBorder);        // subtle at rest
    expect(rest.height).toBeGreaterThan(300);           // the indicator is short; the interactive area is the full height
    expect(rest.hits.every(Boolean), "the whole 10px gap is the handle").toBe(true);
    // hover shows the accent
    const hb = await page.locator("#workspaceSplitHandle").boundingBox();
    await page.mouse.move(hb.x + 1, hb.y + hb.height * 0.8);
    await page.waitForTimeout(200);
    const hover = await page.evaluate(() => getComputedStyle(document.getElementById("workspaceSplitHandle"), "::after").backgroundColor);
    expect(hover).toBe(rest.accent);
    // active (dragging) shows the accent too
    await page.mouse.down();
    await page.mouse.move(hb.x + 21, hb.y + hb.height * 0.8, { steps: 3 });
    const active = await page.evaluate(() => ({ cls: document.getElementById("workspaceSplitHandle").classList.contains("shell-split-active"), color: getComputedStyle(document.getElementById("workspaceSplitHandle"), "::after").backgroundColor }));
    await page.mouse.up();
    expect(active.cls).toBe(true);
    expect(active.color).toBe(rest.accent);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(700);
    // restore the default width for the next theme pass
    await dragHandle(page, 320 - await sidebarWidth(page));
  }
});

test("WF cards: dragging the splitter at minimum, intermediate and maximum widths keeps limits, persistence and plot/ruler alignment", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  expect(await sidebarWidth(page)).toBe(320);
  const before = await plotState(page);
  expectPlotsMatchContainers(before, "before");

  // intermediate: +100, checked during the drag (mouse still down) and after
  await dragHandle(page, 100, { hold: true });
  await page.waitForTimeout(400);
  expect(await sidebarWidth(page), "live width while dragging").toBe(420);
  expectPlotsMatchContainers(await plotState(page), "during drag");
  await page.mouse.up(); await page.waitForTimeout(700);
  expect(await sidebarWidth(page)).toBe(420);
  expect(await page.evaluate(k => localStorage.getItem(k), STORE_KEY)).toBe("420");
  const mid = await plotState(page);
  expectPlotsMatchContainers(mid, "intermediate");
  expect(mid.containerW[0], "plots give up exactly the width the sidebar gained").toBeCloseTo(before.containerW[0] - 100, 0);

  // maximum: far right clamps at 520
  await dragHandle(page, 700);
  expect(await sidebarWidth(page)).toBe(520);
  expect(await page.evaluate(k => localStorage.getItem(k), STORE_KEY)).toBe("520");
  expectPlotsMatchContainers(await plotState(page), "maximum");

  // minimum: far left clamps at 240
  await dragHandle(page, -900);
  expect(await sidebarWidth(page)).toBe(240);
  expect(await page.evaluate(k => localStorage.getItem(k), STORE_KEY)).toBe("240");
  expectPlotsMatchContainers(await plotState(page), "minimum");

  // the handle stays inside the page and clear of both cards at the extremes
  const g = await geometry(page);
  expect(g.handle.x).toBeCloseTo(g.sidebar.r, 0);
  expect(g.main.x).toBeCloseTo(g.handle.r, 0);
  expect(g.rowOverflowsX).toBe(false);

  // persistence: pick a width, reload, and the stored width is applied again
  await dragHandle(page, 140);                       // 240 -> 380
  expect(await sidebarWidth(page)).toBe(380);
  await page.reload();
  await page.locator("#mainNavRecordingDetailsBtn").waitFor();
  expect(await page.evaluate(() => document.getElementById("workspaceSidebar").style.width)).toBe("380px");
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  expect(await sidebarWidth(page)).toBe(380);
});

test("WF cards: cursor values and positions and zoom ranges survive resizing", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  // zoom in, then place A and B
  await page.locator("#wwZoomXInBtn").click();
  await page.waitForTimeout(600);
  await page.locator("#wwCursorModeBtn").click();
  const plot = page.locator(".ww-tg-panels .js-plotly-plot").first();
  const bb = await plot.boundingBox();
  const area = await plot.evaluate(gd => { const s = gd._fullLayout._size; return { l: s.l, w: s.w, t: s.t, h: s.h }; });
  const y = bb.y + area.t + area.h / 2;
  await page.mouse.click(bb.x + area.l + area.w * 0.3, y);
  await page.waitForTimeout(400);
  await page.mouse.click(bb.x + area.l + area.w * 0.6, y);
  await page.waitForTimeout(700);

  const snap = () => page.evaluate(() => {
    const gd = document.querySelector(".ww-tg-panels .js-plotly-plot"), s = gd._fullLayout._size, g = gd.getBoundingClientRect();
    const line = sel => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().x + e.getBoundingClientRect().width / 2 : null; };
    const frac = x => x === null ? null : (x - (g.x + s.l)) / s.w;
    return {
      a: document.querySelector(".ww-tg-cursor-readout-value--a")?.textContent.trim(), b: document.querySelector(".ww-tg-cursor-readout-value--b")?.textContent.trim(),
      fracA: frac(line(".ww-cursor-line--a")), fracB: frac(line(".ww-cursor-line--b")),
      range: gd._fullLayout.xaxis.range.slice(), viewport: { start: ww.viewport.start, end: ww.viewport.end },
    };
  });
  const before = await snap();
  expect(before.a, "cursor A has a time value").toBeTruthy();
  expect(before.b, "cursor B has a time value").toBeTruthy();
  expect(before.fracA).toBeGreaterThan(0.2);
  expect(before.range[0]).toBeGreaterThan(0);          // really zoomed

  // PRE-EXISTING behaviour (identical on the unmodified page): after a sidebar resize the A/B overlay lines keep their old
  // on-screen offset until the app's own refresh runs (a scroll of #activeViewArea or a window resize). So the data (values,
  // zoom range, viewport) is compared straight away, and the on-screen alignment after that refresh, which proves the
  // refresh mechanism still works inside Card C.
  const refreshed = async () => {
    await page.evaluate(() => document.getElementById("activeViewArea").dispatchEvent(new Event("scroll")));
    await page.waitForTimeout(500);
    return snap();
  };
  const same = (after, label, { onScreen = true } = {}) => {
    expect(after.a, `${label}: cursor A value`).toBe(before.a);
    expect(after.b, `${label}: cursor B value`).toBe(before.b);
    if (onScreen) {
      expect(after.fracA, `${label}: cursor A stays on the same time`).toBeCloseTo(before.fracA, 2);
      expect(after.fracB, `${label}: cursor B stays on the same time`).toBeCloseTo(before.fracB, 2);
    }
    expect(after.range, `${label}: zoom range`).toEqual(before.range);
    expect(after.viewport, `${label}: viewport`).toEqual(before.viewport);
  };
  await dragHandle(page, 120, { hold: true });
  await page.waitForTimeout(500);
  same(await snap(), "during drag", { onScreen: false });
  await page.mouse.up(); await page.waitForTimeout(800);
  same(await snap(), "after widening (data)", { onScreen: false });
  same(await refreshed(), "after widening");
  await dragHandle(page, -200);
  same(await snap(), "after narrowing (data)", { onScreen: false });
  same(await refreshed(), "after narrowing");
  await dragHandle(page, 80);
  same(await refreshed(), "after restoring");
});

// ---- Split View ---------------------------------------------------------------------------------------------------
test("WF cards: Split View keeps plots and the table pane together in Card C; both splitters and plot resizing work", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await page.locator("#wwSplitViewBtn").click();
  await expect(page.locator("#wwSplitTablePane")).toBeVisible();
  await page.waitForTimeout(1200);
  const g = async () => page.evaluate(() => {
    const r = id => document.getElementById(id).getBoundingClientRect();
    const body = r("mainWorkspaceBody"), pane = r("wwSplitTablePane"), div = r("wwSplitDivider"), view = r("activeViewArea");
    return { body: { x: body.x, r: body.right, y: body.y, b: body.bottom }, pane: { x: pane.x, r: pane.right, w: pane.width, y: pane.y, b: pane.bottom }, div: { x: div.x, r: div.right, w: div.width }, view: { x: view.x, r: view.right, w: view.width } };
  });
  let s = await g();
  expect(s.pane.r, "table pane inside Card C").toBeLessThanOrEqual(s.body.r - 1 + 0.5);
  expect(s.pane.b, "table pane inside Card C").toBeLessThanOrEqual(s.body.b - 1 + 0.5);
  expect(s.div.x).toBeGreaterThanOrEqual(s.body.x);
  expectPlotsMatchContainers(await plotState(page), "split view");
  const plotsBefore = (await plotState(page)).containerW[0];

  // sidebar splitter still resizes the plots, not the table pane
  const paneBefore = s.pane.w;
  await dragHandle(page, 90);
  s = await g();
  expect(await sidebarWidth(page)).toBe(410);
  expect(s.pane.w, "table pane width unchanged by the sidebar splitter").toBeCloseTo(paneBefore, 0);
  expectPlotsMatchContainers(await plotState(page), "split view after sidebar drag");
  expect((await plotState(page)).containerW[0]).toBeLessThan(plotsBefore);

  // the internal Split View divider: dragging left grows the table pane within its limits and inside the card
  const limits = await page.evaluate(() => ({ min: SHELL_SPLIT_TABLE_PANE_MIN_WIDTH, max: SHELL_SPLIT_TABLE_PANE_MAX_WIDTH }));
  const paneW = s.pane.w;
  await dragHandle(page, -60, { handle: "#wwSplitDivider" });
  s = await g();
  expect(s.pane.w, "divider drag grows the pane").toBeCloseTo(paneW + 60, 0);
  expect(s.pane.r).toBeLessThanOrEqual(s.body.r - 1 + 0.5);
  expectPlotsMatchContainers(await plotState(page), "split view after divider drag");
  await dragHandle(page, -900, { handle: "#wwSplitDivider" });
  expect((await g()).pane.w, "pane clamped at its maximum").toBe(limits.max);
  await dragHandle(page, 1200, { handle: "#wwSplitDivider" });
  expect((await g()).pane.w, "pane clamped at its minimum").toBe(limits.min);
  expectPlotsMatchContainers(await plotState(page), "split view at pane limits");

  // leaving Split View restores the single-card layout
  await page.locator("#wwSplitViewBtn").click();
  await expect(page.locator("#wwSplitTablePane")).toBeHidden();
  await page.waitForTimeout(800);
  expectPlotsMatchContainers(await plotState(page), "after leaving split view");
});

// ---- sticky rows, floating UI --------------------------------------------------------------------------------------
test("WF cards: the sticky header and ruler stay pinned inside Card C while the plots scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await openWaveform(page);
  const m = async () => page.evaluate(() => {
    const v = document.getElementById("activeViewArea"), vr = v.getBoundingClientRect(), body = document.getElementById("mainWorkspaceBody").getBoundingClientRect();
    const top = document.querySelector(".ww-time-group-canvas .ww-tg-sticky-top").getBoundingClientRect(), ruler = document.querySelector(".ww-tg-ruler").getBoundingClientRect();
    return { scrollable: v.scrollHeight > v.clientHeight + 5, scrollTop: v.scrollTop, headerGap: top.top - vr.top, rulerGap: vr.bottom - ruler.bottom, rulerInside: ruler.bottom <= body.bottom - 1 + 0.5, headerInside: top.top >= body.top + 1 - 0.5, vr: { top: vr.top, bottom: vr.bottom } };
  });
  const before = await m();
  expect(before.scrollable, "the plot area scrolls vertically").toBe(true);
  for (const top of [120, 260]) {
    await page.locator("#activeViewArea").evaluate((v, t) => { v.scrollTop = t; }, top);
    await page.waitForTimeout(250);
    const s = await m();
    expect(s.scrollTop).toBeGreaterThan(0);
    expect(Math.abs(s.headerGap), `header pinned at scroll ${top}`).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.rulerGap), `ruler pinned at scroll ${top}`).toBeLessThanOrEqual(1.5);
    expect(s.rulerInside && s.headerInside, "both stay inside the card border").toBe(true);
  }
});

test("WF cards: tooltips, legend tips, the Annotate dropdown and the Annotations drawer paint above the cards and are not clipped", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  const topmost = (sel) => page.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20)); return { visible: r.width > 0 && r.height > 0, onTop: !!hit && (hit === e || e.contains(hit)), inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; }, sel);

  // legend identity tip (body-level, position: fixed)
  await page.locator("#viewWaveform [data-full-identity]").first().hover();
  await page.waitForSelector(".ww-pane-legend-tip", { timeout: 5000 });
  const tip = await page.evaluate(() => { const e = document.querySelector(".ww-pane-legend-tip"), r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { visible: r.width > 0 && r.height > 0, bodyLevel: e.parentElement === document.body, fixed: cs.position === "fixed", inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; });
  expect(tip).toEqual({ visible: true, bodyLevel: true, fixed: true, inViewport: true });
  await page.mouse.move(2, 2);

  // Annotate dropdown, hanging below the (overflow: visible) toolbar over Card C
  await page.locator("#wwAnnotateBtn").click();
  await expect(page.locator("#wwAnnotateMenu")).toBeVisible();
  const menu = await topmost("#wwAnnotateMenu");
  expect(menu).toEqual({ visible: true, onTop: true, inViewport: true });
  const overlap = await page.evaluate(() => { const m = document.getElementById("wwAnnotateMenu").getBoundingClientRect(), c = document.getElementById("mainWorkspaceBody").getBoundingClientRect(); return m.bottom > c.top; });
  expect(overlap, "the menu really extends over Card C").toBe(true);
  await page.keyboard.press("Escape");
  if (await page.locator("#wwAnnotateMenu").isVisible()) await page.locator("#wwAnnotateBtn").click();

  // Annotations drawer
  await page.locator("#wwAnnotationListBtn").click();
  await expect(page.locator("#wwAnnotationDrawer")).toHaveClass(/ww-annotation-drawer--open/);
  await page.waitForTimeout(400);
  const drawer = await topmost("#wwAnnotationDrawer");
  expect(drawer).toEqual({ visible: true, onTop: true, inViewport: true });
});

test("WF cards: a long channel list scrolls inside Card A with sticky rows, no horizontal overflow and nothing clipped", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page, { copies: 5 });
  await page.locator("#channelsPanel button:has-text('Expand all')").click();
  await page.waitForTimeout(500);
  const m = () => page.evaluate(() => {
    const s = document.getElementById("workspaceSidebar"), sr = s.getBoundingClientRect(), rows = Array.from(document.querySelectorAll("#channelsPanel .channel-row, #channelsPanel [data-channel-name]")).filter(e => e.offsetParent);
    const last = rows[rows.length - 1].getBoundingClientRect(), search = document.querySelector("#channelsPanel .search-row").getBoundingClientRect();
    return { scrollable: s.scrollHeight > s.clientHeight + 20, scrollTop: s.scrollTop, overflowsX: s.scrollWidth > s.clientWidth, rows: rows.length, lastInside: last.bottom <= sr.bottom - 1 + 0.5, searchGap: search.top - sr.top, radius: getComputedStyle(s).borderTopLeftRadius };
  });
  const top = await m();
  expect(top.scrollable, "the list is longer than the card").toBe(true);
  expect(top.overflowsX).toBe(false);
  await page.locator("#workspaceSidebar").evaluate(s => { s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(300);
  const bottom = await m();
  expect(bottom.scrollTop).toBeGreaterThan(100);
  expect(bottom.lastInside, "the last row is fully inside the rounded card").toBe(true);
  expect(Math.abs(bottom.searchGap - 1), "the sticky search row stays pinned just inside the card border").toBeLessThanOrEqual(2);
  expect(bottom.overflowsX).toBe(false);
  expect(bottom.radius).toBe("12px");
  // the card scrollbar uses the card surface (no grey rail from the old --bg track): the overridden track colour is --panel
  const panel = await page.evaluate(() => { const p = document.createElement("div"); document.body.appendChild(p); p.style.color = getComputedStyle(document.documentElement).getPropertyValue("--panel"); const c = getComputedStyle(p).color; p.remove(); return c; });
  if (browserName === "firefox") {
    // Firefox has no ::-webkit-scrollbar pseudo-element (its computed style is empty by design); it styles the scrollbar through the standard
    // `scrollbar-color: <thumb> <track>`, whose track colour must be the card surface.
    const colors = await page.evaluate(() => getComputedStyle(document.getElementById("workspaceSidebar")).scrollbarColor);
    expect(colors.endsWith(panel), `scrollbar-color "${colors}" ends with the card surface ${panel}`).toBe(true);
  } else {
    const track = await page.evaluate(() => getComputedStyle(document.getElementById("workspaceSidebar"), "::-webkit-scrollbar-track").backgroundColor);
    expect(track).toBe(panel);
  }
});

// ---- the optional strips --------------------------------------------------------------------------------------------
test("WF cards: the optional guidance and per-unit strips become whole rounded strips between B and C", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  const s = await page.evaluate(() => {
    const out = {};
    for (const id of ["wwAnnotationGuidance", "wwPuConfigBanner"]) {
      const e = document.getElementById(id); e.hidden = false;
      const cs = getComputedStyle(e); out[id] = { radius: cs.borderTopLeftRadius, border: cs.borderTopWidth + " " + cs.borderBottomWidth, y: e.getBoundingClientRect().y };
      e.hidden = true;
    }
    return out;
  });
  for (const v of Object.values(s)) { expect(v.radius).toBe("12px"); expect(v.border).toBe("1px 1px"); }
});

// ---- scope boundaries -----------------------------------------------------------------------------------------------
test("WF cards: below 901px the drawer layout is unchanged (no padding, no card chrome, handle hidden, drawer overlays)", async ({ page }) => {
  await page.setViewportSize({ width: 880, height: 768 });
  await openWaveform(page);
  const m = () => page.evaluate(() => {
    const cs = id => getComputedStyle(document.getElementById(id));
    return { rowPad: cs("workspaceRow").padding, sideRadius: cs("workspaceSidebar").borderTopLeftRadius, sideBorder: cs("workspaceSidebar").borderTopWidth, sidePos: cs("workspaceSidebar").position, handle: cs("workspaceSplitHandle").display,
      bodyRadius: cs("mainWorkspaceBody").borderTopLeftRadius, bodyBorder: cs("mainWorkspaceBody").borderTopWidth, tbMargin: cs("wwToolbar").margin, tbRadius: cs("wwToolbar").borderTopLeftRadius, mainGap: cs("mainWorkspace").rowGap,
      docOverflowsX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  const s = await m();
  expect(s).toEqual({ rowPad: "0px", sideRadius: "0px", sideBorder: "0px", sidePos: "absolute", handle: "none", bodyRadius: "0px", bodyBorder: "0px", tbMargin: "6px 8px", tbRadius: "10px", mainGap: "normal", docOverflowsX: false });
  // the drawer still opens as an overlay
  await page.locator("#shellSidebarToggleBtn").click();
  await page.waitForTimeout(400);
  const open = await page.evaluate(() => { const r = document.getElementById("workspaceSidebar").getBoundingClientRect(); return r.left >= 0 && r.width > 200; });
  expect(open).toBe(true);
  // and a phone width has no horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  expect((await m()).docOverflowsX).toBe(false);
});

test("WF cards: the 901px breakpoint switches between the drawer and the card layout", async ({ page }) => {
  await openWaveform(page);
  for (const [width, cards] of [[900, false], [901, true]]) {
    await page.setViewportSize({ width, height: 768 });
    await page.waitForTimeout(400);
    const pad = await page.evaluate(() => getComputedStyle(document.getElementById("workspaceRow")).padding);
    expect(pad, `at ${width}px`).toBe(cards ? "10px" : "0px");
  }
});

test("WF cards: Event Reconstruction keeps its existing layout (unchanged splitter, sidebar and row)", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/index.html");
  await page.locator("#mainNavEventReconstructionBtn").click();
  await expect(page.locator("#pageEventReconstruction")).toBeVisible();
  const m = await page.evaluate(() => {
    const cs = id => getComputedStyle(document.getElementById(id)), root = getComputedStyle(document.documentElement);
    const probe = document.createElement("div"); document.body.appendChild(probe); probe.style.color = root.getPropertyValue("--bg"); const bg = getComputedStyle(probe).color; probe.remove();
    return { rowPad: cs("pageEventReconstruction").padding, sideBg: cs("wwErSidebar").backgroundColor, bg, sideRadius: cs("wwErSidebar").borderTopLeftRadius, sideBorder: cs("wwErSidebar").borderTopWidth, handleW: cs("wwErSplitHandle").width, shadow: cs("wwErSidebar").boxShadow };
  });
  expect(m.rowPad).toBe("0px");
  expect(m.sideBg).toBe(m.bg);
  expect(m.sideRadius).toBe("0px");
  expect(m.sideBorder).toBe("0px");
  expect(m.handleW).toBe("6px");
  expect(m.shadow).toBe("none");
});

test("WF cards: the shared splitter class and the resize helper are untouched (this change adds only ID-scoped rules)", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/index.html");
  const html = (await (await page.request.get("/index.html")).text()).split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
  // the original shared rules are byte-for-byte present
  expect(html).toContain(".shell-split-handle {\n            flex: 0 0 auto;\n            width: 6px;\n            cursor: col-resize;");
  expect(html).toContain("function shellCreateHorizontalSplit(options) {");
  expect(html).toContain("const SHELL_WORKSPACE_SIDEBAR_MIN_WIDTH = 240;");
  expect(html).toContain("const SHELL_WORKSPACE_SIDEBAR_MAX_WIDTH = 520;");
  const start = html.indexOf("/* WF-CARDS-START"), end = html.indexOf("/* WF-CARDS-END */");
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const block = html.slice(start, end);
  // every rule selector inside the block is anchored on #workspaceRow
  const selectors = block.replace(/\/\*[\s\S]*?\*\//g, "").split("{").slice(0, -1).map(part => part.split("}").pop().trim()).filter(Boolean);
  for (const sel of selectors.filter(s => !s.startsWith("@media"))) {
    for (const piece of sel.split(",").map(p => p.trim())) expect(piece, `selector "${piece}"`).toMatch(/#workspaceRow/);
  }
  expect(block).not.toMatch(/\.shell-split-handle/);
  expect(block).toContain("@media (min-width: 901px)");
});

// ---------------------------------------------------------------------------------------------------------------------
// Refinement after owner review: no card inside card C, "Record Time" label placement, compact single-pane dock.
const realTheme = (page, theme) => page.evaluate(t => window.PowerwaveTheme.setTheme(t), theme);

async function paneChrome(page) {
  return page.evaluate(() => {
    const container = document.querySelector("#viewWaveform .ww-time-group-canvas > .ww-tg-panels");
    const cs = getComputedStyle(container);
    return {
      unified: container.classList.contains("ww-panels-unified"),
      container: { border: cs.borderTopWidth, radius: cs.borderTopLeftRadius },
      panes: Array.from(container.querySelectorAll(":scope > .ww-panel")).map(p => {
        const s = getComputedStyle(p);
        return { top: s.borderTopWidth, side: s.borderLeftWidth + "/" + s.borderRightWidth, bottom: s.borderBottomWidth, radius: s.borderTopLeftRadius, shadow: s.boxShadow };
      }),
    };
  });
}

async function dockState(page) {
  return page.evaluate(() => {
    const c = document.querySelector("#viewWaveform .ww-time-group-canvas");
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, h: r.height, w: r.width }; };
    const ruler = box(c.querySelector(".ww-tg-ruler")), title = c.querySelector(".ww-tg-ruler-chart .xtitle");
    const t = box(title), ticks = Array.from(c.querySelectorAll(".ww-tg-ruler-chart .xtick text")).map(box);
    const plot = box(c.querySelector(".ww-tg-ruler-chart .bg"));
    // vertical overlap of the title with any tick label it also overlaps horizontally
    const overlap = Math.max(-99, ...ticks.filter(k => k.x < t.r && k.r > t.x).map(k => Math.min(k.b, t.b) - Math.max(k.y, t.y)));
    return {
      panes: c.querySelectorAll(":scope > .ww-tg-panels > .ww-panel").length,
      rulerH: ruler.h, slotH: box(c.querySelector(".ww-tg-slider-slot")).h, stickyBottom: parseFloat(c.querySelector(".ww-tg-sticky-bottom").style.bottom),
      titleInside: t.y >= ruler.y - 0.5 && t.b <= ruler.b + 0.5, titleCentre: (t.x + t.r) / 2 - (plot.x + plot.w / 2),
      overlap, ticks: ticks.length, titleSize: getComputedStyle(title).fontSize, titleFill: getComputedStyle(title).fill,
      dim: getComputedStyle(document.documentElement).getPropertyValue("--text-dim").trim(),
    };
  });
}

// Engine-neutral: the number of rendered pixel rows the "Record Time" caption shares with the tick labels. SVG text bounding boxes are NOT comparable across
// engines (they include the font's ascent and descent, which differ: Firefox's caption box is about 2px taller than Chromium's for the same glyphs), so
// the rule "the caption is clear of the tick labels" is tested on what is actually drawn: the ruler is captured with the tick labels hidden, with the
// caption hidden and with both hidden, and the rows that differ from the empty ruler are compared. Public Playwright API and an in-page canvas only.
async function inkSharedRows(page) {
  const ruler = page.locator("#viewWaveform .ww-time-group-canvas .ww-tg-ruler").first();
  const shot = async (css) => {
    const style = await page.addStyleTag({ content: css });
    const png = (await ruler.screenshot()).toString("base64");
    await page.evaluate((el) => el.remove(), style);
    return png;
  };
  const empty = await shot(".ww-tg-ruler-chart .xtick text, .ww-tg-ruler-chart .xtitle { visibility: hidden !important; }");
  const ticks = await shot(".ww-tg-ruler-chart .xtitle { visibility: hidden !important; }");
  const title = await shot(".ww-tg-ruler-chart .xtick text { visibility: hidden !important; }");
  return page.evaluate(async ({ empty, ticks, title }) => {
    const load = async (b64) => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
    const [base, t, c] = [await load(empty), await load(ticks), await load(title)];
    const rows = (img) => { const set = new Set(); for (let y = 0; y < img.height; y += 1) for (let x = 0; x < img.width; x += 1) { const i = (y * img.width + x) * 4; if (Math.abs(img.data[i] - base.data[i]) + Math.abs(img.data[i + 1] - base.data[i + 1]) + Math.abs(img.data[i + 2] - base.data[i + 2]) > 60) { set.add(y); break; } } return set; };
    const tickRows = rows(t), titleRows = rows(c);
    return { tickRows: tickRows.size, titleRows: titleRows.size, shared: [...tickRows].filter((y) => titleRows.has(y)).length };
  }, { empty, ticks, title });
}

test("WF refinement: inner panes are flat inside card C (grouped and Separate); outer card and the divider stay", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  const grouped = await paneChrome(page);
  expect(grouped.unified).toBe(false);
  expect(grouped.panes.length).toBeGreaterThanOrEqual(2);
  grouped.panes.forEach((p, i) => {
    expect(p.side, `pane ${i} side borders`).toBe("0px/0px");
    expect(p.bottom, `pane ${i} bottom border`).toBe("0px");
    expect(p.radius, `pane ${i} radius`).toBe("0px");
    expect(p.shadow, `pane ${i} shadow`).toBe("none");
    expect(p.top, `pane ${i} top border is the hairline divider only between panes`).toBe(i === 0 ? "0px" : "1px");
  });
  const outer = await geometry(page);
  expect(outer.styleC.radius).toBe("12px");
  expect(outer.styleC.border).toBe("1px 1px 1px 1px");
  expect(outer.styleC.shadow).toBe(true);
  expect(outer.styleC.overflow).toBe("hidden/hidden");
  // Separate (unified) layout: the container's own border and radius are gone, the lane hairlines stay.
  await page.locator("#layoutModeSeparateBtn").click();
  await page.waitForTimeout(1200);
  const unified = await paneChrome(page);
  expect(unified.unified).toBe(true);
  expect(unified.container).toEqual({ border: "0px", radius: "0px" });
  expect(unified.panes.slice(0, -1).every(p => p.bottom === "1px")).toBe(true);
  // The drawer layout has no card C: the panes keep their own cards there.
  await page.locator("#layoutModeGroupedBtn").click();
  await page.waitForTimeout(800);
  await page.setViewportSize({ width: 880, height: 768 });
  await page.waitForTimeout(600);
  const drawer = await paneChrome(page);
  drawer.panes.forEach(p => { expect(p.radius).toBe("12px"); expect(p.side).toBe("1px/1px"); });
});

for (const theme of ["light", "dark"]) {
  test(`WF refinement (${theme}): "Record Time" sits inside the ruler, centred under the plot, clear of the tick labels`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openWaveform(page);
    await realTheme(page, theme);
    await page.waitForTimeout(700);
    for (const [width, height] of [[1366, 768], [1000, 768], [1920, 1080], [880, 768]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      const d = await dockState(page);
      const at = `${theme} ${width}x${height}`;
      expect(d.titleInside, `title inside the ruler ${at}`).toBe(true);
      expect(Math.abs(d.titleCentre), `title centred on the plot area ${at}`).toBeLessThanOrEqual(1.5);
      if (browserName === "chromium") expect(d.overlap, `title vs tick label overlap (bounding boxes) ${at}`).toBeLessThanOrEqual(1);   // boxes are only comparable within one engine
      const ink = await inkSharedRows(page);
      expect(ink.tickRows, `tick labels are drawn ${at}`).toBeGreaterThan(3);
      expect(ink.titleRows, `the caption is drawn ${at}`).toBeGreaterThan(3);
      expect(ink.shared, `the caption shares no rendered pixel row with the tick labels ${at}`).toBe(0);
      expect(d.titleSize, at).toBe("10px");
      expect(d.ticks, at).toBeGreaterThan(1);
    }
    // The caption follows --text-dim in both themes (no stale Plotly colour after a theme switch).
    const d = await dockState(page);
    const rgb = await page.evaluate(v => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = v; x.fillRect(0, 0, 1, 1); const p = x.getImageData(0, 0, 1, 1).data; return `rgb(${p[0]}, ${p[1]}, ${p[2]})`; }, d.dim);
    expect(d.titleFill).toBe(rgb);
  });
}

test("WF refinement: a single pane gets the compact dock; a second pane restores it and the sticky offset follows", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  let d = await dockState(page);
  expect(d.panes).toBe(2);
  expect(d.rulerH).toBe(35);
  expect(d.slotH).toBeGreaterThan(30);
  expect(Math.abs(d.stickyBottom - d.rulerH)).toBeLessThan(0.6);
  const defaultDock = d.rulerH + d.slotH;
  // hide the Current group -> one pane
  await page.locator("#channelsPanel button:has-text('Hide all')").nth(1).click();
  await page.waitForTimeout(1500);
  d = await dockState(page);
  expect(d.panes).toBe(1);
  expect(d.rulerH).toBe(31);
  expect(d.slotH).toBeLessThan(29);
  expect(d.rulerH + d.slotH).toBeLessThan(defaultDock - 5);
  expect(Math.abs(d.stickyBottom - d.rulerH), "slider sticky offset follows the live ruler height").toBeLessThan(0.6);
  if (browserName === "chromium") expect(d.overlap).toBeLessThanOrEqual(1);
  expect((await inkSharedRows(page)).shared, "the caption shares no rendered pixel row with the tick labels in the compact dock").toBe(0);
  // show it again -> default dock back
  await page.locator("#channelsPanel button:has-text('Show all')").first().click();
  await page.waitForTimeout(1500);
  d = await dockState(page);
  expect(d.panes).toBe(2);
  expect(d.rulerH).toBe(35);
  expect(Math.abs(d.stickyBottom - d.rulerH)).toBeLessThan(0.6);
});

test("WF refinement: Split View keeps the table pane inside card C and the dock readable", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await page.locator("#wwSplitViewBtn").click();
  await page.waitForTimeout(1800);
  const inside = await page.evaluate(() => document.getElementById("mainWorkspaceBody").contains(document.querySelector(".ww-split-table-pane")));
  expect(inside).toBe(true);
  const chrome = await paneChrome(page);
  chrome.panes.forEach(p => { expect(p.radius).toBe("0px"); expect(p.side).toBe("0px/0px"); });
  const d = await dockState(page);
  if (browserName === "chromium") expect(d.overlap).toBeLessThanOrEqual(1);
  expect((await inkSharedRows(page)).shared, "the caption shares no rendered pixel row with the tick labels in Split View").toBe(0);
  expect(Math.abs(d.titleCentre)).toBeLessThanOrEqual(1.5);
});

test("WF refinement: the Event Reconstruction panes and the shared pane rules are not touched", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/index.html");
  const html = (await (await page.request.get("/index.html")).text()).split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
  // the shared rules keep their original text
  expect(html).toContain("        .ww-panel {\n            background: var(--panel);\n            border: 1px solid var(--panel-border);\n            border-radius: var(--radius);");
  expect(html).toContain("        .ww-tg-ruler-chart { width: 100%; height: 30px; }");
  expect(html).toContain("        .ww-tg-panels.ww-panels-unified {\n            background: var(--waveform-surface);\n            border: 1px solid var(--panel-border);");
  const block = html.slice(html.indexOf("/* WF-CARDS-START"), html.indexOf("/* WF-CARDS-END */"));
  // every pane rule is scoped to the Waveform Time Group canvases, never #wwErPanels / #wwErViewArea
  expect(block).not.toMatch(/wwEr/);
  const paneRules = block.split("\n").filter(l => /\.ww-tg-panels/.test(l) && /\{/.test(l));
  expect(paneRules.length).toBeGreaterThan(0);
  paneRules.forEach(l => expect(l).toContain(".ww-time-group-canvas"));
});

test("WF refinement: the Digital Channels region is flat inside card C (hairline above, no box of its own)", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/index.html");
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdUploadBtn").click();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, "synth_playback.cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, "synth_playback.dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await page.locator("#wwRdExpandAll").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await page.locator("#wwRdViewWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await page.locator("#channelsPanel").getByText("Digital").first().click();
  for (let i = 0; i < 8; i++) {   // re-query after every click: the sidebar re-renders and detaches earlier handles
    const button = page.locator("#channelsPanel button:has-text('Show all')").first();
    if (await button.count() === 0) break;
    await button.click();
    await page.waitForTimeout(250);
  }
  await expect(page.locator(".ww-tg-digital-region")).toBeVisible({ timeout: 15000 });
  const region = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector(".ww-tg-digital-region"));
    return { top: s.borderTopWidth, left: s.borderLeftWidth, right: s.borderRightWidth, bottom: s.borderBottomWidth, radius: s.borderTopLeftRadius };
  });
  expect(region).toEqual({ top: "1px", left: "0px", right: "0px", bottom: "0px", radius: "0px" });
});
