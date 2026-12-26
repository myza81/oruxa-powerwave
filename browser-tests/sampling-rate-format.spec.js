// Real-browser regression for the Recording Events "Sampling Rate(s)"
// display fix (owner UAT, 2026-09-10): a CSV/Excel source with a genuine
// 60-second sample interval showed "0.0166666666667 Hz" -- audited and
// confirmed NOT a derivation bug (1/60 Hz is the mathematically correct
// rate for 60s-spaced samples; see
// backend/tests/test_preparation_conversion_service.py::TestSamplingMetadata::test_sixty_second_interval_source_derives_one_sixtieth_hz).
// Only the frontend's own formatSamplingRate() needed a display-precision
// fix (frontend/index.html). See data-issues-panel.spec.js's own header
// comment for the shared setup convention this reuses (CSV upload +
// column roles + Time Axis save driven through the app's own existing
// functions, not the full wizard UI, to keep this test focused on the
// actual subject).

const { test, expect } = require("./support/test");
const { newestRecordingRow } = require("./support/rd_list");

const CSV_CONTENT = [
  "2026-08-31 13:00:00,0",
  "2026-08-31 13:01:00,1",
  "2026-08-31 13:02:00,2",
  "2026-08-31 13:03:00,3",
  "2026-08-31 13:04:00,4",
].join("\n") + "\n";

test("Recording Events Sampling Rate(s): a genuine 1/60 Hz rate renders cleanly, without a floating-point tail", async ({ page }) => {
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

  let sourceId;

  await test.step("Upload a CSV with a genuine 60s sample interval", async () => {
    await page.goto("/index.html");
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();

    await page.locator("#wwRdUploadBtn").first().click();
    await expect(page.locator("#uploadModalOverlay")).toBeVisible();
    await page.locator("#uploadModalFormatSelect").selectOption("csv");
    await page.locator("#uploadModalFile_0").setInputFiles({
      name: "sixty-second-interval.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(CSV_CONTENT),
    });
    await page.locator("#uploadModalSubmitBtn").click();
    await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });

    // D3-UAT-001 (setup only): Upload & Prepare now opens Data Preparation itself, so the step that used to click the uploaded file's list row
    // and open it programmatically is no longer needed. Nothing this test asserts has changed.
    await expect(page.locator("#pageDataPreparation")).toBeVisible();
  });

  await test.step("Configure column roles + Time Axis via the app's own existing functions", async () => {
    await page.evaluate(async () => {
      await wwDataPrepSetColumnRole(0, "time_axis");
      await wwDataPrepSetColumnRole(1, "waveform");
    });
    await page.evaluate(async () => {
      const response = await fetch(
        wwDataPrepSourceUrl("/working/time-axis"),
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            column_indices: [0], interpreter_id: "absolute_datetime",
            unit: null, interval_seconds: null, options: {}, confirmed: true,
          }),
        }
      );
      if (!response.ok) throw new Error("Time Axis save failed: " + (await response.text()));
      wwDataPrep.timeAxisSummary = await response.json();
      await wwDataPrepFetchPreview();
    });
    await expect(page.locator("#wwDataPrepConvertBtn")).toBeEnabled();
  });

  await test.step("Convert to a real Powerwave source", async () => {
    // wwDataPrepConvert() itself navigates into the Waveform page on
    // success (openRecordingForAnalysis()) -- POST directly and read the
    // real source_id back, the same call the Convert button's own click
    // handler makes, then apply the SAME post-success side effects
    // (refreshAllSourceViews + navigate) so this is not a second,
    // divergent conversion path.
    sourceId = await page.evaluate(async () => {
      const response = await fetch(wwDataPrepSourceUrl("/convert"), { method: "POST" });
      if (!response.ok) throw new Error("Convert failed: " + (await response.text()));
      const body = await response.json();
      await refreshAllSourceViews();
      openRecordingForAnalysis(body.source_id);
      return body.source_id;
    });
    expect(sourceId).toBeTruthy();
    await expect(page.locator("#workspaceRow")).toBeVisible();
  });

  await test.step("The shared source summary line still shows a non-zero fractional sampling rate (no longer in the Waveform sidebar)", async () => {
    // wwFormatCompactSamplingRate() fix (owner UAT, 2026-09-10): this
    // surface used to round any sub-1Hz rate to a misleading "0 Hz" --
    // now delegates to the same shared formatter Recording Events uses
    // below 1000 Hz, so both surfaces render the identical clean value
    // for this source (acceptable per the task's own "It is acceptable
    // if both render exactly 0.01667 Hz").
    // HCG UAT refinement 01: the Waveform sidebar no longer renders the characteristics line; the same
    // shared formatter (wwFormatSourceSummaryLine) still feeds Event Reconstruction, so assert it directly.
    await expect(page.locator(`details.source-recording[data-source-id="${sourceId}"] .source-recording-meta`)).toHaveCount(0);
    const text = await page.evaluate(async (id) => {
      const list = await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources")).json();
      return wwFormatSourceSummaryLine(list.find((s) => s.source_id === id));
    }, sourceId);
    expect(text).toContain("0.01667 Hz");
    expect(text).not.toContain("0 Hz");
  });

  await test.step("Back on Recordings: the Sampling Rate(s) shown for the recording is a clean value, no floating-point tail", async () => {
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    // D3-UAT-001 (assertion migrated to the current UI, intent unchanged): the retired Recording Events table cell `td.recording-sampling-rates-cell`
    // no longer exists. The same shared formatter's value is shown in the Recording Details row's compact line ("FORMAT · duration · rate"), which is what
    // the COMTRADE step below also reads. The rate must still be exactly this clean value, with no raw floating-point tail.
    const expandAll = page.locator("#wwRdExpandAll");
    if (await expandAll.isVisible()) await expandAll.click();

    const row = page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${sourceId}"]`);
    await expect(row).toBeVisible();

    const meta = row.locator(".ww-rd-recording-item-meta");
    await expect(meta).toContainText("0.01667 Hz");
    const text = await meta.textContent();
    const rate = text.split(" · ").map((part) => part.trim()).find((part) => / Hz$/.test(part));   // the Sampling Rate(s) part of the line
    expect(rate).toBe("0.01667 Hz");
    // The actual reported bug: a raw floating-point tail this long.
    expect(text).not.toContain("0.0166666666667");
    expect(rate.replace(" Hz", "").replace(/^\d*\.?/, "").length).toBeLessThanOrEqual(5);
  });

  await test.step("An integer-like COMTRADE rate still renders cleanly alongside it", async () => {
    // Reuses the existing synth_ascii COMTRADE fixture (4000 Hz, exact) --
    // proves the fix does not regress the already-correct integer path.
    const path = require("path");
    const FIXTURES = path.join(__dirname, "..", "backend", "tests", "fixtures", "comtrade");
    await page.locator("#wwRdUploadBtn").click();
    await expect(page.locator("#uploadModalOverlay")).toBeVisible();
    await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, "synth_ascii.cfg"));
    await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, "synth_ascii.dat"));
    await page.locator("#uploadModalSubmitBtn").click();
    await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });

    // The newest recording -- the one just uploaded. (`.last()` on the rows is no longer upload order: Recording Details groups by event date and
    // substation, and the already-converted CSV source also carries data-source-kind="comtrade", so the helper that reads upload order is used.)
    const row = await newestRecordingRow(page);
    await expect(row).toBeVisible();
    await expect(row.locator(".ww-rd-recording-item-meta")).toContainText("4000 Hz");
  });

  await test.step("Zero unexpected console/page errors", async () => {
    expect(consoleErrors, `Unexpected console/page errors:\n${consoleErrors.join("\n")}`).toEqual([]);
  });
});
