// Hierarchical Channel Grouping, Slice 1: Event date > Substation > Recording (> Channel) in the Recording
// Details list and the Waveform Available Channels list. Presentation only -- identities, selection and
// drag-and-drop paths are asserted unchanged. Recordings are synthetic COMTRADE records with chosen
// station / date / trigger clock; the grouping is computed from the Trigger Recording Details shows.
const { test, expect } = require("./support/test");
const { routeConfig } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const fs = require("fs");
const path = require("path");

const SCREENSHOTS = path.join(__dirname, "..", "docs", "project-memory", "evidence", "hierarchical-channel-grouping-s1");

function channels(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: i === 0 ? "VA" : `CH${String(i).padStart(2, "0")}`, unit: i === 0 ? "V" : "A",
    phase: i === 0 ? "A" : "", amplitude: 100, frequencyHz: 50,
  }));
}

// `date` is the COMTRADE dd/mm/yyyy string; `trigger` an "HH:MM:SS.ffffff" clock.
async function uploadRecording(page, { station, date, trigger, file, channelCount = 4 }) {
  const { cfg, dat } = syntheticComtrade({
    station, date, startClock: trigger, triggerClock: trigger, rateHz: 1000, durationS: 0.2, channels: channels(channelCount),
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

const INVENTORY = [
  { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_0306_1000" },
  { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_0306_1005_x" },
  { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_0306_1005_y" },
  { station: "STN_A", date: "05/03/2026", trigger: "23:59:59.999000", file: "a_0305_2359" },
  { station: "STN_B", date: "05/03/2026", trigger: "00:00:00.001000", file: "b_0305_0000" },
];

async function loadInventory(page, items = INVENTORY, channelCount = 4) {
  await routeConfig(page);
  await page.goto("/index.html");
  for (const item of items) await uploadRecording(page, { ...item, channelCount });
}

// The tree as text: [date, [station, [recording labels]]]
const rdTree = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#wwRdRecordingList > details")).map((d) => [
  d.querySelector(":scope > summary .ww-hcg-label").textContent,
  Array.from(d.querySelectorAll(":scope > .ww-hcg-body > details")).map((st) => [
    st.querySelector(":scope > summary .ww-hcg-label").textContent,
    Array.from(st.querySelectorAll(".ww-rd-recording-item")).map((i) => i.querySelector(".ww-rd-recording-item-name").textContent +
      (i.querySelector(".ww-hcg-file") ? " | " + i.querySelector(".ww-hcg-file").textContent : "")),
  ]),
]));

const openAll = (page, root) => page.evaluate((sel) => {
  for (const d of document.querySelectorAll(sel + " details")) d.open = true;
}, root);

test("pure model: ordering, grouping, fallbacks, fractions and the default-open rule", async ({ page }) => {
  await page.goto("/index.html");
  const result = await page.evaluate(() => {
    const mk = (id, station, trigger, file) => ({
      source_id: id, station_name: station, trigger_time: trigger, trigger_time_utc: trigger ? trigger + "+08:00" : null,
      start_time: trigger, time_basis: "source_timezone", original_filenames: [file + ".cfg", file + ".dat"],
    });
    const sources = [
      mk("a1", "Zeta", "2026-03-06T10:00:00.123456", "z1"),
      mk("a2", "alpha 10", "2026-03-06T10:00:00.9999", "p10"),
      mk("a3", "alpha 9", "2026-03-06T10:00:00.5", "p9"),
      mk("a4", "Zeta", "2026-03-05T23:59:59.9995", "z2"),
      mk("a5", "Zeta", "2026-03-06T10:00:00.123456", "z1"),   // same trigger AND same file name as a1
      mk("a6", "", "2026-03-06T08:00:00", "nostation"),
      mk("a7", "Zeta", null, "notrigger"),
      mk("a8", "Zeta", "2026-03-06T10:00:00.123999", "z3"),   // same displayed HH:mm:ss.SSS as a1, different file
    ];
    const h = wwHcgBuildHierarchy(sources);
    return h.map((d) => ({
      date: d.label, open: d.defaultOpen, count: d.count,
      stations: d.stations.map((s) => ({
        name: s.label, open: s.defaultOpen,
        recs: s.recordings.map((r) => ({ id: r.sourceId, label: wwHcgRecordingLabel(r).clock, extra: wwHcgRecordingLabel(r).extra, open: r.defaultOpen })),
      })),
    }));
  });
  expect(result.map((d) => d.date)).toEqual(["2026-03-06", "2026-03-05", "Unknown event date"]);
  // a date with exactly one substation is a singleton parent (open); the latest date is always open
  expect(result.map((d) => d.open)).toEqual([true, true, true]);
  const d6 = result[0];
  // alphabetical, numeric-aware, unnamed last; the name is never altered
  expect(d6.stations.map((s) => s.name)).toEqual(["alpha 9", "alpha 10", "Zeta", "Unknown substation"]);
  // a substation with one recording is open; the one with three recordings starts collapsed
  expect(d6.stations.map((s) => s.open)).toEqual([true, true, false, true]);
  // latest Trigger first; fraction truncated (never rounded) to milliseconds
  const zeta = d6.stations.find((s) => s.name === "Zeta");
  expect(zeta.recs.map((r) => r.label)).toEqual(["10:00:00.123", "10:00:00.123", "10:00:00.123"]);
  // identical displayed times stay separate rows and show the file name; identical file names get an ordinal
  expect(zeta.recs.map((r) => r.extra)).toEqual(["z3.cfg", "z1.cfg #1", "z1.cfg #2"]);
  expect(new Set(zeta.recs.map((r) => r.id))).toEqual(new Set(["a1", "a5", "a8"]));
  // a lone recording in a lone station is open
  expect(result[1].stations.map((s) => [s.name, s.open])).toEqual([["Zeta", true]]);
  const unknown = result[2];
  expect(unknown.stations[0].recs[0]).toMatchObject({ id: "a7", label: "No trigger time", extra: "notrigger.cfg", open: true });
  // the 23:59:59.9995 trigger stays on its own calendar date (no rollover into the next day)
  expect(result[1].stations[0].recs[0].label).toBe("23:59:59.999");
});

test("Recording Details: hierarchy, order, default state, selection and removal control", async ({ page }) => {
  await loadInventory(page);
  const ids = await page.evaluate(() => (wwRdState.sources || []).map((s) => s.source_id));
  expect(new Set(ids).size).toBe(5);

  // Latest date open; the older date (two stations => siblings) collapsed, its stations each hold one recording.
  expect(await page.evaluate(() => Array.from(document.querySelectorAll("#wwRdRecordingList > details")).map((d) => d.open))).toEqual([true, false]);
  await openAll(page, "#wwRdRecordingList");
  expect(await rdTree(page)).toEqual([
    ["2026-03-06", [
      ["STN_A", ["10:05:00.500 | a_0306_1005_x.cfg", "10:05:00.500 | a_0306_1005_y.cfg"]],
      ["STN_B", ["10:00:00.250"]],
    ]],
    ["2026-03-05", [
      ["STN_A", ["23:59:59.999"]],
      ["STN_B", ["00:00:00.001"]],
    ]],
  ]);
  // full precision and the file stay available in the tooltip; the internal identity is the source id
  const item = page.locator("#wwRdRecordingList .ww-rd-recording-item").nth(2);
  await expect(item).toHaveAttribute("title", /Trigger 2026-03-06 10:00:00\.250000[\s\S]*File b_0306_1000\.cfg/);
  await expect(item).toHaveAttribute("data-source-id", /.+/);

  // selecting still works, keeps the groups open, and shows the same recording in Recording Info
  const sid = await item.getAttribute("data-source-id");
  await item.click();
  await expect(page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sid}"]`)).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => wwRdState.selectedSourceId)).toBe(sid);
  await expect(page.locator("#wwRdDetailsBody")).toContainText("STN_B");
  await expect(page.locator("#wwRdRecordingList > details").first()).toHaveJSProperty("open", true);
  await expect(item.locator(".ww-rd-recording-item-remove")).toHaveCount(1);
});

test("Recording Details: user expansion survives re-render; search shows parents and clearing restores", async ({ page }) => {
  await loadInventory(page);
  const dateAt = (i) => page.locator("#wwRdRecordingList > details").nth(i);
  // collapse the (open) latest date, expand the older one by hand
  await dateAt(0).locator(":scope > summary").click();
  await dateAt(1).locator(":scope > summary").click();
  await expect(dateAt(0)).toHaveJSProperty("open", false);
  await expect(dateAt(1)).toHaveJSProperty("open", true);
  await page.evaluate(() => wwRdRenderBrowser());
  await expect(dateAt(0)).toHaveJSProperty("open", false);
  await expect(dateAt(1)).toHaveJSProperty("open", true);

  // search: matching recording appears under its parents, both forced open; others disappear
  await page.locator("#wwRdSearch").fill("a_0306_1005_y");
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(1);
  expect((await rdTree(page))[0][0]).toBe("2026-03-06");
  await expect(dateAt(0)).toHaveJSProperty("open", true);
  await expect(page.locator("#wwRdRecordingList > details > .ww-hcg-body > details").first()).toHaveJSProperty("open", true);
  await page.locator("#wwRdSearch").fill("no such recording");
  await expect(page.locator("#wwRdRecordingList")).toContainText("No recordings match your search.");
  await page.locator("#wwRdSearch").fill("");
  // the previous hierarchy state is back
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(5);
  await expect(dateAt(0)).toHaveJSProperty("open", false);
  await expect(dateAt(1)).toHaveJSProperty("open", true);
});

test("Waveform Available Channels: hierarchy, default state, search, selection and identity", async ({ page }) => {
  await loadInventory(page);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  const tree = () => page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups > details")).map((d) => [
    d.querySelector(":scope > summary .ww-hcg-label").textContent, d.open,
    Array.from(d.querySelectorAll(":scope > .ww-hcg-body > details")).map((st) => [
      st.querySelector(":scope > summary .ww-hcg-label").textContent,
      Array.from(st.querySelectorAll(":scope > .ww-hcg-body > details.source-recording")).map((r) => [
        r.querySelector(":scope > summary .source-recording-name").textContent, r.open, r.dataset.sourceId]),
    ]),
  ]));
  const before = await tree();
  expect(before.map((d) => [d[0], d[1]])).toEqual([["2026-03-06", true], ["2026-03-05", false]]);
  expect(before[0][2].map((s) => s[0])).toEqual(["STN_A", "STN_B"]);
  // every recording is present exactly once, keyed by its source id
  const allIds = before.flatMap((d) => d[2].flatMap((s) => s[1].map((r) => r[2])));
  expect(new Set(allIds).size).toBe(5);
  expect(new Set(allIds)).toEqual(new Set(await page.evaluate(() => wwRdState.sources.map((s) => s.source_id))));
  // STN_B / 06 Mar holds one recording: open; the two STN_A recordings share a substation: collapsed
  expect(before[0][2][1][1][0][1]).toBe(true);
  expect(before[0][2][0][1].map((r) => r[1])).toEqual([false, false]);

  // expand one STN_A recording and select a channel: unchanged selection mechanism and identities
  const target = before[0][2][0][1][0][2];
  // STN_A (06 Mar) holds two recordings, so it starts collapsed: open it first
  await page.locator("#channelGroups > details").first().locator(":scope > .ww-hcg-body > details").first().locator(":scope > summary").click();
  await page.locator(`#channelGroups details.source-recording[data-source-id="${target}"] > summary`).click();
  const row = page.locator(`#channelGroups tr.channel-row--toggle[data-source-id="${target}"][data-channel-name="VA"]`);
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate((id) => Array.from(ww.displayed.keys()).every((k) => k.includes(id)) && ww.displayed.size === 1, target)).toBe(true);

  // search: matching channels are reachable through their parents; non-matching levels are hidden
  const search = page.locator("#channelSearch");
  await search.fill("ch03");
  const visibleRows = await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups tr[data-search]:not([hidden])")).length);
  expect(visibleRows).toBe(5);
  const visibleHeaders = await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups .ww-hcg-summary"))
    .filter((s) => s.offsetParent !== null).length);
  expect(visibleHeaders).toBe(2 + 4 + 5); // 2 dates + 4 substations + 5 recordings, every parent of a match shown
  await search.fill("ch03_no_match");
  await expect(page.locator("#channelSearchEmpty")).toBeVisible();
  expect(await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups .ww-hcg-summary")).filter((s) => s.offsetParent !== null).length)).toBe(0);
  // clearing restores the state from before the search (not a generic default)
  await search.fill("");
  const afterClear = await tree();
  expect(afterClear[0][2][0][1][0][1]).toBe(true); // the recording the engineer opened is still open
  expect(afterClear[0][2][0][1][1][1]).toBe(false); // its untouched sibling is still collapsed
  expect(afterClear.map((d) => d[1])).toEqual([true, false]);
  expect(await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups details.ww-hcg-group--station")).map((d) => d.open)))
    .toEqual([true, true, true, true]);
});

// ---- Sticky headers ---------------------------------------------------------------------------
// For a channel row scrolled into the middle of the list, the headers painted at the three stacked
// positions below the (sticky) search row must be exactly that row's recording, substation and date.
async function stickyOwners(page, rowSelector) {
  return page.evaluate((selector) => {
    const scroller = document.getElementById("workspaceSidebar");
    const row = document.querySelector(selector);
    row.scrollIntoView({ block: "center" });
    const rect = scroller.getBoundingClientRect();
    const search = document.querySelector("#channelsPanel .ww-hcg-sticky-top").getBoundingClientRect();
    const x = rect.left + rect.width / 2 + 10;
    const rowH = parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.7;
    const out = [];
    for (let level = 0; level < 3; level++) {
      const y = search.bottom + rowH * level + rowH / 2;
      const summary = document.elementFromPoint(x, y)?.closest("summary.ww-hcg-summary");
      out.push(summary ? { level: summary.parentElement.dataset.hcgLevel, owns: summary.parentElement.contains(row) } : null);
    }
    const rowRect = row.getBoundingClientRect();
    return { out, rowBelowStack: rowRect.top >= search.bottom + rowH * 3 - 1, scrollTop: scroller.scrollTop };
  }, rowSelector);
}

test("Waveform sticky headers: the right date, substation and recording stay above their channels", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 600 });
  await loadInventory(page, [
    { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_x" },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100000", file: "a_y" },
    { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_x" },
    { station: "STN_A", date: "05/03/2026", trigger: "11:00:00.000000", file: "a_z" },
  ], 40);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await page.locator("#channelGroups details.ww-hcg-group").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  await page.locator("#channelGroups details.source-recording").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  const ids = await page.evaluate(() => wwRdState.sources.map((s) => [s.source_id, s.station_name, s.trigger_time]));
  // scroll to channels deep inside every recording, i.e. across recording, substation and date boundaries
  for (const [sid] of ids) {
    for (const name of ["CH05", "CH20", "CH38"]) {
      const result = await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${sid}"][data-channel-name="${name}"]`);
      expect(result.out.map((o) => o && o.level)).toEqual(["date", "station", "recording"]);
      expect(result.out.every((o) => o && o.owns)).toBe(true);
      expect(result.rowBelowStack).toBe(true);
    }
  }
  // expand/collapse controls work while stuck: collapse the stuck recording from its sticky header
  const sid = ids[0][0];
  await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${sid}"][data-channel-name="CH20"]`);
  const recSummary = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"] > summary`);
  await recSummary.click();
  await expect(page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`)).toHaveJSProperty("open", false);
  await recSummary.click();
  await expect(page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`)).toHaveJSProperty("open", true);
  // the sticky search row stays reachable while scrolled
  await page.evaluate(() => document.getElementById("workspaceSidebar").scrollTo(0, 5000));
  await expect(page.locator("#channelSearch")).toBeInViewport();
  // a channel can still be selected from deep in a scrolled list
  const row = page.locator(`#channelGroups tr.channel-row--toggle[data-source-id="${ids[2][0]}"][data-channel-name="CH20"]`);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
});

// ---- Evidence screenshots (light/dark, sticky transitions, reduced height) ---------------------
test("evidence screenshots: Recording Details and Waveform hierarchy, sticky transitions", async ({ page }) => {
  test.setTimeout(150_000);
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
  await page.setViewportSize({ width: 1366, height: 700 });
  await loadInventory(page, [
    { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_x" },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100000", file: "a_y" },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100500", file: "a_y2" },
    { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_x" },
    { station: "STN_A", date: "05/03/2026", trigger: "11:00:00.000000", file: "a_z" },
    { station: "STN_C", date: "05/03/2026", trigger: "12:00:00.000000", file: "c_z" },
  ], 40);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await openAll(page, "#wwRdRecordingList");
    await page.locator("#wwRdRecordingList .ww-rd-recording-item").nth(1).click();
    await page.screenshot({ path: path.join(SCREENSHOTS, `recording-details-${theme}.png`) });
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    await page.locator("#channelGroups details").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
    await page.evaluate(() => { document.getElementById("workspaceSidebar").scrollTop = 0; });
    await page.locator("#workspaceSidebar").screenshot({ path: path.join(SCREENSHOTS, `waveform-top-${theme}.png`) });
    // inside a recording's channels
    const recs = await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups details.source-recording")).map((d) => d.dataset.sourceId));
    await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${recs[0]}"][data-channel-name="CH20"]`);
    await page.locator("#workspaceSidebar").screenshot({ path: path.join(SCREENSHOTS, `waveform-sticky-within-recording-${theme}.png`) });
    if (theme === "light") {
      // transitions: bottom of recording 1 -> top of recording 2 (same substation) -> next substation -> next date
      const hops = [["recording", recs[0], recs[1]], ["substation", recs[2], recs[3]], ["date", recs[3], recs[4]]];
      for (const [name, last, next] of hops) {
        await page.evaluate(({ last, next }) => {
          const sc = document.getElementById("workspaceSidebar");
          const nextEl = document.querySelector(`#channelGroups details.source-recording[data-source-id="${next}"]`);
          const lastRows = document.querySelectorAll(`#channelGroups tr.channel-row--toggle[data-source-id="${last}"]`);
          const target = lastRows[lastRows.length - 3];
          // put the 3rd last channel of the previous recording in the middle: the next recording's header is scrolling in
          target.scrollIntoView({ block: "center" });
          sc.scrollTop += 90;
        }, { last, next });
        await page.locator("#workspaceSidebar").screenshot({ path: path.join(SCREENSHOTS, `waveform-transition-${name}-light.png`) });
      }
    }
  }
  // reduced viewport height
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  const recs2 = await page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups details.source-recording")).map((d) => d.dataset.sourceId));
  await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${recs2[1]}"][data-channel-name="CH20"]`);
  await page.screenshot({ path: path.join(SCREENSHOTS, "waveform-reduced-height-light.png") });
});

// ---- Date rollover, timestamp interpretation, performance --------------------------------------
test("date rollover: a known-basis Trigger is grouped by the display-timezone date Recording Details shows", async ({ page }) => {
  await page.goto("/index.html");
  const r = await page.evaluate(() => {
    const utc = { source_id: "u", station_name: "S", time_basis: "verified_utc", original_filenames: ["u.cfg"],
      trigger_time: "2026-03-05T20:30:00.125", trigger_time_utc: "2026-03-05T20:30:00.125Z", start_time: null };
    const h = wwHcgBuildHierarchy([utc]);
    return { zone: wwDisplayTimezone(), date: h[0].label, clock: wwHcgTrigger(utc).clock, shown: wwFormatSourceTimestamp(utc, "trigger_time") };
  });
  // 20:30 UTC on 5 Mar is 04:30 on 6 Mar in Asia/Kuala_Lumpur -- the same value the Trigger row shows
  expect(r.zone).toBe("Asia/Kuala_Lumpur");
  expect(r.shown).toBe("2026-03-06 04:30:00.125");
  expect(r.date).toBe("2026-03-06");
  expect(r.clock).toBe("04:30:00.125");
});

test("timestamp interpretation: the recording keeps its identity, selection and state; the hierarchy is refreshed", async ({ page }) => {
  test.setTimeout(120_000);
  const { clockFixture } = require("./support/ben5k_clock");
  const { setTimeReference } = require("./support/timestamp_modal");
  await loadInventory(page, [
    { station: "KTBR", date: "16/10/2026", trigger: "18:03:14.537467", file: "ktbr" },
    { station: "KTBR", date: "15/10/2026", trigger: "08:00:00.000000", file: "ktbr_old" },
  ]);
  const known = await page.evaluate(() => wwRdState.sources.map((s) => s.source_id));
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFormatSelect").selectOption("ben");
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "GPTH.ben", mimeType: "application/octet-stream", buffer: clockFixture() });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(3);
  const sid = await page.evaluate((k) => wwRdState.sources.map((s) => s.source_id).find((id) => !k.includes(id)), known);
  const item = page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sid}"]`);
  const dateOf = () => page.evaluate((id) => document.querySelector(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`)
    .closest("details.ww-hcg-group--date").dataset.expandKey, sid);
  await item.click();
  await expect(item).toHaveAttribute("aria-selected", "true");
  // a group the engineer collapsed by hand stays collapsed across the interpretation
  const other = page.locator("#wwRdRecordingList > details", { hasText: "2026-10-15" });
  await other.locator(":scope > summary").click();
  const openBefore = await other.evaluate((d) => d.open);
  const keyBefore = await dateOf();
  const labelBefore = await item.locator(".ww-rd-recording-item-name").textContent();
  const unrelatedBefore = await page.locator("#wwRdRecordingList > details", { hasText: "2026-10-15" }).evaluate((d) => d.outerHTML);

  await setTimeReference(page, sid, "480");
  const itemAfter = page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sid}"]`);
  await expect(itemAfter).toHaveCount(1);
  await expect(itemAfter).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => wwRdState.selectedSourceId)).toBe(sid);
  // UTC+08:00 is the display timezone, so the effective Trigger date equals the raw one, before and after (the rollover
  // case is in timestamp-display-standardisation.spec.js)
  expect(await dateOf()).toBe(keyBefore);
  expect(await itemAfter.locator(".ww-rd-recording-item-name").textContent()).toBe(labelBefore);
  expect(await page.locator("#wwRdRecordingList .ww-rd-recording-item").count()).toBe(3);
  expect(await other.evaluate((d) => d.open)).toBe(openBefore);
  expect(await page.locator("#wwRdRecordingList > details", { hasText: "2026-10-15" }).evaluate((d) => d.outerHTML)).toBe(unrelatedBefore);
  // the Waveform sidebar carries the same recording under the same source id, exactly once
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`)).toHaveCount(1);
});

test("performance observation: 60 recordings x 48 channels", async ({ page }) => {
  test.setTimeout(420_000);
  await routeConfig(page);
  await page.goto("/index.html");
  const stations = ["STN_A", "STN_B", "STN_C", "STN_D", "STN_E", "STN_F"];
  for (let i = 0; i < 60; i++) {
    const day = 1 + (i % 5);
    await uploadRecording(page, {
      station: stations[i % stations.length], date: `0${day}/03/2026`, file: `perf_${i}`, channelCount: 48,
      trigger: `${String(8 + (i % 10)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00.${String(100 + i).padStart(3, "0")}000`,
    });
  }
  const timings = await page.evaluate(async () => {
    const t = (fn) => { const a = performance.now(); fn(); return Math.round((performance.now() - a) * 10) / 10; };
    const rd = [t(() => wwRdRenderBrowser()), t(() => wwRdRenderBrowser()), t(() => wwRdRenderBrowser())];
    const model = t(() => wwHcgBuildHierarchy(wwRdState.sources));
    const sources = wwRdState.sources;
    const sidebar = [];
    for (let i = 0; i < 3; i++) { const a = performance.now(); await wwRenderWorkspaceRecordings(sources); sidebar.push(Math.round(performance.now() - a)); }
    return { rd, model, sidebar, nodes: document.querySelectorAll("#channelGroups *").length, rows: document.querySelectorAll("#channelGroups tr[data-search]").length };
  });
  console.log("PERF " + JSON.stringify(timings));
  expect(timings.rows).toBe(60 * 48);
  expect(timings.rd[2]).toBeLessThan(500);
  // scrolling cost: no scroll listener exists; measure frame cost of a scripted scroll through the whole list
  await page.locator("#mainNavWaveformBtn").click();
  await page.locator("#channelGroups details").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  const scroll = await page.evaluate(async () => {
    const sc = document.getElementById("workspaceSidebar");
    const frames = [];
    let last = performance.now();
    for (let y = 0; y < sc.scrollHeight; y += 400) {
      sc.scrollTop = y;
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now(); frames.push(now - last); last = now;
    }
    frames.sort((a, b) => a - b);
    return { steps: frames.length, scrollHeight: sc.scrollHeight, medianMs: Math.round(frames[Math.floor(frames.length / 2)] * 10) / 10, p95Ms: Math.round(frames[Math.floor(frames.length * 0.95)] * 10) / 10, maxMs: Math.round(frames[frames.length - 1] * 10) / 10 };
  });
  console.log("PERF-SCROLL " + JSON.stringify(scroll));
});

test("Expand all / Collapse all and keyboard operation, in both lists", async ({ page }) => {
  await loadInventory(page);
  const dates = () => page.evaluate(() => Array.from(document.querySelectorAll("#wwRdRecordingList details.ww-hcg-group")).map((d) => d.open));
  await page.locator("#wwRdCollapseAll").click();
  expect((await dates()).every((o) => o === false)).toBe(true);
  await page.locator("#wwRdExpandAll").click();
  expect((await dates()).every((o) => o === true)).toBe(true);
  await page.evaluate(() => wwRdRenderBrowser());
  expect((await dates()).every((o) => o === true)).toBe(true); // the choice survives a re-render
  // keyboard: Tab reaches a group header, Enter and Space toggle it; Enter on a recording selects it
  const first = page.locator("#wwRdRecordingList > details > summary").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#wwRdRecordingList > details").first()).toHaveJSProperty("open", false);
  await page.keyboard.press("Space");
  await expect(page.locator("#wwRdRecordingList > details").first()).toHaveJSProperty("open", true);
  const item = page.locator("#wwRdRecordingList .ww-rd-recording-item").first();
  await item.focus();
  await page.keyboard.press("Enter");
  await expect(item).toHaveAttribute("aria-selected", "true");

  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  const open = () => page.evaluate(() => Array.from(document.querySelectorAll("#channelGroups details.ww-hcg-group, #channelGroups details.source-recording")).map((d) => d.open));
  await page.locator('[data-hcg-expand="all"]').click();
  expect((await open()).every(Boolean)).toBe(true);
  await page.locator('[data-hcg-expand="none"]').click();
  expect((await open()).every((o) => !o)).toBe(true);
  // a collapsed recording's channels can be reached again by expanding with the keyboard
  const recSummary = page.locator("#channelGroups details.source-recording > summary").first();
  await page.locator("#channelGroups > details > summary").first().click();
  await page.locator("#channelGroups details.ww-hcg-group--station > summary").first().click();
  await recSummary.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#channelGroups details.source-recording").first()).toHaveJSProperty("open", true);
});

test("narrow workspace sidebar (drawer width): headers stay inside the sidebar, no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 700 });
  await loadInventory(page, INVENTORY.slice(0, 3));
  await page.locator("#mainNavWaveformBtn").click();
  await page.evaluate(() => { document.getElementById("shellSidebarToggleBtn")?.click(); });
  await page.locator("#channelGroups details").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  const overflow = await page.evaluate(() => { const sc = document.getElementById("workspaceSidebar"); return sc.scrollWidth - sc.clientWidth; });
  expect(overflow).toBeLessThanOrEqual(1);
  await expect.poll(() => page.evaluate(() => document.getElementById("workspaceSidebar").getBoundingClientRect().left)).toBeGreaterThanOrEqual(0);
  await page.waitForTimeout(500); // let the drawer slide finish
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOTS, "waveform-narrow-light.png") });
});

// ---- Event-date convention (owner decision, 2026-12-03) ----------------------------------------
test("event-date convention: the grouping date is the Trigger date Recording Details displays", async ({ page }) => {
  await page.goto("/index.html");
  const r = await page.evaluate(() => {
    const base = { station_name: "S", original_filenames: ["x.cfg"], start_time: null };
    const cases = {
      known: { ...base, source_id: "k", time_basis: "verified_utc", trigger_time: "2026-03-05T20:30:00", trigger_time_utc: "2026-03-05T20:30:00Z" },
      unknownRaw: { ...base, source_id: "u", time_basis: "unknown", trigger_time: "2026-10-16T18:03:14.5354", trigger_time_utc: null },
      // a session interpretation of an unknown basis: UTC 18:03 on 16 Oct is 02:03 on 17 Oct in the display timezone
      interpreted: { ...base, source_id: "i", time_basis: "unknown", trigger_time: "2026-10-16T18:03:14.5354",
        trigger_time_utc: "2026-10-16T18:03:14.5354Z", time_reference_interpretation: { offset_minutes: 0 } },
      invalid: { ...base, source_id: "x", time_basis: "unknown", trigger_time: "not a time", trigger_time_utc: null },
      missing: { ...base, source_id: "m", time_basis: "unknown", trigger_time: null, trigger_time_utc: null },
    };
    const out = {};
    for (const [name, source] of Object.entries(cases)) {
      const h = wwHcgBuildHierarchy([source]);
      out[name] = { group: h[0].label, shown: wwFormatSourceTimestamp(source, "trigger_time") };
    }
    out.interpretedInDisplayZone = wwDisplayWallClockIso(cases.interpreted.trigger_time_utc);
    return out;
  });
  expect(r.known).toEqual({ group: "2026-03-06", shown: "2026-03-06 04:30:00" });          // display timezone
  expect(r.unknownRaw.group).toBe("2026-10-16");                                             // raw Trigger date
  expect(r.invalid.group).toBe("Unknown event date");
  expect(r.missing.group).toBe("Unknown event date");
  // DEC-220 Amendment 1: an interpreted basis shows, and is grouped by, the effective instant in the display timezone
  // (raw 16 Oct 18:03 assigned UTC+00:00 is 17 Oct 02:03 in Asia/Kuala_Lumpur).
  expect(r.interpreted).toEqual({ group: "2026-10-17", shown: "2026-10-17 02:03:14.5354" });
  expect(r.interpretedInDisplayZone).toBe("2026-10-17T02:03:14.5354");
});

test("ordinary scrolling never rebuilds the Available Channels tree or touches Recording Details", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 600 });
  await loadInventory(page, [
    { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_x" },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100000", file: "a_y" },
    { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_x" },
  ], 40);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await page.locator('[data-hcg-expand="all"]').click();
  const result = await page.evaluate(async () => {
    const panel = document.getElementById("channelsPanel");
    const groups = document.getElementById("channelGroups");
    groups.dataset.marker = "original";
    let rebuilds = 0, mutations = 0;
    const original = wwRenderWorkspaceRecordings;
    window.wwRenderWorkspaceRecordings = async (...args) => { rebuilds++; return original(...args); };
    const originalRd = wwRdRenderBrowser;
    let rdRenders = 0;
    window.wwRdRenderBrowser = (...args) => { rdRenders++; return originalRd(...args); };
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(panel, { childList: true, subtree: true });
    const scroller = document.getElementById("workspaceSidebar");
    for (let y = 0; y <= scroller.scrollHeight; y += 150) {
      scroller.scrollTop = y;
      await new Promise((r) => requestAnimationFrame(r));
    }
    scroller.scrollTop = 0;
    await new Promise((r) => requestAnimationFrame(r));
    observer.disconnect();
    return { rebuilds, rdRenders, mutations, sameNode: document.getElementById("channelGroups") === groups && groups.dataset.marker === "original",
      scrollHeight: scroller.scrollHeight };
  });
  expect(result.scrollHeight).toBeGreaterThan(3000);
  expect(result).toMatchObject({ rebuilds: 0, rdRenders: 0, mutations: 0, sameNode: true });
});
