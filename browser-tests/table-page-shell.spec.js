// Table Page Redesign, Slice S1 -- the standalone Table page shell and its adaptive layout.
//
// What is under test: the page registration / navigation / lifecycle, the single release gate (the legacy Table was retired by LTR-2), the disabled toolbar structure, the empty sidebar integration boundary, the adaptive table-height rules
// (measured with real bounding boxes and scroll containers, not CSS class names), and asset loading. It asserts NOTHING
// about channel activation, data, time range, synchronisation or export: those are later slices and do not exist yet.
//
// FIXTURES: S1 has no production table renderer by design, so the layout scenarios append placeholder tables to the empty
// workspace from this file only (`addTables`). The markup is the shape the later slices will emit
// (`section.ww-tp-table > .ww-tp-table-scroll > table`); it is test-local, carries only synthetic filler text, and is never
// shipped. The workspace's own data-table-count observer is what makes the layout react, exactly as it will for real tables.
//
// Evidence screenshots are written only when TABLE_S1_EVIDENCE_DIR is set (so a normal run leaves the tree clean).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { BACKEND_PORT, routeConfig } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const EVIDENCE_DIR = process.env.TABLE_S1_EVIDENCE_DIR || "";
const GAP = 8;               // --ww-tp-gap
const PAD = 8;               // #wwTpWorkspace padding
const MIN_TABLE_HEIGHT = 240; // --ww-tp-min-table-height (provisional, subject to owner UAT)

const VIEWPORTS = [
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x560-constrained", width: 1280, height: 560 },
];

// config.js with the Table-page release gate open (the container never emits it).
async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}

async function openApp(page, { gate, viewport } = {}) {
  if (viewport) await page.setViewportSize({ width: viewport.width, height: viewport.height });
  if (gate) await routeConfigWithTablePage(page); else await routeConfig(page);
  await page.goto("/index.html");
}

async function openTablePage(page, viewport) {
  await openApp(page, { gate: true, viewport });
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
}

// Append n placeholder tables. rows/cols give each table content larger than its box, so internal scrolling is real.
async function addTables(page, count, { rows = 120, cols = 40 } = {}) {
  await page.evaluate(({ count, rows, cols }) => {
    const workspace = document.getElementById("wwTpWorkspace");
    const start = workspace.querySelectorAll(":scope > .ww-tp-table").length;
    for (let t = 0; t < count; t++) {
      const section = document.createElement("section");
      section.className = "ww-tp-table";
      section.dataset.fixture = String(start + t);
      const scroll = document.createElement("div");
      scroll.className = "ww-tp-table-scroll";
      const table = document.createElement("table");
      const body = [];
      for (let r = 0; r < rows; r++) {
        const cells = [];
        for (let c = 0; c < cols; c++) cells.push(`<td style="white-space:nowrap;padding:2px 8px">r${r}c${c}</td>`);
        body.push(`<tr>${cells.join("")}</tr>`);
      }
      const head = `<thead><tr><th colspan="${cols}" style="position:sticky;left:0;text-align:left;padding:4px 8px">Layout fixture ${start + t + 1} - synthetic filler, not recording data</th></tr></thead>`;
      table.innerHTML = `${head}<tbody>${body.join("")}</tbody>`;
      scroll.appendChild(table);
      section.appendChild(scroll);
      workspace.appendChild(section);
    }
  }, { count, rows, cols });
  await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", String(await page.locator(".ww-tp-table").count()));
}

async function removeTables(page) {
  await page.evaluate(() => document.querySelectorAll("#wwTpWorkspace > .ww-tp-table").forEach((el) => el.remove()));
  await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
}

// Everything the layout rule depends on, in CSS pixels.
async function measure(page) {
  return page.evaluate(() => {
    const ws = document.getElementById("wwTpWorkspace");
    const cs = getComputedStyle(ws);
    const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom }; };
    const tables = Array.from(ws.querySelectorAll(":scope > .ww-tp-table")).map(rect);
    const inner = {
      top: parseFloat(cs.paddingTop), bottom: parseFloat(cs.paddingBottom),
      left: parseFloat(cs.paddingLeft), right: parseFloat(cs.paddingRight),
    };
    return {
      workspace: rect(ws),
      contentHeight: ws.clientHeight - inner.top - inner.bottom,
      contentWidth: ws.clientWidth - inner.left - inner.right,
      clientHeight: ws.clientHeight, scrollHeight: ws.scrollHeight,
      clientWidth: ws.clientWidth, scrollWidth: ws.scrollWidth,
      overflowY: cs.overflowY, overflowX: cs.overflowX,
      tables,
      toolbar: rect(document.getElementById("wwTpToolbar")),
      sidebar: rect(document.getElementById("wwTpSidebar")),
      docScrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
      emptyDisplay: getComputedStyle(ws.querySelector(".ww-tp-empty")).display,
    };
  });
}

// With TABLE_S1_EVIDENCE_DIR set, every measurement the layout test takes is also written out as evidence.
const measurements = [];
function record(viewport, count, m) {
  if (!EVIDENCE_DIR) return;
  measurements.push({
    viewport: viewport.name, tables: count, contentHeight: m.contentHeight, contentWidth: m.contentWidth,
    tableHeights: m.tables.map((t) => Math.round(t.height * 100) / 100), gap: m.tables.length > 1 ? Math.round((m.tables[1].top - m.tables[0].bottom) * 100) / 100 : null,
    outerClientHeight: m.clientHeight, outerScrollHeight: m.scrollHeight, outerScrolls: m.scrollHeight > m.clientHeight, outerOverflowY: m.overflowY,
    horizontalOverflow: m.scrollWidth > m.clientWidth,
  });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, "layout-measurements.json"), JSON.stringify(measurements, null, 2));
}

async function evidence(page, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, `${name}.png`) });
}

// ---- Waveform state snapshot, for the "no cross-page state coupling" assertions ----
async function waveformSnapshot(page) {
  return page.evaluate(() => {
    const seen = new WeakSet();
    const plain = (v) => {
      if (v === null || typeof v !== "object") return typeof v === "function" ? "[fn]" : v;
      if (seen.has(v)) return "[cycle]";
      seen.add(v);
      if (v instanceof Map) return Array.from(v.entries()).map(([k, x]) => [k, plain(x)]);
      if (v instanceof Set) return Array.from(v.values()).map(plain);
      if (Array.isArray(v)) return v.map(plain);
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) return `[${Object.prototype.toString.call(v)}]`;   // DOM nodes, Plotly handles, timers
      const o = {};
      // `legendFitFrame` is the handle of a requestAnimationFrame the Waveform's own legend fit has scheduled (null, or a frame number such as 55): a transient timer, not
      // analysis state. It is set while the fit frame is pending after the page becomes visible again, which depends on engine timing (S5c-6B: WebKit)
      for (const k of Object.keys(v)) if (k !== "legendFitFrame") o[k] = plain(v[k]);
      return o;
    };
    const keys = ["displayed", "viewport", "timeGroupViewports", "timeGroupCursorState", "annotations", "alignmentOffsets",
      "manualAlignmentOffsets", "timestampPlacementOffsets", "referenceSourceIds", "timeGroupT0State", "layoutMode", "timeMode",
      "unitMode", "panelHeights", "channelPresentationOverrides", "customGroups", "timeGroupBySourceId", "workspaceBounds"];
    const out = {};
    for (const k of keys) out[k] = plain(ww[k]);
    out.activeView = shell.activeView;
    return JSON.stringify(out);
  });
}

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];

async function uploadRecording(page) {
  const { cfg, dat } = syntheticComtrade({
    station: "STN_A", date: "06/03/2026", startClock: "10:05:00.500000", triggerClock: "10:05:00.500000", rateHz: 1000, durationS: 0.2,
    channels: CHANNELS, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "a.cfg", mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: "a.dat", mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(1);
}

const PAGES = [
  ["#mainNavRecordingDetailsBtn", "#pageRecordingDetails"],
  ["#mainNavWaveformBtn", "#workspaceRow"],
  ["#mainNavEventReconstructionBtn", "#pageEventReconstruction"],
  ["#mainNavCalculatedChannelsBtn", "#pageCalculatedChannels"],
  ["#mainNavAnalysisBtn", "#pageAnalysis"],
  ["#mainNavComplianceBtn", "#pageCompliance"],
  ["#mainNavCalculatorBtn", "#pageCalculator"],
];

// The ONE release gate (DEC-221 Amendment 45): `featureFlags.tablePageDefault === true`, emitted by the container entrypoint for ENVIRONMENT=development only. The legacy Table
// is retired, so a closed gate shows no Table entry at all and can never restore the legacy page; the retired preview flag and the address parameter open nothing.
test.describe("the release gate and the Table navigation entry", () => {
  const entries = (page) => page.locator("#mainSidebarMenu .shell-nav-list .shell-nav-label").allTextContents();

  test("closed (every environment but DEV): no Table entry and no legacy Table; the page cannot be entered", async ({ page }) => {
    await openApp(page, { gate: false });
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(0);       // not merely hidden: the entry does not exist
    expect(await entries(page)).toEqual(["Recording Details", "Waveform", "Event Reconstruction", "Calculated Channels", "Analysis", "Compliance", "Calculator"]);
    await expect(page.locator("#pageTable")).toBeHidden();
    expect(await page.evaluate(() => wwTpPageExposed())).toBe(false);
    // direct navigation is refused too: a call to the shell, a stale handler or a console command cannot open it
    await page.evaluate(() => shellSetCurrentPage("table-page"));
    expect(await page.evaluate(() => shell.currentPage)).not.toBe("table-page");
    await expect(page.locator("#pageTable")).toBeHidden();
    // nothing of the legacy Table is left to fall back to
    expect(await page.evaluate(() => ({ view: !!document.getElementById("viewTable"), nav: !!document.getElementById("mainNavTableBtn"), state: typeof wwTable !== "undefined" }))).toEqual({ view: false, nav: false, state: false });
    expect(await page.evaluate(() => { shellSetActiveView("table"); return shell.activeView; })).toBe("waveform");   // the retired view is refused
  });

  test("the retired preview flag, the address parameter and look-alike flags open nothing", async ({ page }) => {
    for (const query of ["?tablePage=1", "?tablePageDefault=1", "?tablePageDefault=true&tablePage=true"]) {
      await routeConfig(page);
      await page.goto("/index.html" + query);
      await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(0);
      expect(await page.evaluate(() => wwTpPageExposed())).toBe(false);
    }
    for (const flags of ["{ tablePage: true }", "{ tablePageDefault: false }", '{ tablePageDefault: "true" }', "{ tablePageDefault: 1 }", "{ rmsDisplay: true }"]) {
      await page.route("**/config.js", (route) => route.fulfill({
        contentType: "application/javascript",
        body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: ${flags} };`,
      }));
      await page.goto("/index.html");
      await expect(page.locator("#mainNavTablePageBtn"), flags).toHaveCount(0);
      expect(await page.evaluate(() => wwTpPageExposed()), flags).toBe(false);
    }
  });

  test("a missing configuration fails closed", async ({ page }) => {
    await page.route("**/config.js", (route) => route.fulfill({ contentType: "application/javascript", body: "window.POWERWAVE_CONFIG = undefined;" }));
    await page.goto("/index.html");
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(0);
  });

  test("open (DEV): exactly one 'Table' entry, immediately after Recording Details, opens the standalone page", async ({ page }) => {
    await openApp(page, { gate: true });
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(1);
    expect(await entries(page)).toEqual(["Recording Details", "Table", "Waveform", "Event Reconstruction", "Calculated Channels", "Analysis", "Compliance", "Calculator"]);
    await expect(page.locator("#mainNavTablePageBtn")).toHaveAttribute("title", "Table");
    await expect(page.locator("#mainNavRecordingDetailsBtn + #mainNavTablePageBtn")).toHaveCount(1);
    await expect(page.locator("#mainNavTableBtn")).toHaveCount(0);

    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await expect(page.locator("#workspaceRow")).toBeHidden();
    await expect(page.locator("#mainNavTablePageBtn")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#mainNavWaveformBtn")).not.toHaveAttribute("aria-current", "page");
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#pageTable")).toBeHidden();
    await expect(page.locator("#mainNavTablePageBtn")).not.toHaveAttribute("aria-current", "page");
  });

  test("main navigation sizes, states, tooltips and workspace width", async ({ page }) => {
    await openApp(page, { gate: true, viewport: { width: 1366, height: 768 } });
    const sidebar = page.locator("#mainSidebarMenu");
    const toggle = page.locator("#mainSidebarToggleBtn");
    const wordmark = page.locator("#mainSidebarMenu .shell-nav-wordmark");
    const waveform = page.locator("#mainNavWaveformBtn");
    const settings = page.locator("#mainNavSettingsBtn");
    const toggleGeometry = () => toggle.evaluate((el) => {
      const icon = [...el.querySelectorAll("svg")].find((svg) => getComputedStyle(svg).display !== "none");
      const buttonRect = el.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      return {
        button: [buttonRect.width, buttonRect.height],
        icon: [iconRect.width, iconRect.height],
        strokes: [...icon.querySelectorAll("[stroke-width]")].map((part) => parseFloat(getComputedStyle(part).strokeWidth)),
        iconColor: getComputedStyle(icon).stroke,
        buttonColor: getComputedStyle(el).color,
      };
    });
    await expect(sidebar).toHaveCSS("width", "60px");
    await expect(wordmark).toBeHidden();
    await expect(page.locator("#globalHeader h1")).toHaveText("Powerwave");
    await expect(toggle).toHaveAttribute("aria-label", "Expand navigation menu");
    const collapsedToggle = await toggleGeometry();
    expect(collapsedToggle.button).toEqual([32, 32]);
    expect(collapsedToggle.icon).toEqual([20, 20]);
    expect(collapsedToggle.strokes).toEqual([1.8, 1.8, 1.8]);
    expect(collapsedToggle.iconColor).toBe(collapsedToggle.buttonColor);
    expect(collapsedToggle.buttonColor).toBe(await waveform.evaluate((el) => getComputedStyle(el).color));
    const toggleHoverBefore = await toggle.evaluate((el) => getComputedStyle(el).backgroundColor);
    await toggle.hover();
    const toggleHoverAfter = await toggle.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(toggleHoverAfter).not.toBe(toggleHoverBefore);
    await page.mouse.move(1000, 100);
    await expect(waveform).toHaveAttribute("title", "Waveform");
    await expect(page.locator("#mainSidebarMenu .shell-nav-label").first()).toHaveCSS("opacity", "0");

    await waveform.click();
    await expect(waveform).toHaveAttribute("aria-current", "page");
    await page.mouse.move(1000, 100);
    await expect(page.locator("#mainSidebarMenu .shell-nav-icon").first()).toHaveCSS("width", "20px");
    await expect(sidebar).toHaveCSS("transition-duration", "0.18s");
    const activeStyle = await waveform.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, indicator: style.borderLeftColor, text: style.color };
    });
    expect(activeStyle.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(activeStyle.indicator).toBe(activeStyle.text);
    const collapsed = await page.evaluate(() => ({
      sidebar: document.getElementById("mainSidebarMenu").getBoundingClientRect().width,
      workAreaLeft: document.getElementById("workArea").getBoundingClientRect().left,
    }));
    expect(collapsed.workAreaLeft).toBe(collapsed.sidebar);

    await toggle.click();
    await expect(sidebar).toHaveCSS("width", "236px");
    await expect(wordmark).toBeVisible();
    await expect(wordmark).toHaveText("Powerwave");
    await expect(toggle).toHaveAttribute("aria-label", "Collapse navigation menu");
    const expandedToggle = await toggleGeometry();
    expect(expandedToggle.button).toEqual([32, 32]);
    expect(expandedToggle.icon).toEqual([20, 20]);
    expect(expandedToggle.strokes).toEqual([1.8, 1.8, 1.8]);
    expect(expandedToggle.iconColor).toBe(expandedToggle.buttonColor);
    expect(expandedToggle.buttonColor).toBe(await page.locator("#mainNavTablePageBtn").evaluate((el) => getComputedStyle(el).color));
    await expect(page.locator("#mainSidebarMenu .shell-nav-label").first()).toHaveCSS("opacity", "1");
    await expect(waveform).toHaveCSS("height", "40px");
    await expect(waveform).toHaveCSS("border-radius", "6px");
    const expanded = await page.evaluate(() => ({
      sidebar: document.getElementById("mainSidebarMenu").getBoundingClientRect().width,
      workAreaLeft: document.getElementById("workArea").getBoundingClientRect().left,
      settingsBottom: document.getElementById("mainNavSettingsBtn").getBoundingClientRect().bottom,
      sidebarBottom: document.getElementById("mainSidebarMenu").getBoundingClientRect().bottom,
    }));
    expect(expanded.workAreaLeft).toBe(expanded.sidebar);
    expect(expanded.settingsBottom).toBeLessThanOrEqual(expanded.sidebarBottom);
    expect(expanded.sidebarBottom - expanded.settingsBottom).toBeLessThan(20);

    const hoverBefore = await page.locator("#mainNavTablePageBtn").evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.locator("#mainNavTablePageBtn").hover();
    const hoverAfter = await page.locator("#mainNavTablePageBtn").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(hoverAfter).not.toBe(hoverBefore);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#mainNavTablePageBtn")).toHaveAttribute("aria-current", "page");
    for (const [navId, pageId] of [
      ["mainNavRecordingDetailsBtn", "pageRecordingDetails"],
      ["mainNavEventReconstructionBtn", "pageEventReconstruction"],
      ["mainNavCalculatedChannelsBtn", "pageCalculatedChannels"],
      ["mainNavAnalysisBtn", "pageAnalysis"],
      ["mainNavComplianceBtn", "pageCompliance"],
      ["mainNavCalculatorBtn", "pageCalculator"],
    ]) {
      await page.locator(`#${navId}`).click();
      await expect(page.locator(`#${navId}`)).toHaveAttribute("aria-current", "page");
      await expect(page.locator(`#${pageId}`)).toBeVisible();
    }

    await page.reload();
    await expect(sidebar).toHaveCSS("width", "236px");
    await page.setViewportSize({ width: 800, height: 768 });
    await expect(sidebar).toHaveCSS("width", "60px");
    await expect(wordmark).toBeHidden();
    await expect(toggle).toBeHidden();
    await expect(page.locator("#mainSidebarMenu .shell-nav-label").first()).toHaveCSS("opacity", "0");
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(sidebar).toHaveCSS("width", "236px");
    await expect(wordmark).toBeVisible();
  });
});

test.describe("standalone page registration, navigation and lifecycle", () => {
  test("Table is its own page: own container, no Waveform toolbar or channel list, and every other page still navigates", async ({ page }) => {
    await openTablePage(page);
    expect(await page.evaluate(() => shell.currentPage)).toBe("table-page");
    // the shared icon hydration treated the Table nav entry like every other one (the same painted-icon state as its neighbour's)
    const icons = await page.evaluate(() => ["mainNavTablePageBtn", "mainNavEventReconstructionBtn"].map((id) => {
      const el = document.querySelector(`#${id} .shell-nav-icon`);
      return { cls: el.className, style: el.getAttribute("style") || "", html: el.innerHTML };
    }));
    expect(icons[0].cls).toBe(icons[1].cls);
    expect(icons[0].style + icons[0].html).not.toBe("");
    expect(icons[1].style + icons[1].html).not.toBe("");

    // no Waveform-specific UI is rendered in (or visible alongside) the Table page
    await expect(page.locator("#wwToolbar")).toBeHidden();
    await expect(page.locator("#pageTable #wwToolbar, #pageTable #channelGroups, #pageTable .channel-row--toggle, #pageTable .ww-chart")).toHaveCount(0);
    for (const id of ["#wwCursorModeBtn", "#wwSplitViewBtn", "#timeModeToggle", "#layoutModeToggle"]) {
      await expect(page.locator(`#pageTable ${id}`)).toHaveCount(0);
    }
    await expect(page.locator("#shellSidebarToggleBtn")).toBeHidden();   // the Waveform "Sources" drawer toggle is not offered

    // every other page can still be entered from here, and each hides the Table page
    for (const [nav, section] of PAGES) {
      await page.locator(nav).click();
      await expect(page.locator(section)).toBeVisible();
      await expect(page.locator("#pageTable")).toBeHidden();
      await expect(page.locator(nav)).toHaveAttribute("aria-current", "page");
      await expect(page.locator("#mainNavTablePageBtn")).not.toHaveAttribute("aria-current", "page");
      await page.locator("#mainNavTablePageBtn").click();
      await expect(page.locator("#pageTable")).toBeVisible();
      await expect(page.locator(section)).toBeHidden();
    }
  });

  test("the page is hidden, never destroyed: its DOM survives navigation away and back", async ({ page }) => {
    await openTablePage(page);
    await addTables(page, 2);
    const marker = await page.evaluate(() => { const el = document.querySelector('.ww-tp-table[data-fixture="1"]'); el.dataset.survived = "yes"; return document.getElementById("pageTable").children.length; });
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator('.ww-tp-table[data-fixture="1"]')).toHaveAttribute("data-survived", "yes");
    expect(await page.evaluate(() => document.getElementById("pageTable").children.length)).toBe(marker);
    expect(await page.evaluate(() => wwTp.entered)).toBe(true);
  });

  test("entering, using and leaving the Table page never changes Waveform, alignment, reference or other analysis state", async ({ page }) => {
    await openApp(page, { gate: true });
    await uploadRecording(page);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    await page.locator('tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="V1"]').click();
    await expect(page.locator(".ww-chart .plotly").first()).toBeVisible();
    await page.locator("#wwCursorModeBtn").click();   // cursors on: a piece of Waveform state the Table must not touch
    const before = await waveformSnapshot(page);
    const beforeSize = await page.evaluate(() => ww.displayed.size);
    expect(beforeSize).toBe(1);

    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await addTables(page, 3);
    // drag the sidebar handle: page-local only
    const handle = await page.locator("#wwTpSplitHandle").boundingBox();
    await page.mouse.move(handle.x + 3, handle.y + 200);
    await page.mouse.down();
    await page.mouse.move(handle.x + 103, handle.y + 200, { steps: 4 });
    await page.mouse.up();
    expect(await waveformSnapshot(page)).toBe(before);   // identical while the Table page is open

    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    await expect(page.locator(".ww-chart .plotly").first()).toBeVisible();
    expect(await waveformSnapshot(page)).toBe(before);   // and identical after switching back
    // S2a: the Table sidebar now holds the same channel rows, so the Waveform's own row is addressed through its own tree.
    await expect(page.locator('#channelGroups tr.channel-row--toggle[data-channel-name="V1"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#wwToolbar")).toBeVisible();   // Waveform's toolbar is restored
  });
});

test.describe("toolbar structure and sidebar boundary", () => {
  test("the workspace toolbar carries only Synchronise, disabled until S5 (S4 moved every other control into each table)", async ({ page }) => {
    // S4 (owner decision, DEC-221 Amendment 5) supersedes the S1 seven-control global toolbar: From / To / Apply / Reset / Go to Time / Export
    // belong to each displayed table (table-s4-toolbar.spec.js); only Synchronise stays at workspace level.
    await openTablePage(page);
    const items = await page.locator("#wwTpToolbar").locator("input, button").evaluateAll((els) => els.map((el) => ({
      id: el.id, tag: el.tagName.toLowerCase(), label: el.getAttribute("aria-label") || el.textContent.trim(), disabled: el.disabled,
    })));
    expect(items).toEqual([{ id: "wwTpSynchroniseBtn", tag: "button", label: "Synchronise", disabled: true }]);
    // a disabled control reads as inactive (not the global accent-coloured disabled button)
    const bg = await page.locator("#wwTpSynchroniseBtn").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgba(0, 0, 0, 0)");
    // compact: a single row, and none of the excluded controls
    const box = await page.locator("#wwTpToolbar").boundingBox();
    expect(box.height).toBeLessThan(60);
    await expect(page.locator("#pageTable select, #pageTable [role=combobox], #pageTable input[type=number]")).toHaveCount(0);
    // none of the superseded global controls, and no table toolbar while no table is displayed
    for (const id of ["wwTpFromInput", "wwTpToInput", "wwTpApplyRangeBtn", "wwTpResetRangeBtn", "wwTpGoToTimeBtn", "wwTpExportBtn"]) await expect(page.locator("#" + id)).toHaveCount(0);
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(0);
    // no clicks do anything
    await page.locator("#wwTpSynchroniseBtn").click({ force: true });
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
  });

  // S2a supersedes S1's "empty boundary" contract: the host now renders the shared channel hierarchy (see
  // table-s2a-shared-sidebar.spec.js). What is still true with no recording loaded is that the host builds no second channel list
  // of its own and shows the shared empty state.
  test("the sidebar host builds no second channel list: with no recording it shows the shared empty state", async ({ page }) => {
    await openTablePage(page);
    const host = page.locator("#wwTpSidebarHost");
    await expect(host).toHaveAttribute("data-integration-boundary", "table-channel-sidebar");
    await expect(host.locator("table, details, summary, input[type=checkbox], .channel-row--toggle, .channel-color-dot")).toHaveCount(0);
    await expect(host).toContainText("No recordings loaded yet");
    // the existing Waveform sidebar and its registry are untouched
    expect(await page.evaluate(() => document.querySelectorAll("#workspaceSidebar").length)).toBe(1);
    await expect(page.locator("#pageTable #workspaceSidebar, #pageTable #channelGroups")).toHaveCount(0);
  });

  test("the empty state shows with no table, and no demonstration data is shipped in the production page", async ({ page }) => {
    await openTablePage(page, { width: 1440, height: 900 });
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toHaveText("No channels selected.");
    await expect(page.locator(".ww-tp-table")).toHaveCount(0);
    await expect(page.locator("#wwTpWorkspace table")).toHaveCount(0);
    await evidence(page, "empty-1440x900");
  });

  test("the sidebar width is resizable with the shared handle and remembered separately from the other pages", async ({ page }) => {
    await openTablePage(page, { width: 1440, height: 900 });
    const before = await page.locator("#wwTpSidebar").boundingBox();
    const handle = await page.locator("#wwTpSplitHandle").boundingBox();
    await page.mouse.move(handle.x + 3, handle.y + 300);
    await page.mouse.down();
    await page.mouse.move(handle.x + 83, handle.y + 300, { steps: 4 });
    await page.mouse.up();
    const after = await page.locator("#wwTpSidebar").boundingBox();
    expect(Math.round(after.width - before.width)).toBe(80);
    const stored = await page.evaluate(() => ({
      table: localStorage.getItem("powerwave.shell.tableSidebarWidth"),
      waveform: localStorage.getItem("powerwave.shell.workspaceSidebarWidth"),
      er: localStorage.getItem("powerwave.shell.eventReconstructionSidebarWidth"),
    }));
    expect(stored.table).toBe(String(Math.round(after.width)));
    expect(stored.waveform).toBeNull();
    expect(stored.er).toBeNull();
  });
});

for (const viewport of VIEWPORTS) {
  test.describe(`adaptive layout at ${viewport.name}`, () => {
    test("zero, one, two, three and four-or-more tables follow the approved height rule", async ({ page }) => {
      await openTablePage(page, viewport);

      // 0 tables: empty state, nothing to size
      let m = await measure(page);
      expect(m.emptyDisplay).not.toBe("none");
      expect(m.tables).toHaveLength(0);
      record(viewport, 0, m);

      // 1 table: fills the available content height; no outer scrolling needed (unless the minimum applies)
      await addTables(page, 1);
      m = await measure(page);
      expect(m.emptyDisplay).toBe("none");
      record(viewport, 1, m);
      const oneExpected = Math.max(MIN_TABLE_HEIGHT, m.contentHeight);
      expect(m.tables[0].height).toBeCloseTo(oneExpected, 0);
      expect(m.tables[0].width).toBeCloseTo(m.contentWidth, 0);
      if (m.contentHeight >= MIN_TABLE_HEIGHT) expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight + 1);
      await evidence(page, `one-${viewport.name}`);

      // 2 tables: equal division of the available height, gap accounted for
      await addTables(page, 1);
      m = await measure(page);
      record(viewport, 2, m);
      const half = (m.contentHeight - GAP) / 2;
      const twoExpected = Math.max(MIN_TABLE_HEIGHT, half);
      expect(m.tables).toHaveLength(2);
      expect(m.tables[0].height).toBeCloseTo(twoExpected, 0);
      expect(m.tables[1].height).toBeCloseTo(twoExpected, 0);
      expect(m.tables[1].top - m.tables[0].bottom).toBeCloseTo(GAP, 0);
      if (half >= MIN_TABLE_HEIGHT) {
        // under normal viewport conditions the two tables exactly fill the workspace: no outer scrolling
        expect(m.tables[0].height + GAP + m.tables[1].height).toBeCloseTo(m.contentHeight, 0);
        expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight + 1);
      } else {
        // constrained viewport: minimum usable height wins and the OUTER container scrolls instead of crushing the tables
        expect(m.tables[0].height).toBeCloseTo(MIN_TABLE_HEIGHT, 0);
        expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);
      }
      await evidence(page, `two-${viewport.name}`);

      // 3 and 4+ tables: about half the workspace each, stacked vertically, outer workspace scrolls
      for (const count of [3, 4, 6]) {
        await removeTables(page);
        await addTables(page, count);
        m = await measure(page);
        expect(m.tables).toHaveLength(count);
        record(viewport, count, m);
        const expected = Math.max(MIN_TABLE_HEIGHT, (m.contentHeight - GAP) / 2);
        for (const t of m.tables) {
          expect(t.height).toBeCloseTo(expected, 0);
          expect(t.height).toBeGreaterThanOrEqual(MIN_TABLE_HEIGHT - 0.5);
          expect(t.left).toBeCloseTo(m.tables[0].left, 0);        // one column: never horizontal
          expect(t.width).toBeCloseTo(m.contentWidth, 0);
        }
        for (let i = 1; i < count; i++) expect(m.tables[i].top).toBeGreaterThan(m.tables[i - 1].top);
        expect(m.overflowY).toBe("auto");
        expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);   // outer vertical scrolling enabled
        expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth); // and no outer horizontal scrolling
        expect(m.docScrollWidth).toBeLessThanOrEqual(m.innerWidth);
        if (count === 3) {
          // owner-UAT evidence: three tables at the top, then the outer workspace scrolled to its end (toolbar and sidebar stay put)
          await evidence(page, `three-or-more-${viewport.name}`);
          await page.evaluate(() => { const ws = document.getElementById("wwTpWorkspace"); ws.scrollTop = ws.scrollHeight; });
          await evidence(page, `three-or-more-${viewport.name}-scrolled`);
          await page.evaluate(() => { document.getElementById("wwTpWorkspace").scrollTop = 0; });
        }
      }
    });
  });
}

test.describe("scrolling and resizing", () => {
  test("each table scrolls on its own; the toolbar and sidebar stay put while the workspace scrolls", async ({ page }) => {
    await openTablePage(page, { width: 1440, height: 900 });
    await addTables(page, 3);
    const info = await page.evaluate(() => {
      const tables = Array.from(document.querySelectorAll(".ww-tp-table-scroll"));
      return tables.map((el) => ({ canY: el.scrollHeight > el.clientHeight, canX: el.scrollWidth > el.clientWidth, oy: getComputedStyle(el).overflowY, ox: getComputedStyle(el).overflowX }));
    });
    for (const t of info) { expect(t.canY).toBe(true); expect(t.canX).toBe(true); expect(t.oy).toBe("auto"); expect(t.ox).toBe("auto"); }

    // scroll table 0 internally: the others and the workspace do not move
    const moved = await page.evaluate(() => {
      const scrolls = Array.from(document.querySelectorAll(".ww-tp-table-scroll"));
      scrolls[0].scrollTop = 300; scrolls[0].scrollLeft = 500;
      return { first: [scrolls[0].scrollTop, scrolls[0].scrollLeft], others: scrolls.slice(1).map((s) => [s.scrollTop, s.scrollLeft]), workspace: document.getElementById("wwTpWorkspace").scrollTop };
    });
    expect(moved.first[0]).toBeGreaterThan(0);
    expect(moved.first[1]).toBeGreaterThan(0);
    expect(moved.others).toEqual([[0, 0], [0, 0]]);
    expect(moved.workspace).toBe(0);

    // scroll the OUTER workspace: the toolbar and sidebar rectangles are unchanged, and table 0's own scroll is kept
    const before = await measure(page);
    const after = await page.evaluate(() => {
      const ws = document.getElementById("wwTpWorkspace");
      ws.scrollTop = ws.scrollHeight;
      return { scrollTop: ws.scrollTop, inner: document.querySelector(".ww-tp-table-scroll").scrollTop };
    });
    expect(after.scrollTop).toBeGreaterThan(0);
    expect(after.inner).toBe(300);
    const scrolled = await measure(page);
    expect(scrolled.toolbar).toEqual(before.toolbar);
    expect(scrolled.sidebar).toEqual(before.sidebar);
    expect(scrolled.tables[0].top).toBeLessThan(before.tables[0].top);   // the tables did move
    // a real wheel gesture over a table scrolls that table (real input, not scrollTop writes)
    await page.evaluate(() => { document.getElementById("wwTpWorkspace").scrollTop = 0; });
    const box = await page.locator(".ww-tp-table-scroll").nth(1).boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => document.querySelectorAll(".ww-tp-table-scroll")[1].scrollTop)).toBeGreaterThan(0);
  });

  test("resizing the window recalculates table heights, and the page never overflows horizontally", async ({ page }) => {
    await openTablePage(page, { width: 1440, height: 900 });
    await addTables(page, 2);
    const tall = await measure(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    const short = await measure(page);
    expect(short.tables[0].height).toBeLessThan(tall.tables[0].height);
    expect(short.tables[0].height).toBeCloseTo((short.contentHeight - GAP) / 2, 0);
    expect(short.tables[1].height).toBeCloseTo(short.tables[0].height, 0);
    expect(short.docScrollWidth).toBeLessThanOrEqual(short.innerWidth);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const taller = await measure(page);
    expect(taller.tables[0].height).toBeGreaterThan(tall.tables[0].height);
    expect(taller.tables[0].height).toBeCloseTo((taller.contentHeight - GAP) / 2, 0);
  });

  test("changing the number of tables recalculates automatically, including back to the empty state", async ({ page }) => {
    await openTablePage(page, { width: 1440, height: 900 });
    await addTables(page, 1);
    const one = await measure(page);
    await addTables(page, 1);
    const two = await measure(page);
    expect(two.tables[0].height).toBeLessThan(one.tables[0].height);
    await page.evaluate(() => document.querySelector('.ww-tp-table[data-fixture="1"]').remove());
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "1");
    const backToOne = await measure(page);
    expect(backToOne.tables[0].height).toBeCloseTo(one.tables[0].height, 0);
    await removeTables(page);
    expect((await measure(page)).emptyDisplay).not.toBe("none");
  });

  test("resizing the sidebar keeps the tables inside the remaining width: no outer horizontal overflow, internal scroll intact", async ({ page }) => {
    await openTablePage(page, { width: 1366, height: 768 });
    await addTables(page, 2, { rows: 40, cols: 80 });   // content far wider than the table box
    for (const dx of [160, -240]) {
      const handle = await page.locator("#wwTpSplitHandle").boundingBox();
      await page.mouse.move(handle.x + 3, handle.y + 200);
      await page.mouse.down();
      await page.mouse.move(handle.x + 3 + dx, handle.y + 200, { steps: 5 });
      await page.mouse.up();
      const m = await measure(page);
      const main = await page.locator("#wwTpMain").boundingBox();
      expect(m.workspace.width).toBeCloseTo(main.width, 0);                       // the workspace keeps the whole remaining width
      for (const t of m.tables) expect(t.width).toBeCloseTo(m.contentWidth, 0);   // tables track it
      expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth);
      expect(m.docScrollWidth).toBeLessThanOrEqual(m.innerWidth);
      const innerScrolls = await page.evaluate(() => Array.from(document.querySelectorAll(".ww-tp-table-scroll")).map((el) => el.scrollWidth > el.clientWidth));
      expect(innerScrolls).toEqual([true, true]);
    }
  });

  test("a very wide table scrolls inside its own box and never widens the page", async ({ page }) => {
    await openTablePage(page, { width: 1366, height: 768 });
    await addTables(page, 1, { rows: 5, cols: 400 });
    const m = await measure(page);
    expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth);
    expect(m.docScrollWidth).toBeLessThanOrEqual(m.innerWidth);
    expect(m.tables[0].width).toBeCloseTo(m.contentWidth, 0);
  });
});

test.describe("asset loading", () => {
  test("both Table assets load with 200, in the right order, with no console errors or failed requests", async ({ page }) => {
    const problems = [];
    const responses = {};
    page.on("console", (msg) => { if (msg.type() === "error") problems.push(`console: ${msg.text()}`); });
    page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    page.on("requestfailed", (request) => problems.push(`requestfailed: ${request.url()}`));
    page.on("response", (response) => { const url = response.url(); if (/table-page\.(js|css)$/.test(url)) responses[path.basename(url)] = response.status(); });
    await openTablePage(page);
    await addTables(page, 3);
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavTablePageBtn").click();
    expect(responses).toEqual({ "table-page.css": 200, "table-page.js": 200 });
    expect(problems).toEqual([]);

    // script order: table-page.js is a classic script AFTER the large inline script that declares the shared shell helpers
    const order = await page.evaluate(() => {
      const scripts = Array.from(document.scripts);
      const tableIdx = scripts.findIndex((s) => /table-page\.js$/.test(s.src));
      const inlineIdx = scripts.findIndex((s) => !s.src && s.textContent.includes("function shellSetCurrentPage"));
      const sheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.getAttribute("href"));
      return { tableIdx, inlineIdx, type: scripts[tableIdx] && scripts[tableIdx].type, sheets, tpDefined: typeof wwTpOnPageEntered };
    });
    expect(order.inlineIdx).toBeGreaterThanOrEqual(0);
    expect(order.tableIdx).toBeGreaterThan(order.inlineIdx);
    expect(order.type).toBe("");   // classic script, not a module
    // The integrated application also loads the Calculated Channels editor stylesheets; the requirement here is the Table page's own sheets and their order.
    expect(order.sheets.filter((href) => !/^calculated-channels-/.test(href))).toEqual(["theme.css", "table-page.css"]);
    expect(order.tpDefined).toBe("function");
    // the stylesheet really applied (not just fetched)
    expect(await page.locator("#wwTpWorkspace").evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
  });

  test("the shipped asset set serves the page with no 404s (Dockerfile COPY set, served standalone)", async ({ page, baseURL }) => {
    // Serve ONLY what frontend/Dockerfile copies into the image (not the whole frontend/ directory) and load the page.
    const root = path.resolve(__dirname, "..", "frontend");
    const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
    const copied = Array.from(dockerfile.matchAll(/^COPY\s+(\S+)\s+\/usr\/share\/nginx\/html\/(\S+)\s*$/gm)).map((m) => ({ src: m[1], dest: m[2] }));
    // A rule may also name several sources or glob patterns and copy them into the web root (`COPY a-*.js b-*.css /usr/share/nginx/html/`, the Calculated
    // Channels rule): every file in frontend/ matching a pattern is copied under its own name.
    for (const m of dockerfile.matchAll(/^COPY\s+(.+?)\s+\/usr\/share\/nginx\/html\/\s*$/gm)) {
      for (const pattern of m[1].split(/\s+/)) {
        const rx = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
        for (const name of fs.readdirSync(root)) if (rx.test(name) && fs.statSync(path.join(root, name)).isFile()) copied.push({ src: name, dest: name });
      }
    }
    const dests = new Set(copied.map((c) => c.dest.replace(/\/$/, "")));
    expect(dests.has("table-page.js")).toBe(true);
    expect(dests.has("table-page.css")).toBe(true);
    const mime = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml" };
    const missing = [];
    // Same origin as the normal run (secure context, allowed by the backend CORS list), but every request is answered from the
    // Dockerfile COPY set only, so anything the image would not contain 404s here.
    await page.route(`${baseURL}/**`, async (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\//, "")) || "index.html";
      const topLevel = rel.split("/")[0];
      const shipped = dests.has(rel) || dests.has(topLevel);
      const file = path.join(root, rel);
      if (!shipped || !fs.existsSync(file) || !fs.statSync(file).isFile()) { missing.push(rel); return route.fulfill({ status: 404, body: "" }); }
      if (rel === "config.js") return route.fulfill({ contentType: "application/javascript", body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };` });
      return route.fulfill({ status: 200, contentType: mime[path.extname(rel)] || "application/octet-stream", body: fs.readFileSync(file) });
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/index.html");
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await addTables(page, 2);
    expect((await measure(page)).tables).toHaveLength(2);
    expect(missing.filter((rel) => !/favicon|\.map$/.test(rel))).toEqual([]);
    expect(errors).toEqual([]);
  });
});
