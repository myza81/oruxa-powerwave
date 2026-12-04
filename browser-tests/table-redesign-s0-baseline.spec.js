// Table Page Redesign, Slice S0 -- browser characterisation of the surfaces the redesign must not disturb.
//
// These assertions record CURRENT, approved behaviour (docs/project-memory/TABLE_PAGE_REDESIGN_S0_2026-12-04.md,
// section 6, and owner decision D10: the Waveform channel sidebar is the approved reference and is protected).
// They assert nothing about the proposed standalone Table page. Hierarchy, search, Expand/Collapse, Show all /
// Hide all and expansion state are already pinned by hierarchical-channel-grouping*.spec.js; this file adds
// only the pieces S2a (shared sidebar adaptation) could silently change:
//   * the analog row anatomy and the Phase / Cur A / Cur B columns that the Table sidebar will drop,
//   * what a click on a channel row means for Waveform state,
//   * the "Reference" recording badge, and the independent Table / Split View state beside the sidebar,
//   * Split View's nearest-row cursor synchronisation and click-to-move behaviour.
const { test, expect } = require("./support/test");
const { routeConfig } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];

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

async function load(page, items) {
  await routeConfig(page);
  await page.goto("/index.html");
  for (const item of items) await upload(page, item);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
}

const ONE = [{ station: "STN_A", trigger: "10:05:00.500000", file: "only" }];
const TWO = [
  { station: "STN_A", trigger: "10:05:00.500000", file: "first" },
  { station: "STN_B", trigger: "10:05:00.600000", file: "second" },
];

const recording = (page, index = 0) => page.locator("#channelGroups details.source-recording").nth(index);
const group = (rec, key) => rec.locator(`:scope > .source-recording-body > details[data-subgroup="${key}"]`);
const row = (rec, name) => rec.locator(`tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="${name}"]`);

test.describe("Waveform sidebar baseline (protected by D10)", () => {
  test("analog rows keep their anatomy: colour dot, name with unit, Phase, Cur A, Cur B; digital rows are name-only", async ({ page }) => {
    await load(page, ONE);
    const rec = recording(page);
    const voltage = group(rec, "Voltage");

    // group header: label, count, one Show all / Hide all button
    await expect(voltage.locator(":scope > summary .ww-hcg-label")).toHaveText("Voltage");
    await expect(voltage.locator(":scope > summary .ww-hcg-count")).toHaveText("(2)");
    await expect(voltage.locator(":scope > summary .group-toggle-btn")).toHaveCount(1);

    // column heads: the Channel label is visually hidden (the group heading says it); the others are painted
    const heads = await voltage.locator("table.channels thead th").evaluateAll((ths) => ths.map((th) => ({
      text: th.textContent.trim(), cls: th.className,
      hiddenLabel: !!th.querySelector(".ww-visually-hidden-label"),
    })));
    expect(heads).toEqual([
      { text: "Channel", cls: "", hiddenLabel: true },
      { text: "Phase", cls: "", hiddenLabel: false },
      { text: "Cur A", cls: "cur-value-col", hiddenLabel: false },
      { text: "Cur B", cls: "cur-value-col", hiddenLabel: false },
    ]);

    // row anatomy
    const v1 = row(rec, "V1");
    await expect(v1).toHaveAttribute("role", "button");
    await expect(v1).toHaveAttribute("aria-pressed", "false");
    await expect(v1).toHaveClass(/channel-row--hidden/);
    await expect(v1.locator("td")).toHaveCount(4);
    await expect(v1.locator("td").nth(0).locator(".channel-color-dot")).toHaveCount(1);
    await expect(v1.locator("td").nth(0).locator(".channel-name-text")).toHaveText("V1 (kV)");
    await expect(v1.locator("td").nth(1)).toHaveText("A");
    await expect(v1.locator("td").nth(2)).toHaveClass("cur-value-col");
    await expect(v1.locator("td").nth(2).locator(".cur-value--a")).toHaveText("—");
    await expect(v1.locator("td").nth(3).locator(".cur-value--b")).toHaveText("—");

    // digital rows: a single Channel column and no column head
    const digital = rec.locator('details[data-group="digital"]');
    await expect(digital.locator("table.channels thead")).toHaveCount(0);
    const digitalRow = digital.locator('tr.channel-row--toggle[data-channel-kind="digital"]').first();
    await expect(digitalRow.locator("td")).toHaveCount(1);
  });

  test("a channel row click activates the channel for Waveform (ww.displayed) and the dot is the trace colour", async ({ page }) => {
    await load(page, ONE);
    const rec = recording(page);
    const sid = await rec.getAttribute("data-source-id");
    const v1 = row(rec, "V1");
    expect(await page.evaluate(() => ww.displayed.size)).toBe(0);

    await v1.click();
    await expect(v1).toHaveAttribute("aria-pressed", "true");
    await expect(v1).not.toHaveClass(/channel-row--hidden/);
    expect(await page.evaluate((id) => Array.from(ww.displayed.keys()).every((k) => k.includes(id)) && ww.displayed.size === 1, sid)).toBe(true);
    await expect(page.locator(".ww-chart .plotly").first()).toBeVisible();

    const sameColour = await page.evaluate(([id, name]) => {
      const dot = document.querySelector(`tr[data-source-id="${id}"][data-channel-name="${name}"] .channel-color-dot`);
      const probe = document.createElement("span");
      probe.style.background = wwColorForChannel(id, name);
      document.body.appendChild(probe);
      const expected = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return getComputedStyle(dot).backgroundColor === expected;
    }, [sid, "V1"]);
    expect(sameColour).toBe(true);

    await v1.click();
    await expect(v1).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => ww.displayed.size)).toBe(0);
  });

  test("Cur A / Cur B cells follow the cursor state of the channel's own Time Group", async ({ page }) => {
    await load(page, ONE);
    const rec = recording(page);
    const v1 = row(rec, "V1");
    const a = v1.locator(".cur-value--a");
    const b = v1.locator(".cur-value--b");
    await v1.click();
    await expect(a).toHaveText("—");
    await expect(page.locator(".ww-chart .plotly").first()).toBeVisible();   // the channel's own fetch has rendered

    await page.locator("#wwCursorModeBtn").click();                      // A/B cursors on
    await expect(a).not.toHaveText("—");
    await expect(b).not.toHaveText("—");
    expect(Number.isFinite(parseFloat(await a.textContent()))).toBe(true);
    // a channel that is not displayed never shows a value, even with cursors on
    await expect(row(rec, "V2").locator(".cur-value--a")).toHaveText("—");

    await page.locator("#wwCursorModeBtn").click();                      // off again
    await expect(a).toHaveText("—");
    await expect(b).toHaveText("—");
  });

  test("the Reference recording badge and alignment badge sit in the recording header", async ({ page }) => {
    await load(page, TWO);
    const badges = await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups details.source-recording")).map((d) => ({
      id: d.dataset.sourceId,
      badge: (d.querySelector(":scope > summary .source-recording-sync-badge") || {}).textContent || null,
      isReference: !!d.querySelector(":scope > summary .source-recording-sync-badge--reference"),
    })));
    expect(badges).toHaveLength(2);
    expect(badges.filter((x) => x.isReference).map((x) => x.badge)).toEqual(["Reference"]);
    const other = badges.find((x) => !x.isReference);
    expect(other.badge).toMatch(/^[+-]\d+\.\d{3} ms$/);       // timestamp placement relative to the group origin
    expect(Math.abs(parseFloat(other.badge))).toBeCloseTo(100, 3);   // second recording starts 100 ms after the first
  });

  test("the PU reference badge is absent unless a reference status exists, and never replaces the channel name", async ({ page }) => {
    await load(page, ONE);
    const rec = recording(page);
    await expect(rec.locator(".ww-pu-reference-status")).toHaveCount(0);
    await expect(row(rec, "V1").locator(".channel-name-text")).toHaveText("V1 (kV)");
  });
});

test.describe("Independent Table and Split View state beside the sidebar", () => {
  test("Canonical Table View selection is independent of Waveform's displayed channels (DEC-079)", async ({ page }) => {
    await load(page, TWO);
    const rec0 = recording(page, 0);
    await row(rec0, "V1").click();
    const before = await page.evaluate(() => ({ displayed: Array.from(ww.displayed.keys()), table: wwTable.sourceId }));
    await page.locator("#mainNavTableBtn").click();
    await expect(page.locator("#viewTable")).toBeVisible();
    await expect(page.locator("#viewTable table").first()).toBeVisible();
    const select = page.locator("#viewTable select").first();
    const options = await select.locator("option").count();
    expect(options).toBeGreaterThanOrEqual(2);
    await select.selectOption({ index: options - 1 });
    const after = await page.evaluate(() => ({ displayed: Array.from(ww.displayed.keys()), table: wwTable.sourceId }));
    expect(after.displayed).toEqual(before.displayed);               // Waveform plotted set untouched by Table's own source selection
    expect(after.table).not.toBe(before.table);                       // while the Table's own selection moved
  });

  test("Split View: table shows Time plus displayed channels only; the cursor row is the nearest sample; a row click moves the cursor", async ({ page }) => {
    await load(page, ONE);
    const rec = recording(page);
    const sid = await rec.getAttribute("data-source-id");
    await row(rec, "V1").click();
    await row(rec, "I1").click();
    await page.locator("#wwCursorModeBtn").click();
    await page.locator("#wwSplitViewBtn").click();
    const section = page.locator("#wwSplitTablePane .ww-split-event-section").first();
    await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();

    // columns: Time + exactly the displayed channels, in canonical order
    const heads = await section.locator("thead th").allTextContents();
    expect(heads).toHaveLength(3);
    expect(heads[0]).toMatch(/^Time/);
    expect(heads[1]).toContain("V1");
    expect(heads[2]).toContain("I1");

    // exactly one highlighted row and it is the row nearest the cursor, by native time
    const cursorRow = section.locator("tbody tr.ww-split-cursor-row");
    await expect(cursorRow).toHaveCount(1);
    const check = () => page.evaluate((id) => {
      const cursor = wwSplitNativeCursorTimeForSource(id);
      const times = Array.from(document.querySelectorAll("#wwSplitTablePane .ww-split-event-section tbody tr")).map((tr) => parseFloat(tr.dataset.nativeTime));
      const nearest = times.reduce((best, t) => (Math.abs(t - cursor) < Math.abs(best - cursor) ? t : best), times[0]);
      const highlighted = parseFloat(document.querySelector("#wwSplitTablePane tr.ww-split-cursor-row").dataset.nativeTime);
      return { cursor, nearest, highlighted };
    }, sid);
    const first = await check();
    expect(first.highlighted).toBe(first.nearest);

    // clicking another row moves the waveform cursor there, and the highlight follows
    const target = section.locator("tbody tr.ww-split-row-clickable").nth(120);
    const targetTime = parseFloat(await target.getAttribute("data-native-time"));
    await target.click();
    await expect.poll(async () => (await check()).highlighted).toBe(targetTime);
    const moved = await check();
    expect(moved.nearest).toBe(targetTime);
    expect(moved.highlighted).toBe(moved.nearest);
  });
});
