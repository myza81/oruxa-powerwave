// DEC-220 Amendment 1: application-wide timestamp presentation convention.
//   - unknown time basis, no user interpretation: the original raw timestamps;
//   - established basis (known, or a user-assigned interpretation): the effective timestamps in the display timezone;
//   - the hierarchy date and recording time are those of the displayed Trigger; the badge stays the time reference.
// Part 1 is FRONTEND STATE SIMULATION (hand-built source objects whose `_utc` fields come from an independent oracle below).
// Part 2 runs the REAL backend over the synthetic BEN clock fixture (an unknown basis; trigger digits 2026-10-16 18:03:14.535400).
// A declared-offset (`verified_local`) recording has no backend fixture, so that basis is simulation only.
const { test, expect } = require("./support/test");
const { clockFixture } = require("./support/ben5k_clock");
const { badge, openTimestampModal, setTimeReference } = require("./support/timestamp_modal");
const fs = require("fs");
const path = require("path");

const SHOTS = process.env.TS_SHOT_DIR || "";
const DISPLAY_OFFSET_MIN = 480;   // Asia/Kuala_Lumpur, the default display timezone (no DST)

// Independent oracle (no code under test): raw "YYYY-MM-DDTHH:MM:SS[.f]" read at `offsetMin` minutes east of UTC.
function oracle(rawIso, offsetMin) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?$/.exec(rawIso);
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
  const frac = m[7] || "";
  const utcMs = wall - offsetMin * 60000;
  return { utc: iso(utcMs) + frac + "Z", display: iso(utcMs + DISPLAY_OFFSET_MIN * 60000).replace("T", " ") + frac };
}

const api = (page, suffix) => page.evaluate(async (s) => (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + s)).json(), suffix);

// ---- Part 1: formatter and hierarchy, simulated state -------------------------------------------
const ASSIGNED = [
  // name, raw start, raw trigger, assigned offset (minutes east of UTC)
  ["UTC crosses midnight into the next day", "2026-10-16T18:03:14.0354", "2026-10-16T18:03:14.5354", 0],
  ["positive offset, same day", "2026-10-16T08:00:00.000100", "2026-10-16T08:00:00.500100", 480],
  ["positive offset, previous day (+14:00)", "2026-10-17T01:00:00.25", "2026-10-17T01:00:00.75", 840],
  ["negative offset, next day (-12:00)", "2026-10-16T10:00:00.1", "2026-10-16T10:00:00.6", -720],
  ["non-hour offset (+05:45)", "2026-10-16T23:00:00.001", "2026-10-16T23:00:00.501", 345],
  ["non-hour negative offset (-05:30)", "2026-10-16T12:30:00.0", "2026-10-16T12:30:00.5", -330],
  ["month rollover (31 Oct, UTC)", "2026-10-31T19:59:59.9995", "2026-10-31T20:00:00.4995", 0],
  ["non-leap February to March", "2026-02-28T17:00:00.125", "2026-02-28T17:00:00.625", 0],
  ["leap day", "2028-02-28T17:00:00.125", "2028-02-28T17:00:00.625", 0],
  ["year rollover (31 Dec, UTC)", "2026-12-31T19:59:59.75", "2026-12-31T20:00:00.25", 0],
  ["end of a month crossed backwards (+14:00)", "2026-11-01T01:00:00.0", "2026-11-01T01:00:00.5", 840],
];

test("assigned time reference: Start, Trigger and hierarchy are the effective instant in the display timezone", async ({ page }) => {
  await page.goto("/index.html");
  const cases = ASSIGNED.map(([name, start, trigger, offset]) => ({
    name, offset, start, trigger, startUtc: oracle(start, offset).utc, triggerUtc: oracle(trigger, offset).utc,
    expectStart: oracle(start, offset).display, expectTrigger: oracle(trigger, offset).display,
  }));
  const out = await page.evaluate((cases) => cases.map((c) => {
    const source = { source_id: "s", station_name: "STN", original_filenames: ["x.cfg"], time_basis: "unknown",
      start_time: c.start, trigger_time: c.trigger, start_time_utc: c.startUtc, trigger_time_utc: c.triggerUtc,
      time_reference_interpretation: { offset_minutes: c.offset } };
    const h = wwHcgBuildHierarchy([source]);
    return { name: c.name, start: wwFormatSourceTimestamp(source, "start_time"), trigger: wwFormatSourceTimestamp(source, "trigger_time"),
      startIdentity: formatRecordingStartTime(source), compactTrigger: wwFormatSourceTimestamp(source, "trigger_time", { compact: true }),
      date: h[0].label, clock: wwHcgTrigger(source).clock };
  }), cases);
  for (const [i, c] of cases.entries()) {
    const r = out[i];
    expect(r.start, c.name).toBe(c.expectStart);
    expect(r.trigger, c.name).toBe(c.expectTrigger);
    expect(r.startIdentity, c.name).toBe(c.expectStart);
    // the grouping date and the recording time are the displayed Trigger's
    expect(r.date, c.name).toBe(c.expectTrigger.slice(0, 10));
    const clock = c.expectTrigger.slice(11);
    const [whole, fraction = ""] = clock.split(".");
    expect(r.clock, c.name).toBe(whole + "." + fraction.padEnd(3, "0").slice(0, 3));
    // existing precision: the stored fraction is carried verbatim; compact keeps four digits at most
    expect(r.trigger.split(".")[1] || "", c.name).toBe(c.trigger.split(".")[1] || "");
    expect((r.compactTrigger.split(".")[1] || "").length, c.name).toBeLessThanOrEqual(4);
    // the start-to-trigger interval is exactly the original one (500 ms)
    expect(Date.parse(r.trigger.replace(" ", "T") + "Z") - Date.parse(r.start.replace(" ", "T") + "Z"), c.name).toBe(500);
    // no label of the old raw-digits form survives
    expect(r.trigger, c.name).not.toMatch(/user assigned|unverified/);
  }
});

test("unknown basis without an interpretation keeps the raw timestamps; the user-assigned fallback and unknown/invalid cases", async ({ page }) => {
  await page.goto("/index.html");
  const r = await page.evaluate(() => {
    const base = { source_id: "u", station_name: "S", original_filenames: ["u.cfg"], time_basis: "unknown", start_time: "2026-10-16T18:03:14.0354", trigger_time: "2026-10-16T18:03:14.5354",
      start_time_utc: null, trigger_time_utc: null, time_reference_interpretation: null };
    const raw = { ...base };
    // an interpretation with no effective instant to convert (not produced by the backend): the labelled raw digits, never a guess
    const noInstant = { ...base, time_reference_interpretation: { offset_minutes: -300 } };
    const invalid = { ...base, trigger_time: "not a time" };
    const missing = { ...base, trigger_time: null };
    return {
      raw: wwFormatSourceTimestamp(raw, "trigger_time"), rawStart: formatRecordingStartTime(raw), rawGroup: wwHcgBuildHierarchy([raw])[0].label,
      noInstant: wwFormatSourceTimestamp(noInstant, "trigger_time"),
      invalidGroup: wwHcgBuildHierarchy([invalid])[0].label, missingGroup: wwHcgBuildHierarchy([missing])[0].label, missing: wwFormatSourceTimestamp(missing, "trigger_time"),
      hintRaw: wwTimestampZoneHint(raw), hintAssigned: wwTimestampZoneHint({ ...base, start_time_utc: "2026-10-16T18:03:14.0354Z", time_reference_interpretation: { offset_minutes: 0 } }),
    };
  });
  expect(r.raw).toBe("2026-10-16 18:03:14.5354 (timezone unverified)");
  expect(r.rawStart).toBe("2026-10-16 18:03:14.0354 (timezone unverified)");
  expect(r.rawGroup).toBe("2026-10-16");
  expect(r.noInstant).toBe("2026-10-16 18:03:14.5354 (UTC-05:00; user assigned)");
  expect(r.invalidGroup).toBe("Unknown event date");
  expect(r.missingGroup).toBe("Unknown event date");
  expect(r.missing).toBeNull();
  expect(r.hintRaw).toBe("Recorder clock time; timezone unverified");
  expect(r.hintAssigned).toBe("Shown in Asia/Kuala_Lumpur");
});

test("established bases are unchanged: verified UTC, source timezone and (simulated) declared local offset", async ({ page }) => {
  await page.goto("/index.html");
  const r = await page.evaluate(() => {
    const mk = (basis, trigger, utc) => ({ source_id: basis, station_name: "S", original_filenames: ["x.cfg"], time_basis: basis, start_time: null,
      trigger_time: trigger, trigger_time_utc: utc, time_reference_interpretation: null });
    const cases = {
      verified_utc: mk("verified_utc", "2026-03-05T20:30:00.125", "2026-03-05T20:30:00.125Z"),
      source_timezone: mk("source_timezone", "2026-10-16T18:03:14.5354", "2026-10-16T10:03:14.5354Z"),
      // simulation only: no backend fixture yields a declared-offset recording
      verified_local: mk("verified_local", "2026-10-16T18:03:14.5354+05:30", "2026-10-16T12:33:14.5354Z"),
    };
    return Object.fromEntries(Object.entries(cases).map(([k, s]) => [k, { shown: wwFormatSourceTimestamp(s, "trigger_time"), date: wwHcgBuildHierarchy([s])[0].label, hint: wwTimestampZoneHint({ ...s, start_time_utc: s.trigger_time_utc }) }]));
  });
  expect(r.verified_utc).toEqual({ shown: "2026-03-06 04:30:00.125", date: "2026-03-06", hint: "Shown in Asia/Kuala_Lumpur" });
  expect(r.source_timezone).toEqual({ shown: "2026-10-16 18:03:14.5354", date: "2026-10-16", hint: "Shown in Asia/Kuala_Lumpur" });
  expect(r.verified_local).toEqual({ shown: "2026-10-16 20:33:14.5354", date: "2026-10-16", hint: "Shown in Asia/Kuala_Lumpur" });
});

// ---- Part 2: the real backend, through the UI ---------------------------------------------------
test.describe("real backend (BEN clock fixture, unknown time basis)", () => {
  test.setTimeout(150000);

  // The fixture clock digits sit at 0x64: year-1900, month, day, hour, ... Patch month/day/hour to reach rollovers.
  function clock({ month, day, hour } = {}) {
    const buffer = clockFixture();
    if (month != null) buffer[0x64 + 1] = month;
    if (day != null) buffer[0x64 + 2] = day;
    if (hour != null) buffer[0x64 + 3] = hour;
    return buffer;
  }

  async function uploadClock(page, buffer) {
    await page.goto("/index.html");
    const known = new Set((await api(page, "/sources")).map((s) => s.source_id));
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#wwRdUploadBtn").first().click();
    await page.locator("#uploadModalFormatSelect").selectOption("ben");
    await page.locator("#uploadModalFile_0").setInputFiles({ name: "GPTH.ben", mimeType: "application/octet-stream", buffer });
    await page.locator("#uploadModalSubmitBtn").click();
    await expect(page.locator("#uploadModalOverlay")).toBeHidden();
    const id = (await api(page, "/sources")).find((s) => s.station_name === "CLOCK TEST" && !known.has(s.source_id)).source_id;
    await page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`).click();
    await expect(badge(page, id)).toBeVisible();
    return id;
  }

  const row = (page, label) => page.locator(`#wwRdDetailsBody .ww-rd-config-label:text-is("${label}") + .ww-rd-config-value`);
  const rdGroup = (page, id) => page.evaluate((sid) => {
    const item = document.querySelector(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sid}"]`);
    const date = item.closest("details.ww-hcg-group--date");
    return { date: date.querySelector(":scope > summary .ww-hcg-label").textContent, time: item.querySelector(".ww-rd-recording-item-name").textContent,
      stickyDate: getComputedStyle(date.querySelector(":scope > summary")).position,
      stickyStation: getComputedStyle(item.closest("details.ww-hcg-group--station").querySelector(":scope > summary")).position,
      station: item.closest("details.ww-hcg-group--station").querySelector(":scope > summary .ww-hcg-label").textContent };
  }, id);
  const sidebarGroup = (page, id) => page.evaluate((sid) => {
    const rec = document.querySelector(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
    const date = rec.closest("details.ww-hcg-group--date");
    return { date: date.querySelector(":scope > summary .ww-hcg-label").textContent, time: rec.querySelector(":scope > summary .source-recording-name").textContent,
      stickyDate: getComputedStyle(date.querySelector(":scope > summary")).position, stickyRec: getComputedStyle(rec.querySelector(":scope > summary")).position,
      channels: Array.from(rec.querySelectorAll("tr[data-search]")).map((tr) => tr.getAttribute("data-search")) };
  }, id);
  async function shot(page, name) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, name + ".png") });
  }

  test("assign UTC+00:00 (midnight crossing), regroup in both lists, keep identity and selection, then Preserve Raw Time", async ({ page }) => {
    const id = await uploadClock(page, clock());
    const original = await api(page, "/sources/" + id);
    expect(original.trigger_time).toBe("2026-10-16T18:03:14.535400");

    // BEFORE: raw recorder digits, hierarchy by the raw date
    await expect(row(page, "Start time")).toContainText("2026-10-16 18:03:14.035400 (timezone unverified)");
    await expect(row(page, "Trigger time")).toHaveText("2026-10-16 18:03:14.535400 (timezone unverified)");
    await expect(row(page, "Start time")).toHaveAttribute("title", "Recorder clock time; timezone unverified");
    expect(await rdGroup(page, id)).toMatchObject({ date: "2026-10-16", time: "18:03:14.535", stickyDate: "sticky", stickyStation: "sticky" });
    await shot(page, "01-before-raw-time");

    // sidebar channels before, so identity can be compared
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    const sidebarBefore = await sidebarGroup(page, id);
    expect(sidebarBefore).toMatchObject({ date: "2026-10-16", time: "18:03:14.535" });
    await page.locator("#mainNavRecordingDetailsBtn").click();

    // APPLY UTC+00:00 through the dialog (the existing flow)
    await setTimeReference(page, id, "0");
    const applied = await api(page, "/sources/" + id);
    expect(applied.trigger_time_utc).toBe("2026-10-16T18:03:14.535400Z");
    // effective Start / Trigger in the display timezone; the Start row keeps the badge
    await expect(row(page, "Start time")).toContainText("2026-10-17 02:03:14.035400");
    await expect(row(page, "Trigger time")).toHaveText("2026-10-17 02:03:14.535400");
    await expect(page.locator("#wwRdDetailsBody")).not.toContainText("user assigned");
    await expect(page.locator("#wwRdDetailsBody")).not.toContainText("timezone unverified");
    await expect(badge(page, id)).toHaveText("UTC+00:00");
    // the tooltip names the display timezone for the value; the badge keeps naming the recording's reference
    await expect(row(page, "Start time")).toHaveAttribute("title", "Shown in Asia/Kuala_Lumpur");
    await expect(badge(page, id)).toHaveAttribute("title", "Configure recording timestamp");
    // the start-to-trigger interval is preserved
    const shown = await page.evaluate(() => [wwFormatSourceTimestamp(wwRdState.sources[0], "start_time"), wwFormatSourceTimestamp(wwRdState.sources[0], "trigger_time")]);
    expect(Date.parse(shown[1].replace(" ", "T") + "Z") - Date.parse(shown[0].replace(" ", "T") + "Z")).toBe(500);
    // Recording Details hierarchy regrouped by the displayed Trigger date; same recording, still selected
    expect(await rdGroup(page, id)).toMatchObject({ date: "2026-10-17", time: "02:03:14.535", stickyDate: "sticky", stickyStation: "sticky" });
    await expect(page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`)).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => wwRdState.selectedSourceId)).toBe(id);
    expect(await page.locator("#wwRdRecordingList .ww-rd-recording-item").count()).toBe(1);
    await shot(page, "02-after-utc0-recording-details");

    // the original timestamps stay immutable and visible in the Recording Timestamp dialog; effective ones are UTC
    await openTimestampModal(page, id);
    await expect(page.locator("#wwTsOrigStart")).toHaveText("2026-10-16 18:03:14.035400");
    await expect(page.locator("#wwTsOrigTrigger")).toHaveText("2026-10-16 18:03:14.535400");
    await expect(page.locator("#wwTsEffTrigger")).toHaveText("2026-10-16 18:03:14.535400 UTC");
    await shot(page, "03-after-utc0-dialog");
    await page.locator("#wwTsCancelBtn").click();
    for (const field of ["start_time", "trigger_time", "duration_seconds", "sample_count", "sampling_rates", "time_basis"]) expect(applied[field], field).toEqual(original[field]);

    // Waveform Available Channels: same date and recording time, same channel identities, sticky headers
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    const sidebarAfter = await sidebarGroup(page, id);
    expect(sidebarAfter).toMatchObject({ date: "2026-10-17", time: "02:03:14.535", stickyDate: "sticky", stickyRec: "sticky" });
    expect(sidebarAfter.channels).toEqual(sidebarBefore.channels);
    await shot(page, "04-after-utc0-waveform-sidebar");

    // PRESERVE RAW TIME (the existing reset): back to the raw digits and the raw date
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await openTimestampModal(page, id);
    await page.locator("#wwTsRawBtn").click();
    await expect(page.locator("#wwTsOverlay")).toBeHidden();
    await expect(badge(page, id)).toHaveText("Raw Time");
    await expect(row(page, "Trigger time")).toHaveText("2026-10-16 18:03:14.535400 (timezone unverified)");
    expect(await rdGroup(page, id)).toMatchObject({ date: "2026-10-16", time: "18:03:14.535" });
    await expect(page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`)).toHaveAttribute("aria-selected", "true");
    await page.locator("#mainNavWaveformBtn").click();
    expect(await sidebarGroup(page, id)).toMatchObject({ date: "2026-10-16", time: "18:03:14.535" });
  });

  test("positive and negative assigned offsets match an independent oracle and the backend's effective instant", async ({ page }) => {
    const id = await uploadClock(page, clock());
    for (const [minutes, label] of [["480", "UTC+08:00"], ["840", "UTC+14:00"], ["345", "UTC+05:45"], ["-300", "UTC-05:00"], ["-720", "UTC-12:00"], ["0", "UTC+00:00"]]) {
      await setTimeReference(page, id, minutes);
      await expect(badge(page, id)).toHaveText(label);
      const backend = await api(page, "/sources/" + id);
      const expectStart = oracle("2026-10-16T18:03:14.035400", Number(minutes));
      const expectTrigger = oracle("2026-10-16T18:03:14.535400", Number(minutes));
      expect(backend.start_time_utc, label).toBe(expectStart.utc);       // the backend authority agrees with the oracle
      expect(backend.trigger_time_utc, label).toBe(expectTrigger.utc);
      await expect(row(page, "Start time"), label).toContainText(expectStart.display);
      await expect(row(page, "Trigger time"), label).toHaveText(expectTrigger.display);
      expect((await rdGroup(page, id)).date, label).toBe(expectTrigger.display.slice(0, 10));
      expect(backend.trigger_time, label).toBe("2026-10-16T18:03:14.535400");
    }
  });

  test("month and year rollover through the backend", async ({ page }) => {
    for (const [patch, rawTrigger, display] of [
      [{ month: 10, day: 31, hour: 20 }, "2026-10-31T20:03:14.535400", "2026-11-01 04:03:14.535400"],
      [{ month: 12, day: 31, hour: 20 }, "2026-12-31T20:03:14.535400", "2027-01-01 04:03:14.535400"],
    ]) {
      const id = await uploadClock(page, clock(patch));
      expect((await api(page, "/sources/" + id)).trigger_time).toBe(rawTrigger);
      await setTimeReference(page, id, "0");
      await expect(row(page, "Trigger time")).toHaveText(display);
      expect(display).toBe(oracle(rawTrigger, 0).display);
      expect(await rdGroup(page, id)).toMatchObject({ date: display.slice(0, 10), time: "04:03:14.535" });
    }
  });
});
