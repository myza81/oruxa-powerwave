// Recording Details > Recording Timestamp: the badge after the Start time value and its dialog, over the existing time-reference flow.
// Synthetic BEN clock fixture only (an unknown time basis, the case the existing flow supports). Specs run one at a time (shared ports).
const { test, expect } = require("./support/test");
const { clockFixture } = require("./support/ben5k_clock");
const { uploadRecord } = require("./support/event_reconstruction_helpers");
const { badge, openTimestampModal, setTimeReference } = require("./support/timestamp_modal");
const fs = require("fs");
const path = require("path");
test.setTimeout(120000);

const OUT = process.env.TS_SHOT_DIR || "";

// The fixture's clock digits sit at 0x64: year-1900, month, day, hour, minute, second, fraction. Patch day/hour to reach month and day rollovers.
function clock({ day, hour } = {}) {
  const buffer = clockFixture();
  if (day != null) buffer[0x64 + 2] = day;
  if (hour != null) buffer[0x64 + 3] = hour;
  return buffer;
}

const api = (page, suffix) => page.evaluate(async suffix => (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + suffix)).json(), suffix);
const utcText = iso => iso ? iso.replace("T", " ").replace(/Z$/, " UTC") : null;

async function uploadClock(page, buffer) {
  await page.goto("/index.html");
  const known = new Set((await api(page, "/sources")).map(source => source.source_id));   // the workspace can survive a reload within one test
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFormatSelect").selectOption("ben");
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "GPTH.ben", mimeType: "application/octet-stream", buffer });
  await page.locator("#uploadModalSubmitBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeHidden();
  const sources = await api(page, "/sources");
  const id = sources.find(source => source.station_name === "CLOCK TEST" && !known.has(source.source_id)).source_id;
  await page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`).click();
  await expect(badge(page, id)).toBeVisible();
  return id;
}

function countPuts(page) {
  const log = { puts: 0 };
  page.on("request", request => { if (request.method() === "PUT" && /\/time-reference$/.test(request.url())) log.puts += 1; });
  return log;
}

async function shot(page, theme, name) {
  if (!OUT) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) });
}

test("the badge follows the Start time value, is a labelled keyboard-reachable button, and only applies where the flow applies", async ({ page }) => {
  const id = await uploadClock(page, clock());
  const button = badge(page, id);
  await expect(button).toHaveText("Raw Time");
  await expect(button).toHaveAttribute("title", "Configure recording timestamp");
  await expect(button).toHaveAttribute("aria-label", "Configure recording timestamp (Raw Time)");
  const placement = await button.evaluate(el => {
    const cell = el.parentElement, label = cell.previousElementSibling;
    return { tag: el.tagName, label: label.textContent, cellText: cell.firstChild.textContent, last: cell.lastElementChild === el, children: el.children.length, after: label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING };
  });
  expect(placement).toMatchObject({ tag: "BUTTON", label: "Start time", last: true, children: 0 });
  expect(placement.cellText).toContain("2026-10-16 18:03:14.035400");
  expect(placement.after).toBeTruthy();
  // Same visual family as the existing format badge (.ww-rd-group-badge): size, radius, tint come from it; no chevron or icon.
  const styles = await page.evaluate(sourceId => {
    const mine = getComputedStyle(document.querySelector(`.ww-rd-time-badge[data-ww-ts-open="${sourceId}"]`));
    const format = getComputedStyle(document.querySelector(".ww-rd-recording-context-name .ww-rd-group-badge"));
    return ["fontSize", "fontWeight", "borderTopLeftRadius", "backgroundColor", "color", "paddingLeft", "paddingTop"].map(prop => [prop, mine[prop], format[prop]]);
  }, id);
  for (const [prop, mine, format] of styles) expect(mine, prop).toBe(format);
  // Subtle hover indication.
  const rest = await button.evaluate(el => getComputedStyle(el).borderTopColor);
  await button.hover();
  const hover = await button.evaluate(el => getComputedStyle(el).borderTopColor);
  expect(hover).not.toBe(rest);
  // Keyboard: focus ring, Enter opens, Escape closes and focus returns.
  await page.mouse.move(0, 0);
  await button.focus();
  await page.keyboard.press("Shift+Tab");   // reach it with the keyboard so :focus-visible applies
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  expect(await button.evaluate(el => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(page.locator("#wwTsOverlay")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
  await expect(button).toBeFocused();
});

async function openKnownBasis(page) {
  await page.goto("/index.html");
  await uploadRecord(page, { station: "KTBR", date: "16/10/2026", startClock: "18:03:14.037467", triggerClock: "18:03:14.537467", rateHz: 5000, durationS: 0.6 });
  await page.locator("#mainNavRecordingDetailsBtn").click();
  const row = page.locator("#wwRdRecordingList .ww-rd-recording-item").first();
  await row.click();
  const id = await row.getAttribute("data-source-id");
  await expect(badge(page, id)).toBeVisible();
  return id;
}

test("a known time basis shows the badge (the recording's own reference) and a read-only dialog; nothing can be sent", async ({ page }) => {
  const id = await openKnownBasis(page);
  const log = countPuts(page);
  const source = await api(page, "/sources/" + id);
  expect(source.time_basis).toBe("source_timezone");
  await expect(badge(page, id)).toHaveText("UTC+08:00");        // naive clock read in the source time zone (+08:00 by policy)
  await expect(badge(page, id)).toHaveAttribute("title", "Configure recording timestamp");
  await badge(page, id).click();
  await expect(page.locator("#wwTsOverlay")).toBeVisible();
  await expect(page.locator("#wwTsOrigStart")).toHaveText("2026-10-16 18:03:14.037467");
  await expect(page.locator("#wwTsEffStart")).toHaveText(utcText(source.start_time_utc));
  await expect(page.locator("#wwTsEffTrigger")).toHaveText(utcText(source.trigger_time_utc));
  await expect(page.locator("#wwTsEffRef")).toHaveText("UTC+08:00");
  await expect(page.locator("#wwTsProvenance")).toHaveText("Recorder clock read in the source time zone (default policy)");
  await expect(page.locator("#wwTsRefStatic")).toHaveText("UTC+08:00");
  for (const selector of ["#wwTsSelect", "#wwTsApplyBtn", "#wwTsCancelBtn", "#wwTsRawBtn"]) await expect(page.locator(selector)).toBeHidden();
  await expect(page.locator("#wwTsDoneBtn")).toBeVisible();
  await expect(page.locator("#wwTsDoneBtn")).toBeFocused();
  await page.locator("#wwTsDoneBtn").click();
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
  await expect(badge(page, id)).toBeFocused();
  await badge(page, id).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
  expect(log.puts).toBe(0);
  // The backend still refuses reinterpretation of a known time basis (unchanged).
  const refused = await page.evaluate(async sourceId => (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources/" + sourceId + "/time-reference",
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offset_minutes: 480 }) })).status, id);
  expect(refused).toBe(409);
});

test("the badge names the recording's own reference for each time basis; the dialog shows its provenance read-only", async ({ page }) => {
  const id = await openKnownBasis(page);
  const labels = await page.evaluate(() => {
    const clock = "2026-03-06T10:00:00", utc = "2026-03-06T02:00:00Z";
    return {
      unknownRaw: wwTimeReferenceBadgeLabel({ time_basis: "unknown", start_time: clock, time_reference_interpretation: null }),
      unknownAssigned: wwTimeReferenceBadgeLabel({ time_basis: "unknown", start_time: clock, time_reference_interpretation: { offset_minutes: -330 } }),
      unknownUtc: wwTimeReferenceBadgeLabel({ time_basis: "unknown", start_time: clock, time_reference_interpretation: { offset_minutes: 0 } }),
      verifiedUtcZ: wwTimeReferenceBadgeLabel({ time_basis: "verified_utc", start_time: "2026-03-06T02:00:00Z", start_time_utc: utc }),
      verifiedUtcOffset: wwTimeReferenceBadgeLabel({ time_basis: "verified_utc", start_time: "2026-03-06T02:00:00+00:00", start_time_utc: utc }),
      verifiedLocal: wwTimeReferenceBadgeLabel({ time_basis: "verified_local", start_time: "2026-03-06T10:00:00.050000+05:30", start_time_utc: "2026-03-06T04:30:00.05Z" }),
      verifiedLocalNegative: wwTimeReferenceBadgeLabel({ time_basis: "verified_local", start_time: "2026-03-06T10:00:00-0500", start_time_utc: "2026-03-06T15:00:00Z" }),
      sourceZone: wwTimeReferenceBadgeLabel({ time_basis: "source_timezone", start_time: clock, start_time_utc: utc }),
      sourceZoneTriggerOnly: wwTimeReferenceBadgeLabel({ time_basis: "source_timezone", start_time: null, trigger_time: "2026-03-06T10:00:00.5", trigger_time_utc: "2026-03-06T02:00:00.5Z" }),
    };
  });
  expect(labels).toEqual({
    unknownRaw: "Raw Time", unknownAssigned: "UTC-05:30", unknownUtc: "UTC+00:00", verifiedUtcZ: "UTC+00:00", verifiedUtcOffset: "UTC+00:00",
    verifiedLocal: "UTC+05:30", verifiedLocalNegative: "UTC-05:00", sourceZone: "UTC+08:00", sourceZoneTriggerOnly: "UTC+08:00",
  });
  // A declared-offset recording (state patched in the page; the backend has no fixture for it): read-only, with its own provenance.
  await page.evaluate(sourceId => {
    const source = wwRdState.sources.find(s => s.source_id === sourceId);
    Object.assign(source, { time_basis: "verified_local", start_time: "2026-10-16T18:03:14.037467+05:30", trigger_time: "2026-10-16T18:03:14.537467+05:30",
      start_time_utc: "2026-10-16T12:33:14.037467Z", trigger_time_utc: "2026-10-16T13:03:14.537467Z" });
    wwRdRenderDetails();
  }, id);
  await expect(badge(page, id)).toHaveText("UTC+05:30");
  await badge(page, id).click();
  await expect(page.locator("#wwTsOrigStart")).toHaveText("2026-10-16 18:03:14.037467+05:30");
  await expect(page.locator("#wwTsProvenance")).toHaveText("Declared by the recording (UTC offset)");
  await expect(page.locator("#wwTsEffStart")).toHaveText("2026-10-16 12:33:14.037467 UTC");
  await expect(page.locator("#wwTsApplyBtn")).toBeHidden();
  await page.locator("#wwTsDoneBtn").click();
});

test("the dialog: content, original precision, Cancel and Escape change nothing, no request until Apply", async ({ page }) => {
  const id = await uploadClock(page, clock());
  const log = countPuts(page);
  await openTimestampModal(page, id);
  const dialog = page.locator("#wwTsOverlay [role=dialog]");
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(page.locator("#wwTsTitle")).toHaveText("Recording Timestamp");
  await expect(page.locator("#wwTsOrigStart")).toHaveText("2026-10-16 18:03:14.035400");
  await expect(page.locator("#wwTsOrigTrigger")).toHaveText("2026-10-16 18:03:14.535400");
  await expect(page.locator("#wwTsSelect")).toHaveValue("raw");
  expect(await page.locator("#wwTsSelect option").count()).toBe(106);
  expect(await page.locator("#wwTsSelect option").first().textContent()).toBe("Preserve Raw Time");
  await expect(page.locator("#wwTsEffStart")).toHaveText("2026-10-16 18:03:14.035400 (timezone unverified)");
  await expect(page.locator("#wwTsEffRef")).toHaveText("Preserve Raw Time");
  await expect(page.locator("#wwTsApplyBtn")).toBeDisabled();
  await expect(page.locator("#wwTsRawBtn")).toBeDisabled();
  await expect(page.locator("#wwTsProvenance")).toHaveText("Recorder clock unverified; time zone unknown");
  expect(await page.locator("#wwTsSelect").evaluate(el => getComputedStyle(el).fontSize)).toBe("11.2px");   // .ww-ts-select 0.7rem
  await expect(page.locator("#wwTsDoneBtn")).toBeHidden();
  // Live preview follows the selection and sends nothing.
  await page.locator("#wwTsSelect").selectOption("480");
  await expect(page.locator("#wwTsEffStart")).toHaveText("2026-10-16 10:03:14.035400 UTC");
  await expect(page.locator("#wwTsEffTrigger")).toHaveText("2026-10-16 10:03:14.535400 UTC");
  await expect(page.locator("#wwTsEffRef")).toHaveText("UTC+08:00 (user assigned)");
  await expect(page.locator("#wwTsOrigStart")).toHaveText("2026-10-16 18:03:14.035400");   // the originals never change
  // Cancel, the close button, the backdrop and Escape each discard the unapplied choice.
  for (const how of ["cancel", "close", "backdrop", "escape"]) {
    if (await page.locator("#wwTsOverlay").isHidden()) await openTimestampModal(page, id);
    await page.locator("#wwTsSelect").selectOption("-300");
    if (how === "cancel") await page.locator("#wwTsCancelBtn").click();
    if (how === "close") await page.locator("#wwTsCloseBtn").click();
    if (how === "backdrop") await page.locator("#wwTsOverlay").click({ position: { x: 4, y: 4 } });
    if (how === "escape") await page.keyboard.press("Escape");
    await expect(page.locator("#wwTsOverlay")).toBeHidden();
    await expect(badge(page, id)).toHaveText("Raw Time");
    await expect(badge(page, id)).toBeFocused();
  }
  await openTimestampModal(page, id);
  await expect(page.locator("#wwTsSelect")).toHaveValue("raw");   // reopened, the discarded choice is gone
  expect(log.puts).toBe(0);
  expect((await api(page, "/sources/" + id)).time_reference_interpretation).toBeNull();
});

const OFFSETS = [["0", "UTC+00:00"], ["480", "UTC+08:00"], ["840", "UTC+14:00"], ["345", "UTC+05:45"], ["-300", "UTC-05:00"], ["-720", "UTC-12:00"]];
test("the preview matches the backend's effective Start and Trigger for UTC and positive and negative offsets, and the originals stay", async ({ page }) => {
  const id = await uploadClock(page, clock());
  const original = await api(page, "/sources/" + id);
  for (const [minutes, label] of OFFSETS) {
    await openTimestampModal(page, id);
    await page.locator("#wwTsSelect").selectOption(minutes);
    const preview = [await page.locator("#wwTsEffStart").textContent(), await page.locator("#wwTsEffTrigger").textContent()];
    await page.locator("#wwTsApplyBtn").click();
    await expect(page.locator("#wwTsOverlay")).toBeHidden();
    await expect(badge(page, id)).toHaveText(label);
    const applied = await api(page, "/sources/" + id);
    expect(preview, label).toEqual([utcText(applied.start_time_utc), utcText(applied.trigger_time_utc)]);
    expect(applied.time_reference_interpretation.offset_minutes).toBe(Number(minutes));
    // Original metadata is untouched, and the start-to-trigger interval is preserved.
    for (const field of ["start_time", "trigger_time", "duration_seconds", "sample_count", "sampling_rates", "time_basis"]) expect(applied[field], field).toEqual(original[field]);
    const gap = Date.parse(applied.trigger_time_utc) - Date.parse(applied.start_time_utc);
    expect(gap).toBe(500);
    // Reopened, the dialog shows the current interpretation from the backend.
    await openTimestampModal(page, id);
    await expect(page.locator("#wwTsSelect")).toHaveValue(minutes);
    await expect(page.locator("#wwTsEffStart")).toHaveText(preview[0]);
    await expect(page.locator("#wwTsApplyBtn")).toBeDisabled();
    await page.locator("#wwTsCancelBtn").click();
  }
});

test("date rollover: previous month (positive offset) and next day (negative offset) match the backend", async ({ page }) => {
  for (const [patch, minutes, expectedStart] of [[{ day: 1, hour: 2 }, "480", "2026-09-30 18:03:14.035400 UTC"], [{ day: 16, hour: 23 }, "-300", "2026-10-17 04:03:14.035400 UTC"]]) {
    const id = await uploadClock(page, clock(patch));
    await openTimestampModal(page, id);
    await page.locator("#wwTsSelect").selectOption(minutes);
    await expect(page.locator("#wwTsEffStart")).toHaveText(expectedStart);
    await page.locator("#wwTsApplyBtn").click();
    await expect(page.locator("#wwTsOverlay")).toBeHidden();
    const applied = await api(page, "/sources/" + id);
    expect(utcText(applied.start_time_utc)).toBe(expectedStart);
    expect(applied.start_time.slice(0, 10)).not.toBe(applied.start_time_utc.slice(0, 10));   // the date really rolled; the original stays
  }
});

test("Apply goes through the existing flow; Preserve Raw Time resets; samples, timing and metadata are preserved; a refusal keeps the dialog open", async ({ page }) => {
  const id = await uploadClock(page, clock());
  const before = await page.evaluate(async sourceId => {
    const base = apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources/" + sourceId;
    const channels = await (await fetch(base + "/channels")).json();
    const wave = await (await fetch(base + "/waveform?channel_name=" + encodeURIComponent(channels.analog_channels[0].name))).json();
    return { time: wave.time, values: wave.values, name: channels.analog_channels[0].name };
  }, id);
  await setTimeReference(page, id, "480");
  expect((await api(page, `/sources/${id}/channels`)).timebase.trigger_time_utc).toBe("2026-10-16T10:03:14.535400Z");
  // DEC-220 Amendment 1: the effective instant in the display timezone (UTC+08:00 equals Asia/Kuala_Lumpur, so the digits read alike).
  await expect(page.locator("#wwRdDetailsBody")).toContainText("2026-10-16 18:03:14.035400");
  await expect(page.locator("#wwRdDetailsBody")).not.toContainText("user assigned");
  const after = await page.evaluate(async ([sourceId, name]) => {
    const wave = await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources/" + sourceId + "/waveform?channel_name=" + encodeURIComponent(name))).json();
    return { time: wave.time, values: wave.values };
  }, [id, before.name]);
  expect(after.values).toEqual(before.values);
  expect(after.time).toEqual(before.time);
  // Preserve Raw Time (the existing reset).
  await openTimestampModal(page, id);
  await expect(page.locator("#wwTsRawBtn")).toBeEnabled();
  await page.locator("#wwTsRawBtn").click();
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
  await expect(badge(page, id)).toHaveText("Raw Time");
  const raw = await api(page, "/sources/" + id);
  expect(raw.time_reference_interpretation).toBeNull();
  expect(raw.trigger_time_utc).toBeNull();
  // A refused change reports the backend's message, keeps the dialog open and changes nothing.
  await page.route("**/time-reference", route => route.request().method() === "PUT"
    ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ detail: { code: "invalid_time_reference", message: "Refused for the test." } }) })
    : route.fallback());
  await openTimestampModal(page, id);
  await page.locator("#wwTsSelect").selectOption("60");
  await page.locator("#wwTsApplyBtn").click();
  await expect(page.locator("#wwTsError")).toHaveText("Refused for the test.");
  await expect(page.locator("#wwTsOverlay")).toBeVisible();
  await expect(page.locator("#wwTsApplyBtn")).toBeEnabled();
  await page.unroute("**/time-reference");
  await page.locator("#wwTsCancelBtn").click();
  await expect(badge(page, id)).toHaveText("Raw Time");
});

for (const theme of ["light", "dark"]) {
  test(`badge and dialog are legible in the ${theme} theme`, async ({ page }) => {
    const id = await uploadClock(page, clock());
    await page.evaluate(name => PowerwaveTheme.setTheme(name), theme);
    await setTimeReference(page, id, "480");
    await expect(badge(page, id)).toHaveText("UTC+08:00");
    await shot(page, theme, "1-recording-details-badge");
    await badge(page, id).hover();
    await page.locator("#wwRdDetailsBody").screenshot({ path: OUT ? path.join(OUT, `${theme}-2-badge-hover.png`) : undefined }).catch(() => {});
    await openTimestampModal(page, id);
    await page.locator("#wwTsSelect").selectOption("-300");
    await shot(page, theme, "3-dialog-preview");
    const box = await page.locator("#wwTsOverlay [role=dialog]").boundingBox();
    expect(box.width).toBeLessThanOrEqual(480);
    const colours = await page.evaluate(() => {
      const dialog = getComputedStyle(document.querySelector("#wwTsOverlay [role=dialog]"));
      return { background: dialog.backgroundColor, text: getComputedStyle(document.getElementById("wwTsEffStart")).color };
    });
    expect(colours.background).not.toBe(colours.text);
    await page.locator("#wwTsCancelBtn").click();
  });
}

for (const theme of ["light", "dark"]) {
  test(`the read-only dialog for a known time basis is legible in the ${theme} theme`, async ({ page }) => {
    const id = await openKnownBasis(page);
    await page.evaluate(name => PowerwaveTheme.setTheme(name), theme);
    await shot(page, theme, "4-known-basis-badge");
    await badge(page, id).click();
    await expect(page.locator("#wwTsDoneBtn")).toBeVisible();
    await shot(page, theme, "5-known-basis-dialog-read-only");
    const box = await page.locator("#wwTsOverlay [role=dialog]").boundingBox();
    expect(box.width).toBeLessThanOrEqual(480);
    await page.locator("#wwTsDoneBtn").click();
  });
}
