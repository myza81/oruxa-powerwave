// Hierarchical Channel Grouping, Slice 1 -- UAT refinement 01 (Waveform Available Channels only).
// Voltage / Current / Frequency / Digital are direct children of the recording (no "Analog Channels"
// level), with no card border, no recording metadata block and no painted "Channel" column heading;
// classification, selection, Show all / Hide all and the expansion state are the existing ones.
// Recordings are synthetic COMTRADE records (analog and digital channels).
const { test, expect } = require("./support/test");
const { routeConfig } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const fs = require("fs");
const path = require("path");

const SHOTS = path.join(__dirname, "..", "docs", "project-memory", "evidence", "hierarchical-channel-grouping-s1-uat-refinement-01");

function richChannels(voltages, currents) {
  return [
    ...Array.from({ length: voltages }, (_, i) => ({ name: `V${i + 1}`, unit: "kV", phase: "ABC"[i % 3], amplitude: 100, frequencyHz: 50 })),
    ...Array.from({ length: currents }, (_, i) => ({ name: `I${i + 1}`, unit: "A", phase: "ABC"[i % 3], amplitude: 100, frequencyHz: 50 })),
    { name: "FREQ", unit: "Hz", phase: "", amplitude: 60, frequencyHz: 50 },
  ];
}

async function uploadRich(page, { station, date, trigger, file, voltages = 3, currents = 4, digitals = 6 }) {
  const { cfg, dat } = syntheticComtrade({
    station, date, startClock: trigger, triggerClock: trigger, rateHz: 1000, durationS: 0.2,
    channels: richChannels(voltages, currents),
    digital: Array.from({ length: digitals }, (_, i) => ({ name: `DIG${String(i).padStart(2, "0")}`, toggleAtS: i < 2 ? 0.05 : null })),
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

async function loadRich(page, items) {
  await routeConfig(page);
  await page.goto("/index.html");
  for (const item of items) await uploadRich(page, item);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
}

const SINGLE = [{ station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "only" }];

const quantityGroups = (page, sourceId) => page.evaluate((sid) => Array.from(
  document.querySelectorAll(`#channelGroups details.source-recording[data-source-id="${sid}"] > .source-recording-body > details`)).map((d) => ({
  level: d.dataset.hcgLevel,
  label: d.querySelector(":scope > summary .ww-hcg-label").textContent,
  count: d.querySelector(":scope > summary .ww-hcg-count").textContent,
  rows: d.querySelectorAll("tr.channel-row--toggle").length,
  toggles: d.querySelectorAll(":scope > summary .group-toggle-btn").length,
  open: d.open,
})), sourceId);

// The headers painted at the three stacked positions below the sticky search row for a channel row
// scrolled into the middle of the list: its recording, substation and date.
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
    return { out, rowBelowStack: row.getBoundingClientRect().top >= search.bottom + rowH * 3 - 1 };
  }, rowSelector);
}

test("no recording metadata, no Analog Channels level, quantity groups are direct children of the recording", async ({ page }) => {
  await loadRich(page, SINGLE);
  const rec = page.locator("#channelGroups details.source-recording");
  await expect(rec).toHaveCount(1);
  await expect(rec).toHaveJSProperty("open", true); // the sole recording of its substation
  const sid = await rec.getAttribute("data-source-id");

  // header: Trigger time, recording icon, REFERENCE badge; nothing beneath it describing the recording
  await expect(rec.locator(":scope > summary .source-recording-name")).toHaveText(/^\d{2}:\d{2}:\d{2}\.\d{3}$/);
  await expect(rec.locator(":scope > summary .ww-hcg-icon")).toHaveCount(1);
  expect(await rec.locator(":scope > summary .source-recording-sync-badge--reference").count())
    .toBe(await page.evaluate((id) => (ww.referenceSourceIds.has(id) ? 1 : 0), sid));
  await expect(rec.locator(".source-recording-meta, .source-recording-time-identity, .source-recording-info")).toHaveCount(0);
  const bodyText = await rec.locator(":scope > .source-recording-body").innerText();
  expect(bodyText).not.toMatch(/kHz|\d analog|\d digital|\d+(\.\d+)? s\b|\d{4}-\d{2}-\d{2}/);

  // no wrapper level
  await expect(rec.locator('details.channel-group[data-group="analog"]')).toHaveCount(0);
  await expect(rec.locator("summary", { hasText: /Analog Channels|Digital Channels/ })).toHaveCount(0);

  // Voltage, Current, Frequency and Digital, in the existing order, each with its own count
  const groups = await quantityGroups(page, sid);
  expect(groups.map((g) => [g.level, g.label, g.count])).toEqual([
    ["quantity", "Voltage", "(3)"], ["quantity", "Current", "(4)"], ["quantity", "Frequency", "(1)"], ["quantity", "Digital", "(6)"],
  ]);
  for (const g of groups) expect(g.rows).toBe(Number(g.count.replace(/\D/g, "")));
  expect(groups.map((g) => g.toggles)).toEqual([1, 1, 1, 0]);               // Digital's own classes carry Show all
  expect(groups.map((g) => g.open)).toEqual([true, true, true, false]);     // existing defaults: analog open, Digital collapsed
  // Digital keeps its Triggered / Never Triggered classification one level beneath it
  await rec.locator('details[data-group="digital"] > summary').click();
  const digital = await page.evaluate((id) => Array.from(document.querySelectorAll(
    `#channelGroups details.source-recording[data-source-id="${id}"] details[data-group="digital"] > .ww-hcg-quantity-body > details`)).map((d) => [
    d.dataset.hcgLevel, d.dataset.subgroup, d.querySelectorAll("tr.channel-row--toggle").length,
    d.querySelectorAll(":scope > summary .group-toggle-btn").length]), sid);
  expect(digital).toEqual([["classification", "triggered", 2, 1], ["classification", "never_triggered", 4, 1]]);
});

test("flat styling: no card border, no nested rounded panel, no row separators, no painted Channel heading", async ({ page }) => {
  await loadRich(page, SINGLE);
  const rec = page.locator("#channelGroups details.source-recording");
  await rec.locator('details[data-group="digital"] > summary').click();
  const style = await page.evaluate(() => {
    const px = (v) => parseFloat(v) || 0;
    const q = document.querySelector('#channelGroups details[data-hcg-level="quantity"]');
    const summary = q.querySelector(":scope > summary");
    const body = q.querySelector(":scope > .group-body");
    const cell = q.querySelector("table.channels tbody td");
    const hidden = q.querySelector("table.channels thead th:first-child .ww-visually-hidden-label");
    const all = Array.from(document.querySelectorAll(
      '#channelGroups details[data-hcg-level="quantity"], #channelGroups details[data-hcg-level="classification"]'));
    const digitalTable = document.querySelector('#channelGroups details[data-group="digital"] table.channels');
    const cs = (d) => getComputedStyle(d);
    return {
      border: all.map((d) => [px(cs(d).borderLeftWidth), px(cs(d).borderRightWidth), px(cs(d).borderBottomWidth), px(cs(d).borderTopLeftRadius)]),
      summaryPosition: cs(summary).position,
      summaryBackground: cs(summary).backgroundColor,
      bodyPadding: ["Top", "Right", "Bottom", "Left"].map((s) => px(cs(body)["padding" + s])),
      cellBorder: px(cs(cell).borderBottomWidth),
      headingText: hidden ? hidden.textContent : null,
      headingWidth: hidden ? hidden.getBoundingClientRect().width : null,
      digitalHead: digitalTable.querySelectorAll("thead").length,
      digitalAria: digitalTable.getAttribute("aria-label"),
    };
  });
  for (const b of style.border) expect(b).toEqual([0, 0, 0, 0]);                  // no card border, no rounded corners
  expect(style.summaryPosition).toBe("static");                                     // quantity headers are not sticky
  expect(style.summaryBackground).toBe("rgba(0, 0, 0, 0)");                         // no tinted band
  expect(style.bodyPadding).toEqual([0, 0, 0, 0]);
  expect(style.cellBorder).toBe(0);                                                 // no per-row separators
  expect(style.headingText).toBe("Channel");                                        // still read aloud ...
  expect(style.headingWidth).toBeLessThanOrEqual(1);                                // ... but not painted
  expect(style.digitalHead).toBe(0);                                                // a lone, hidden column needs no header row
  expect(style.digitalAria).toBe("Channel");
});

test("indentation, chevrons and right-aligned Show all / Hide all are consistent", async ({ page }) => {
  await loadRich(page, SINGLE);
  const rec = page.locator("#channelGroups details.source-recording");
  await rec.locator('details[data-group="digital"] > summary').click();
  await page.waitForTimeout(400); // the chevron rotation (0.15s transition) must have settled before it is measured
  const m = await page.evaluate(() => {
    const left = (el) => Math.round(el.getBoundingClientRect().left * 10) / 10;
    const right = (el) => Math.round(el.getBoundingClientRect().right * 10) / 10;
    const chev = (d) => left(d.querySelector(":scope > summary .chevron"));
    const rec = document.querySelector("#channelGroups details.source-recording");
    const station = rec.closest("details.ww-hcg-group--station");
    const date = rec.closest("details.ww-hcg-group--date");
    const q = Array.from(rec.querySelectorAll(":scope > .source-recording-body > details"));
    const cls = Array.from(rec.querySelectorAll('details[data-hcg-level="classification"]'));
    const toggles = Array.from(rec.querySelectorAll(".group-toggle-btn")).map(right);
    const summaryRight = Array.from(rec.querySelectorAll(
      'details[data-hcg-level="quantity"] > summary, details[data-hcg-level="classification"] > summary')).map(right);
    const sc = document.getElementById("workspaceSidebar");
    return {
      steps: [chev(date), chev(station), chev(rec), chev(q[0]), chev(cls[0])],
      quantityChevrons: q.map(chev),
      toggles, summaryRightMax: Math.max(...summaryRight),
      rowH: q.map((d) => Math.round(d.querySelector(":scope > summary").getBoundingClientRect().height)),
      channelDot: left(q[0].querySelector("tr.channel-row--toggle .channel-color-dot")),
      quantityLabel: left(q[0].querySelector(":scope > summary .ww-hcg-label")),
      overflow: sc.scrollWidth - sc.clientWidth,
    };
  });
  const diffs = m.steps.slice(1).map((v, i) => Math.round((v - m.steps[i]) * 10) / 10);
  for (const d of diffs) expect(Math.abs(d - 8)).toBeLessThanOrEqual(0.3);                // one equal indent step (8px) per level
  expect(Math.max(...m.quantityChevrons) - Math.min(...m.quantityChevrons)).toBeLessThanOrEqual(0.3); // every quantity chevron in one column
  expect(Math.max(...m.toggles) - Math.min(...m.toggles)).toBeLessThanOrEqual(0.3);                   // every Show all right-aligned to one edge
  expect(m.summaryRightMax - m.toggles[0]).toBeLessThanOrEqual(10);                  // ... at the right-hand side
  expect(Math.max(...m.rowH)).toBeLessThanOrEqual(28);                               // compact rows
  expect(Math.abs(m.channelDot - m.quantityLabel)).toBeLessThanOrEqual(2);           // channels line up under the group name
  expect(m.overflow).toBeLessThanOrEqual(1);
});

test("Show all / Hide all, selection, expansion state and search keep working", async ({ page }) => {
  await loadRich(page, SINGLE);
  const rec = page.locator("#channelGroups details.source-recording");
  const sid = await rec.getAttribute("data-source-id");
  const group = (key) => rec.locator(`:scope > .source-recording-body > details[data-subgroup="${key}"]`);
  const pressed = (key) => group(key).locator('tr.channel-row--toggle[aria-pressed="true"]');
  const voltageBtn = group("Voltage").locator(":scope > summary .group-toggle-btn");
  await expect(voltageBtn).toHaveText("Show all");

  // the button toggles the channels, never the group
  await voltageBtn.click();
  await expect(group("Voltage")).toHaveJSProperty("open", true);
  await expect(voltageBtn).toHaveText("Hide all");
  await expect(pressed("Voltage")).toHaveCount(3);
  await expect(pressed("Current")).toHaveCount(0);
  await voltageBtn.click();
  await expect(voltageBtn).toHaveText("Show all");
  await expect(pressed("Voltage")).toHaveCount(0);

  // an individual channel: same identity and selection mechanism as before
  const row = group("Current").locator('tr.channel-row--toggle[data-channel-name="I2"]');
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate((id) => Array.from(ww.displayed.keys()).every((k) => k.includes(id)) && ww.displayed.size === 1, sid)).toBe(true);
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "false");

  // expand / collapse a quantity group from its header
  await group("Voltage").locator(":scope > summary .ww-hcg-label").click();
  await expect(group("Voltage")).toHaveJSProperty("open", false);
  await group("Voltage").locator(":scope > summary .ww-hcg-label").click();
  await expect(group("Voltage")).toHaveJSProperty("open", true);

  // expansion state survives a real rebuild of the tree
  await group("Current").locator(":scope > summary .ww-hcg-label").click();       // collapse Current
  await rec.locator('details[data-group="digital"] > summary').click();           // open Digital
  await page.evaluate(() => { document.getElementById("channelGroups").dataset.marker = "old"; });
  await page.evaluate(() => refreshAllSourceViews());
  await expect(page.locator("#channelGroups")).not.toHaveAttribute("data-marker", "old"); // it was rebuilt
  expect((await quantityGroups(page, sid)).map((g) => [g.label, g.open])).toEqual([
    ["Voltage", true], ["Current", false], ["Frequency", true], ["Digital", true]]);

  // search: only the matching quantity group stays (Digital is hidden like the others when it has no match)
  const search = page.locator("#channelSearch");
  const shown = () => page.evaluate((id) => Array.from(document.querySelectorAll(
    `#channelGroups details.source-recording[data-source-id="${id}"] > .source-recording-body > details`))
    .filter((d) => !d.hidden).map((d) => d.dataset.subgroup || d.dataset.group), sid);
  await search.fill("dig0");
  expect(await shown()).toEqual(["digital"]);
  await search.fill("i3");
  expect(await shown()).toEqual(["Current"]);
  await expect(group("Current")).toHaveJSProperty("open", true);                  // forced open to show the match
  await search.fill("no_such_channel");
  await expect(page.locator("#channelSearchEmpty")).toBeVisible();
  await search.fill("");
  expect(await shown()).toEqual(["Voltage", "Current", "Frequency", "digital"]);
  // clearing restores the engineer's own state, not a generic default
  expect((await quantityGroups(page, sid)).map((g) => [g.label, g.open])).toEqual([
    ["Voltage", true], ["Current", false], ["Frequency", true], ["Digital", true]]);
});

test("sticky date / substation / recording only; long lists scroll beneath them; no rebuild while scrolling", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 600 });
  const big = { voltages: 12, currents: 60, digitals: 40 };
  await loadRich(page, [
    { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_x", ...big },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100000", file: "a_y", ...big },
    { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_x", ...big },
  ]);
  await page.locator('[data-hcg-expand="all"]').click();
  await page.locator("#channelGroups details.source-recording details").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  const ids = await page.evaluate(() => wwRdState.sources.map((s) => s.source_id));
  // only three sticky levels exist: no quantity / classification header is sticky
  expect(await page.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll("#channelGroups summary"))
    .filter((s) => getComputedStyle(s).position === "sticky").map((s) => s.parentElement.dataset.hcgLevel))).sort()))
    .toEqual(["date", "recording", "station"]);
  // deep inside a long Current group the three stacked headers still belong to the channel
  for (const sid of ids) {
    for (const name of ["I10", "I30", "I58"]) {
      const result = await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${sid}"][data-channel-name="${name}"]`);
      expect(result.out.map((o) => o && o.level)).toEqual(["date", "station", "recording"]);
      expect(result.out.every((o) => o && o.owns)).toBe(true);
      expect(result.rowBelowStack).toBe(true);
    }
  }
  // the quantity header has scrolled away behind the stack (it is not stuck to it)
  const gone = await page.evaluate((sid) => {
    const row = document.querySelector(`#channelGroups tr.channel-row--toggle[data-source-id="${sid}"][data-channel-name="I58"]`);
    row.scrollIntoView({ block: "center" });
    const head = row.closest("details.channel-subgroup").querySelector(":scope > summary").getBoundingClientRect();
    const search = document.querySelector("#channelsPanel .ww-hcg-sticky-top").getBoundingClientRect();
    return head.bottom <= search.bottom + 3 * 1.7 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 1;
  }, ids[0]);
  expect(gone).toBe(true);
  // scrolling never rebuilds the tree
  const result = await page.evaluate(async () => {
    const groups = document.getElementById("channelGroups");
    groups.dataset.marker = "original";
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(document.getElementById("channelsPanel"), { childList: true, subtree: true });
    const scroller = document.getElementById("workspaceSidebar");
    for (let y = 0; y <= scroller.scrollHeight; y += 200) { scroller.scrollTop = y; await new Promise((r) => requestAnimationFrame(r)); }
    observer.disconnect();
    return { mutations, same: document.getElementById("channelGroups") === groups && groups.dataset.marker === "original", scrollHeight: scroller.scrollHeight };
  });
  expect(result.scrollHeight).toBeGreaterThan(6000);
  expect(result).toMatchObject({ mutations: 0, same: true });
});

test("narrow sidebar widths keep headers, counts and buttons inside the sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 700 });
  await loadRich(page, [{ ...SINGLE[0], voltages: 6, currents: 8 }]);
  await page.evaluate(() => { document.getElementById("shellSidebarToggleBtn")?.click(); });
  await page.locator("#channelGroups details").evaluateAll((all) => all.forEach((d) => { d.open = true; }));
  await page.waitForTimeout(500);
  for (const width of [320, 280, 240]) {
    await page.evaluate((w) => { document.getElementById("workspaceSidebar").style.width = w + "px"; }, width);
    const fit = await page.evaluate(() => {
      const sc = document.getElementById("workspaceSidebar");
      const box = sc.getBoundingClientRect();
      const buttons = Array.from(document.querySelectorAll("#channelGroups .group-toggle-btn"));
      return {
        overflow: sc.scrollWidth - sc.clientWidth,
        buttonsInside: buttons.every((b) => b.getBoundingClientRect().right <= box.right + 0.5 && b.getBoundingClientRect().left >= box.left),
        count: buttons.length,
      };
    });
    expect(fit.count).toBeGreaterThan(0);
    expect(fit.overflow).toBeLessThanOrEqual(1);
    expect(fit.buttonsInside).toBe(true);
  }
});

test("evidence screenshots (light and dark; collapsed, Voltage expanded, sticky while scrolling)", async ({ page }) => {
  test.setTimeout(150_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.setViewportSize({ width: 1366, height: 720 });
  const real = { voltages: 30, currents: 40, digitals: 60 };
  await loadRich(page, [
    { station: "STN_A", date: "06/03/2026", trigger: "10:05:00.500000", file: "a_x", ...real },
    { station: "STN_A", date: "06/03/2026", trigger: "09:00:00.100000", file: "a_y", ...real },
    { station: "STN_B", date: "06/03/2026", trigger: "10:00:00.250000", file: "b_x", ...real },
    { station: "STN_A", date: "05/03/2026", trigger: "11:00:00.000000", file: "a_z", ...real },
  ]);
  const sidebar = page.locator("#workspaceSidebar");
  const setQuantityOpen = (open) => page.evaluate((o) => {
    for (const d of document.querySelectorAll(
      '#channelGroups details[data-hcg-level="quantity"], #channelGroups details[data-hcg-level="classification"]')) d.open = o;
  }, open);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.locator('[data-hcg-expand="all"]').click();
    await setQuantityOpen(false);
    await page.evaluate(() => { document.getElementById("workspaceSidebar").scrollTop = 0; });
    await sidebar.screenshot({ path: path.join(SHOTS, `collapsed-${theme}.png`) });
    // Voltage of the first recording expanded
    await page.evaluate(() => { document.querySelector('#channelGroups details.source-recording details[data-subgroup="Voltage"]').open = true; });
    await sidebar.screenshot({ path: path.join(SHOTS, `voltage-expanded-${theme}.png`) });
    // scrolled: the three sticky headers over the scrolling channels, and across a quantity boundary
    await setQuantityOpen(true);
    await page.evaluate(() => { document.querySelectorAll('#channelGroups details[data-group="digital"]').forEach((d) => { d.open = false; }); });
    const sid = await page.evaluate(() => document.querySelector("#channelGroups details.source-recording").dataset.sourceId);
    await stickyOwners(page, `#channelGroups tr.channel-row--toggle[data-source-id="${sid}"][data-channel-name="I20"]`);
    await sidebar.screenshot({ path: path.join(SHOTS, `sticky-within-current-${theme}.png`) });
    await page.evaluate((id) => {
      const rows = document.querySelectorAll(`#channelGroups tr.channel-row--toggle[data-source-id="${id}"][data-channel-name^="V"]`);
      rows[rows.length - 4].scrollIntoView({ block: "center" });
    }, sid);
    await sidebar.screenshot({ path: path.join(SHOTS, `sticky-voltage-to-current-${theme}.png`) });
    // the Digital group with its classification
    await page.evaluate(() => {
      const d = document.querySelector('#channelGroups details[data-group="digital"]');
      d.open = true;
      d.scrollIntoView({ block: "start" });
      document.getElementById("workspaceSidebar").scrollTop -= 175; // clear the three sticky headers
    });
    await sidebar.screenshot({ path: path.join(SHOTS, `digital-${theme}.png`) });
  }
  // narrow sidebar
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.evaluate(() => { const s = document.getElementById("workspaceSidebar"); s.style.width = "240px"; s.scrollTop = 0; });
  await sidebar.screenshot({ path: path.join(SHOTS, "narrow-240-light.png") });
});
