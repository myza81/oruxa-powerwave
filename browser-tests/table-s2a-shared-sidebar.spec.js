// Table Page Redesign, Slice S2a -- the shared channel hierarchy in the Table context, and the Table page's use of the
// application's responsive sidebar drawer.
//
// What is under test (owner direction for S2a):
//   * Table-context rendering: the Waveform sidebar's own hierarchy, grouping, order, names, units, colour dots, search and
//     Expand / Collapse, WITHOUT Phase / Cur A / Cur B, the recording Reference / placement-offset badge, PU reference status and
//     cursor badges (decision O-11);
//   * context isolation: Waveform stays the default renderer, the Table context is opt-in and never leaks, the two sidebars share no
//     id, listener or selection state, and a Table-side interaction cannot change Waveform state;
//   * the responsive drawer on both sides of the 900 px breakpoint (DEC-031), reusing the Waveform / Event Reconstruction mechanism.
//
// It asserts NOTHING about production Table column activation, data retrieval or tables: those are S2b and later, and do not
// exist yet. Where a selection is needed to prove the interaction plumbing, a TEST-LOCAL adapter fixture is installed through the
// public wwTsbSetSelectionAdapter() contract (the production adapter in S2a is the null object: nothing is ever active).
//
// FIXTURES: synthetic COMTRADE recordings (not CSV) uploaded through Recording Details, as the other sidebar specs do.
// Evidence screenshots are written only when TABLE_S2A_EVIDENCE_DIR is set (so a normal run leaves the tree clean).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const EVIDENCE_DIR = process.env.TABLE_S2A_EVIDENCE_DIR || "";

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];
const TWO = [
  { station: "STN_A", trigger: "10:05:00.500000", file: "first" },
  { station: "STN_B", trigger: "10:05:00.600000", file: "second" },
];
const THIRD = { station: "STN_A", trigger: "10:07:00.100000", file: "third" };

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}

async function upload(page, { station, trigger, file }) {
  const { cfg, dat } = syntheticComtrade({
    station, date: "06/03/2026", startClock: trigger, triggerClock: trigger, rateHz: 1000, durationS: 0.2,
    channels: CHANNELS, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

async function open(page, items = TWO, viewport = null) {
  if (viewport) await page.setViewportSize(viewport);
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const item of items) await upload(page, item);
}

const gotoTable = async (page) => {
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
};
const gotoWaveform = async (page) => {
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
};

// The recording hierarchy of either sidebar as plain data, so the two can be compared structurally.
function treeShape(page, rootSelector) {
  return page.evaluate((root) => {
    const rootEl = document.querySelector(root);
    const text = (el) => (el ? el.textContent.trim() : "");
    return Array.from(rootEl.querySelectorAll("details.ww-hcg-group--date")).map((dateEl) => ({
      date: text(dateEl.querySelector(":scope > summary .ww-hcg-label")),
      stations: Array.from(dateEl.querySelectorAll(":scope > .ww-hcg-body > details.ww-hcg-group--station")).map((stationEl) => ({
        station: text(stationEl.querySelector(":scope > summary .ww-hcg-label")),
        recordings: Array.from(stationEl.querySelectorAll(":scope > .ww-hcg-body > details.source-recording")).map((rec) => ({
          sourceId: rec.dataset.sourceId,
          clock: text(rec.querySelector(".source-recording-name")),
          title: rec.querySelector(":scope > summary").title,
          groups: Array.from(rec.querySelectorAll(":scope > .source-recording-body > details")).map((group) => ({
            label: text(group.querySelector(":scope > summary .ww-hcg-label")),
            count: text(group.querySelector(":scope > summary .ww-hcg-count")),
            channels: Array.from(group.querySelectorAll("tr.channel-row--toggle")).map((tr) => ({
              kind: tr.dataset.channelKind,
              name: tr.dataset.channelName,
              text: text(tr.querySelector(".channel-name-text")),
              dot: tr.querySelector(".channel-color-dot").getAttribute("style") || "",
            })),
          })),
        })),
      })),
    }));
  }, rootSelector);
}

// A test-local selection adapter (the contract S2b implements). Everything it was asked to do is kept on window.__tsb.
async function installFixtureAdapter(page, { asynchronous = false, throwing = false } = {}) {
  await page.evaluate(({ asynchronous, throwing }) => {
    const active = new Set();
    const listeners = new Set();
    window.__tsb = { calls: [], active };
    window.__tsbTotals = window.__tsbTotals || { subscribes: 0, unsubscribes: 0 };
    const key = (kind, sourceId, name) => `${kind}|${sourceId}|${name}`;
    const apply = (changes) => {
      for (const c of changes) {
        if (c.active) active.add(key(c.kind, c.sourceId, c.channelName)); else active.delete(key(c.kind, c.sourceId, c.channelName));
      }
      listeners.forEach((listener) => listener());
    };
    wwTsbSetSelectionAdapter({
      isActive: (kind, sourceId, name) => active.has(key(kind, sourceId, name)),
      setActive(changes) {
        window.__tsb.calls.push(changes.map((c) => ({ ...c })));
        if (throwing) throw new Error("fixture adapter failure");
        if (asynchronous) return new Promise((resolve) => setTimeout(() => { apply(changes); resolve(); }, 50));
        apply(changes);
        return undefined;
      },
      subscribe(listener) { window.__tsbTotals.subscribes++; listeners.add(listener); return () => { window.__tsbTotals.unsubscribes++; listeners.delete(listener); }; },
    });
  }, { asynchronous, throwing });
}

const tableRow = (page, name, sourceIndex = 0) =>
  page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);

async function snapshotWaveform(page) {
  return page.evaluate(() => ({
    html: document.getElementById("channelsPanel").innerHTML,
    displayed: Array.from(ww.displayed.keys()),
    digital: Array.from(ww.digitalDisplayed.keys()),
    pressed: document.querySelectorAll("#channelGroups [aria-pressed='true']").length,
    referenceIds: Array.from(ww.referenceSourceIds),
  }));
}

async function shot(page, locator, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await locator.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

// ---------------------------------------------------------------------------------------------------------------------
test.describe("Table-context rendering (decision O-11)", () => {
  test("the Table sidebar is the Waveform hierarchy: same grouping, order, names, units, colour dots and trigger identity", async ({ page }) => {
    await open(page);
    await gotoWaveform(page);
    const waveform = await treeShape(page, "#channelGroups");
    await gotoTable(page);
    const table = await treeShape(page, "#wwTpChannelGroups");

    expect(waveform.length).toBeGreaterThan(0);
    // Event date > Substation > Recording > quantity group > channel: structurally identical, including the recording's
    // trigger title (the authoritative timestamp identity) and each channel's display text and colour.
    expect(table).toEqual(waveform);
    const names = table.flatMap((d) => d.stations.flatMap((s) => s.recordings.flatMap((r) => r.groups.flatMap((g) => g.channels.map((c) => c.text)))));
    expect(names).toContain("V1 (kV)");
    expect(names).toContain("I1 (A)");
    expect(names).toContain("DIG00");
    expect(table[0].stations.length).toBe(2);   // two substations of the one event date
    for (const recording of table.flatMap((d) => d.stations.flatMap((s) => s.recordings))) expect(recording.title).toMatch(/Trigger 2026-03-06 10:0\d:\d\d/);
  });

  test("only the approved Waveform-specific elements are omitted: Phase, Cur A, Cur B, Reference / placement badge, PU status, cursor badges", async ({ page }) => {
    await open(page);
    await gotoWaveform(page);
    // In the Waveform the two recordings share a time group, so one is the Reference and the other shows a placement offset or none.
    const waveformSnapshot = await snapshotWaveform(page);
    expect(waveformSnapshot.referenceIds.length).toBeGreaterThan(0);
    await expect(page.locator("#channelGroups .source-recording-sync-badge--reference")).toHaveCount(waveformSnapshot.referenceIds.length);
    await expect(page.locator("#channelGroups table.channels thead th", { hasText: "Phase" }).first()).toBeVisible();
    await expect(page.locator("#channelGroups th.cur-value-col").first()).toBeVisible();
    await expect(page.locator("#channelGroups .digital-cur-badges").first()).toBeAttached();

    await gotoTable(page);
    const scope = page.locator("#wwTpChannelGroups");
    await expect(scope.locator("details.source-recording")).toHaveCount(2);
    for (const gone of [".source-recording-sync-badge", ".ww-pu-reference-status", "th.cur-value-col", "td.cur-value-col", ".digital-cur-badges", "input[type=checkbox]"]) {
      await expect(scope.locator(gone), gone).toHaveCount(0);
    }
    // the only analog column is Channel (its label is read aloud, not painted, exactly as in the Waveform)
    const heads = await scope.locator("details[data-subgroup='Voltage'] table.channels thead th, details[data-subgroup='Voltage'] table.channels").evaluateAll(
      (els) => els.map((el) => (el.tagName === "TABLE" ? `table:${el.querySelectorAll("th").length}:${el.getAttribute("aria-label") || ""}` : el.textContent.trim())));
    expect(heads.join("|")).not.toMatch(/Phase|Cur A|Cur B/);
    // retained: recording trigger, group headers with counts, Show all / Hide all, colour dots, Expand / Collapse, search
    await expect(scope.locator("summary .ww-hcg-count").first()).toBeVisible();
    await expect(scope.locator(".group-toggle-btn").first()).toBeVisible();
    expect(await scope.locator(".channel-color-dot").count()).toBe(await page.locator("#channelGroups .channel-color-dot").count());
    await expect(page.locator("#wwTpSidebar [data-hcg-expand='all']")).toBeVisible();
    await expect(page.locator("#wwTpChannelSearch")).toBeVisible();
    // the same Waveform rendering is untouched by the Table render
    expect((await snapshotWaveform(page)).html).toBe(waveformSnapshot.html);

    await shot(page, page.locator("#wwTpSidebar"), "table-context-sidebar.png");
    await gotoWaveform(page);
    await shot(page, page.locator("#workspaceSidebar"), "waveform-sidebar-reference.png");
  });

  test("the empty workspace shows the shared empty state, and the tree appears when a recording arrives while the page is open", async ({ page }) => {
    await open(page, []);
    await gotoTable(page);
    await expect(page.locator("#wwTpSidebarHost")).toContainText("No recordings loaded yet");
    await expect(page.locator("#wwTpRecordingsCountBadge")).toHaveText("(0)");
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await upload(page, TWO[0]);
    await gotoTable(page);
    await expect(page.locator("#wwTpRecordingsCountBadge")).toHaveText("(1)");
    await expect(page.locator("#wwTpChannelGroups details.source-recording")).toHaveCount(1);
  });

  test("search and Expand / Collapse work inside the Table sidebar and never touch the Waveform sidebar", async ({ page }) => {
    await open(page);
    await gotoWaveform(page);
    const waveformBefore = (await snapshotWaveform(page)).html;
    await gotoTable(page);
    const rows = page.locator("#wwTpChannelGroups tr[data-search]");
    const total = await rows.count();
    expect(total).toBe(2 * (CHANNELS.length + 1));

    await page.locator("#wwTpChannelSearch").fill("v1");
    await expect(page.locator("#wwTpChannelSearchCount")).toHaveText(`2 of ${total} channels`);
    expect(await page.locator("#wwTpChannelGroups tr[data-search]:not([hidden])").count()).toBe(2);
    await page.locator("#wwTpChannelSearch").fill("zzz-no-match");
    await expect(page.locator("#wwTpChannelSearchEmpty")).toBeVisible();
    // Phase is not shown in the Table, so it must not make a row match: "a" would hit every phase-A channel otherwise
    await page.locator("#wwTpChannelSearch").fill("phase");
    await expect(page.locator("#wwTpChannelSearchCount")).toHaveText(`0 of ${total} channels`);
    await page.locator("#wwTpChannelSearch").fill("");
    await expect(page.locator("#wwTpChannelSearchCount")).toHaveText("");
    expect(await page.locator("#wwTpChannelGroups tr[data-search][hidden]").count()).toBe(0);

    await page.locator("#wwTpSidebar [data-hcg-expand='none']").click();
    expect(await page.locator("#wwTpChannelGroups details.ww-hcg-group[open], #wwTpChannelGroups details.source-recording[open]").count()).toBe(0);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    expect(await page.locator("#wwTpChannelGroups details.ww-hcg-group:not([open]), #wwTpChannelGroups details.source-recording:not([open])").count()).toBe(0);

    expect((await snapshotWaveform(page)).html).toBe(waveformBefore);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
test.describe("context isolation", () => {
  test("Waveform stays the default rendering context; the Table context is opt-in, never leaks and cannot nest", async ({ page }) => {
    await open(page);
    await gotoTable(page);
    const result = await page.evaluate(() => {
      const out = {};
      out.initial = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM && wwSidebarContext.id === "waveform";
      out.frozen = Object.isFrozen(WW_SIDEBAR_CONTEXT_WAVEFORM) && Object.isFrozen(WW_TSB_CONTEXT);
      out.insideId = wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => wwSidebarContext.id);
      out.afterRender = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      try { wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => { throw new Error("boom"); }); } catch (error) { out.thrown = error.message; }
      out.afterThrow = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      try { wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => 0)); } catch (error) { out.nested = error.message; }
      out.afterNested = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      return out;
    });
    expect(result).toEqual({
      initial: true, frozen: true, insideId: "table", afterRender: true, thrown: "boom", afterThrow: true,
      nested: "A sidebar rendering context is already active", afterNested: true,
    });
  });

  test("no duplicate document ids, and the Table sidebar's ids are its own", async ({ page }) => {
    await open(page);
    await gotoTable(page);
    await gotoWaveform(page);
    await gotoTable(page);
    const ids = await page.evaluate(() => {
      const seen = new Map();
      for (const el of document.querySelectorAll("[id]")) seen.set(el.id, (seen.get(el.id) || 0) + 1);
      return { duplicates: Array.from(seen).filter(([, n]) => n > 1).map(([id]) => id), table: Array.from(document.querySelectorAll("#pageTable [id]")).map((el) => el.id) };
    });
    // The Calculator page's two diagram arrow defs already share ids (pre-existing, unrelated); nothing of the sidebars may.
    expect(ids.duplicates.filter((id) => !/^wwCalc(Line)?Arrow$/.test(id))).toEqual([]);
    for (const id of ["wwTpChannelsPanel", "wwTpChannelSearch", "wwTpChannelSearchCount", "wwTpChannelGroups", "wwTpChannelSearchEmpty"]) expect(ids.table).toContain(id);
    expect(ids.table.filter((id) => /^(channelSearch|channelGroups|channelsPanel|channelSearchCount|channelSearchEmpty)$/.test(id))).toEqual([]);
    await expect(page.locator("#pageTable #workspaceSidebar, #pageTable #channelGroups, #pageTable #channelsPanel")).toHaveCount(0);
  });

  test("a Table-side selection goes only to the adapter: Waveform selection, sidebar and legend are unchanged", async ({ page }) => {
    await open(page);
    await gotoWaveform(page);
    const before = await snapshotWaveform(page);
    await gotoTable(page);
    // the null object (the sidebar's own fallback; S2b replaced it as the production default, so it is installed explicitly here):
    // nothing is active and a click changes nothing
    await page.evaluate(() => wwTsbSetSelectionAdapter(null));
    await tableRow(page, "V1").click();
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "false");
    expect((await snapshotWaveform(page)).html).toBe(before.html);

    await installFixtureAdapter(page);
    const v1 = tableRow(page, "V1");
    await expect(v1).toHaveAttribute("aria-pressed", "false");
    await expect(v1).toHaveAttribute("aria-label", "Show V1 column");
    await v1.click();
    await expect(v1).toHaveAttribute("aria-pressed", "true");
    await expect(v1).not.toHaveClass(/channel-row--hidden/);
    const calls = await page.evaluate(() => window.__tsb.calls);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([{ kind: "analog", sourceId: expect.any(String), channelName: "V1", active: true }]);

    // keyboard activation on the row, and a digital row
    await v1.focus();
    await page.keyboard.press("Enter");
    await expect(v1).toHaveAttribute("aria-pressed", "false");
    await page.locator("#wwTpChannelGroups details.source-recording").first().locator("details.channel-group > summary").click();
    await tableRow(page, "DIG00").click();
    await expect(tableRow(page, "DIG00")).toHaveAttribute("aria-pressed", "true");
    expect((await page.evaluate(() => window.__tsb.calls.map((c) => c.map((x) => `${x.kind}:${x.channelName}:${x.active}`).join(","))))).toEqual(
      ["analog:V1:true", "analog:V1:false", "digital:DIG00:true"]);

    const after = await snapshotWaveform(page);
    expect(after.html).toBe(before.html);
    expect(after.displayed).toEqual([]);
    expect(after.digital).toEqual([]);
    expect(after.pressed).toBe(0);
  });

  test("Show all / Hide all is derived from the adapter's state and sends one batch", async ({ page }) => {
    await open(page);
    await gotoTable(page);
    await installFixtureAdapter(page);
    const voltage = page.locator("#wwTpChannelGroups details.source-recording").first().locator("details[data-subgroup='Voltage']");
    const button = voltage.locator(":scope > summary .group-toggle-btn");
    await expect(button).toHaveText("Show all");
    await button.click();
    await expect(button).toHaveText("Hide all");
    await expect(voltage.locator("tr.channel-row--toggle[aria-pressed='true']")).toHaveCount(2);
    // partial state -> "Show all" again, and it adds only the missing one
    await voltage.locator("tr.channel-row--toggle").first().click();
    await expect(button).toHaveText("Show all");
    await button.click();
    const calls = await page.evaluate(() => window.__tsb.calls);
    expect(calls[0]).toHaveLength(2);
    expect(calls[calls.length - 1]).toHaveLength(1);
    // the click on the button must not also toggle the <details>
    await expect(voltage).toHaveAttribute("open", "");
    await button.click();
    await expect(button).toHaveText("Show all");
    expect((await page.evaluate(() => window.__tsb.calls.pop())).every((c) => c.active === false)).toBe(true);
  });

  test("an asynchronous or failing adapter can never leave the tree showing state the adapter does not hold", async ({ page }) => {
    await open(page);
    await gotoTable(page);
    await installFixtureAdapter(page, { asynchronous: true });
    await tableRow(page, "V2").click();
    await expect(tableRow(page, "V2")).toHaveAttribute("aria-pressed", "false");   // not yet applied
    await expect(tableRow(page, "V2")).toHaveAttribute("aria-pressed", "true");     // applied by the adapter, redrawn
    await installFixtureAdapter(page, { throwing: true });
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await tableRow(page, "V1").click();
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "false");
    expect(errors.some((text) => /selection adapter failed/.test(text))).toBe(true);
  });

  test("handlers never stack: navigating and re-rendering leave exactly one call per click", async ({ page }) => {
    await open(page, [TWO[0]]);
    await gotoTable(page);
    await installFixtureAdapter(page);
    for (let i = 0; i < 4; i++) { await gotoWaveform(page); await gotoTable(page); }
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await upload(page, THIRD);
    await gotoTable(page);
    await expect(page.locator("#wwTpChannelGroups details.source-recording")).toHaveCount(2);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await tableRow(page, "V1", 0).click();
    expect(await page.evaluate(() => window.__tsb.calls.length)).toBe(1);
    // the adapter subscription is replaced, not accumulated
    await installFixtureAdapter(page);
    await installFixtureAdapter(page);
    expect(await page.evaluate(() => window.__tsbTotals)).toEqual({ subscribes: 3, unsubscribes: 2 });
    await tableRow(page, "I1", 0).click();
    expect(await page.evaluate(() => window.__tsb.calls.length)).toBe(1);
    // Expand all is one delegated handler: collapsing then expanding once each leaves a consistent tree
    await page.locator("#wwTpSidebar [data-hcg-expand='none']").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    expect(await page.locator("#wwTpChannelGroups details.source-recording:not([open])").count()).toBe(0);
  });

  test("a source update while the Table page is open redraws it and keeps the Waveform sidebar and the two states separate", async ({ page }) => {
    await open(page, [TWO[0]]);
    await gotoTable(page);
    await installFixtureAdapter(page);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await tableRow(page, "V1").click();
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await upload(page, TWO[1]);
    await gotoTable(page);
    await expect(page.locator("#wwTpRecordingsCountBadge")).toHaveText("(2)");
    // the adapter's state survives the redraw (it lives in the adapter, not in the DOM)
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await expect(tableRow(page, "V1", 0).or(tableRow(page, "V1", 1)).first()).toBeAttached();
    expect(await page.locator("#wwTpChannelGroups tr.channel-row--toggle[aria-pressed='true']").count()).toBe(1);
    await gotoWaveform(page);
    expect(await page.locator("#channelGroups tr.channel-row--toggle[aria-pressed='true']").count()).toBe(0);
    expect(await page.locator("#channelGroups details.source-recording").count()).toBe(2);
  });
});

test.describe("failure isolation", () => {
  test("a failing Table sidebar render is logged and never breaks the Waveform's own refresh or leaves the context switched", async ({ page }) => {
    await open(page, [TWO[0]]);
    await gotoTable(page);
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.evaluate(() => {
      const original = window.wwHcgRenderSidebarHtml;
      window.wwHcgRenderSidebarHtml = function (sources) {
        if (wwSidebarContext.id === "table") throw new Error("injected table render failure");
        return original(sources);
      };
    });
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await upload(page, TWO[1]);
    await gotoWaveform(page);
    // the Waveform refreshed normally (both recordings, no error from its own path) ...
    await expect(page.locator("#channelGroups details.source-recording")).toHaveCount(2);
    await expect(page.locator("#wwRecordingsCountBadge")).toHaveText("(2)");
    // ... the Table render is deferred while its page is hidden, so the injected failure fires when the page is opened;
    // it is reported, the page still opens, and the default context was restored
    await gotoTable(page);
    await expect.poll(() => errors.some((text) => /Table sidebar render failed/.test(text))).toBe(true);
    await gotoWaveform(page);
    await expect(page.locator("#channelGroups details.source-recording")).toHaveCount(2);
    expect(await page.evaluate(() => wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const WIDE = { width: 1280, height: 800 };
const BREAKPOINT = 900;

const sidebarBox = (page) => page.locator("#wwTpSidebar").boundingBox();
const pageBox = (page) => page.locator("#pageTable").boundingBox();

// The drawer slides (0.15 s transform transition), so its geometry is polled until it settles rather than read once.
async function expectDrawerClosed(page) {
  await expect.poll(async () => { const [s, h] = [await sidebarBox(page), await pageBox(page)]; return s.x + s.width <= h.x + 1; }).toBe(true);
  await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
  await expect(page.locator("#wwTpSidebarBackdrop")).toBeHidden();
}
async function expectDrawerOpen(page) {
  await expect.poll(async () => {
    const [s, h] = [await sidebarBox(page), await pageBox(page)];
    return s.x >= h.x - 1 && s.x + s.width <= h.x + h.width + 1 && s.width <= 321;
  }).toBe(true);
  await expect(page.locator("#pageTable")).toHaveClass(/shell-sidebar-open/);
  await expect(page.locator("#wwTpSidebarBackdrop")).toBeVisible();
}

test.describe("responsive sidebar (DEC-031, 900 px breakpoint)", () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 901, height: 800 }]) {
    test(`at ${viewport.width} px the sidebar is the page's own column and there is no drawer`, async ({ page }) => {
      await open(page, TWO, viewport);
      await gotoTable(page);
      const sidebar = await sidebarBox(page);
      const host = await pageBox(page);
      expect(sidebar.x).toBeCloseTo(host.x, 0);
      expect(sidebar.width).toBeGreaterThan(200);
      await expect(page.locator("#shellSidebarToggleBtn")).toBeHidden();
      await expect(page.locator("#wwTpSidebarBackdrop")).toBeHidden();
      await expect(page.locator("#wwTpSplitHandle")).toBeVisible();
      // the S1 adaptive workspace still fills what is left of the row
      const main = await page.locator("#wwTpMain").boundingBox();
      expect(main.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width - 1);
      expect(Math.abs(main.x + main.width - (host.x + host.width))).toBeLessThanOrEqual(1);
      await expect(page.locator("#wwTpChannelGroups details.source-recording").first()).toBeVisible();
    });
  }

  for (const viewport of [{ width: 900, height: 800 }, { width: 899, height: 800 }, { width: 640, height: 800 }, { width: 400, height: 800 }]) {
    test(`at ${viewport.width} px the sidebar is a drawer opened by the Sources button, and closes without touching the selection`, async ({ page }) => {
      await open(page, TWO, viewport);
      await gotoTable(page);
      await installFixtureAdapter(page);
      await expectDrawerClosed(page);
      await expect(page.locator("#shellSidebarToggleBtn")).toBeVisible();
      await expect(page.locator("#wwTpSplitHandle")).toBeHidden();
      // the workspace now has the whole row
      const host = await pageBox(page);
      const main = await page.locator("#wwTpMain").boundingBox();
      expect(main.x).toBeCloseTo(host.x, 0);
      expect(main.width).toBeCloseTo(host.width, 0);

      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerOpen(page);
      await expect(page.locator("#wwTpChannelGroups details.source-recording").first()).toBeVisible();
      await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
      await tableRow(page, "V1").click();
      await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
      if (viewport.width === 900) await shot(page, page.locator("#pageTable"), "table-drawer-open-900.png");
      if (viewport.width === 400) await shot(page, page.locator("#pageTable"), "table-drawer-open-400.png");

      // the backdrop closes it; the selection is exactly as left
      await page.locator("#wwTpSidebarBackdrop").click({ position: { x: Math.min(viewport.width - 80, 380), y: 300 } });
      await expectDrawerClosed(page);
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerOpen(page);
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerClosed(page);
      await page.locator("#shellSidebarToggleBtn").click();
      expect(await page.evaluate(() => Array.from(window.__tsb.active))).toHaveLength(1);
      await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("the Sources button opens the sidebar of the page being shown, and a drawer never survives leaving its page", async ({ page }) => {
    await open(page, TWO, { width: 800, height: 800 });
    await gotoTable(page);
    await page.locator("#shellSidebarToggleBtn").click();
    await expectDrawerOpen(page);

    await gotoWaveform(page);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    await page.locator("#shellSidebarToggleBtn").click();
    await expect(page.locator("#workspaceRow")).toHaveClass(/shell-sidebar-open/);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    await page.locator("#shellSidebarToggleBtn").click();
    await expect(page.locator("#workspaceRow")).not.toHaveClass(/shell-sidebar-open/);

    await page.evaluate(() => shellSetCurrentPage("event-reconstruction"));
    await page.locator("#shellSidebarToggleBtn").click();
    await expect(page.locator("#pageEventReconstruction")).toHaveClass(/shell-sidebar-open/);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    await expect(page.locator("#workspaceRow")).not.toHaveClass(/shell-sidebar-open/);

    // back on the Table page the drawer is closed (not stale-open), and the button is the Table's
    await gotoTable(page);
    await expectDrawerClosed(page);
    await page.locator("#shellSidebarToggleBtn").click();
    await expectDrawerOpen(page);
    await expect(page.locator("#pageEventReconstruction")).not.toHaveClass(/shell-sidebar-open/);

    // a page without a drawer does not offer the button
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await expect(page.locator("#shellSidebarToggleBtn")).toBeHidden();
  });

  test("repeated navigation and resizing across the breakpoint leave no stale overlay and no unreachable sidebar", async ({ page }) => {
    await open(page, TWO, { width: 1280, height: 800 });
    await gotoTable(page);
    await expect(page.locator("#wwTpSidebar")).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await page.setViewportSize({ width: 800, height: 800 });
      await expectDrawerClosed(page);
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerOpen(page);
      // widen while open: the overlay state is dropped and the sidebar is a normal column again
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
      await expect(page.locator("#wwTpSidebarBackdrop")).toBeHidden();
      const sidebar = await sidebarBox(page);
      const host = await pageBox(page);
      expect(sidebar.x).toBeCloseTo(host.x, 0);
      // narrowing again does not re-open anything
      await page.setViewportSize({ width: 800, height: 800 });
      await expectDrawerClosed(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoWaveform(page);
      await gotoTable(page);
    }
    // a dragged desktop width is restored after a visit to the drawer layout, and the drawer ignores it
    await page.evaluate(() => wwTp.sidebarSplit.setWidth(420));
    await page.setViewportSize({ width: 800, height: 800 });
    await page.locator("#shellSidebarToggleBtn").click();
    expect((await sidebarBox(page)).width).toBeLessThanOrEqual(321);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => Math.round((await sidebarBox(page)).width)).toBe(420);
  });

  test("the adaptive workspace layout is unchanged by the sidebar: drawer open or closed, one and two tables", async ({ page }) => {
    await open(page, TWO, { width: 800, height: 800 });
    await gotoTable(page);
    await page.evaluate(() => {
      const workspace = document.getElementById("wwTpWorkspace");
      for (let t = 0; t < 2; t++) {
        const section = document.createElement("section");
        section.className = "ww-tp-table";
        section.innerHTML = '<div class="ww-tp-table-scroll"><table><tbody><tr><td>fixture</td></tr></tbody></table></div>';
        workspace.appendChild(section);
      }
    });
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "2");
    const heights = async () => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > .ww-tp-table")).map((el) => Math.round(el.getBoundingClientRect().height)));
    const closed = await heights();
    expect(Math.abs(closed[0] - closed[1])).toBeLessThanOrEqual(1);
    await page.locator("#shellSidebarToggleBtn").click();
    await expectDrawerOpen(page);
    expect(await heights()).toEqual(closed);      // an overlay: it does not reflow the tables
    await page.locator("#wwTpSidebarBackdrop").click({ position: { x: 500, y: 300 } });
    expect(await heights()).toEqual(closed);
    await expect(page.locator("#pageTable")).toHaveJSProperty("scrollWidth", (await pageBox(page)).width);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
test.describe("asset", () => {
  test("table-sidebar.js loads with 200 after table-page.js, with no console error", async ({ page }) => {
    const responses = {};
    const errors = [];
    page.on("response", (response) => { const url = response.url(); if (/table-(page|sidebar)\.js$/.test(url)) responses[path.basename(url)] = response.status(); });
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(String(error)));
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    await expect.poll(() => responses).toEqual({ "table-page.js": 200, "table-sidebar.js": 200 });
    const order = await page.evaluate(() => Array.from(document.scripts).map((s) => s.src).filter((s) => /table-(page|sidebar)\.js$/.test(s)).map((s) => s.split("/").pop()));
    expect(order).toEqual(["table-page.js", "table-sidebar.js"]);
    expect(errors).toEqual([]);
  });
});
