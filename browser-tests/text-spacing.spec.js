// Composed-label word spacing (owner UAT, 2026-09-27): "Default
// ContextV<sub>AB</sub>" in the created-success banner and "RMS(" in
// readable operation text.
//
// Root cause: a name built as ordinary text + a rich symbol
// ("Default Context " + <span class="ww-electrical-symbol">) placed as bare
// children of a flex/grid container -- each text run becomes its own
// anonymous flex item and its edge whitespace is trimmed. The DOM text still
// reads "Default Context VAB", so textContent assertions passed. Fix: every
// label mixing words with rich markup is ONE inline unit, wwRichLabelHtml().
//
// Everything here is measured on rendered GLYPHS (support/
// text_spacing_helpers.js), never only on textContent. Real backend + real
// frontend, no mocks.

const { test, expect } = require("./support/test");
const path = require("path");
const { expectTrueSubscripts } = require("./support/electrical_notation_helpers");
const {
  wordBoundaryGeometry, expectWordSpacingPreserved, findFlexWhitespaceLoss, expectNoFlexWhitespaceLoss,
} = require("./support/text_spacing_helpers");
const { ensureContextSelected } = require("./support/engineering_context_helpers");

const FIXTURES = path.join(__dirname, "..", "backend", "tests", "fixtures", "comtrade");

async function upload(page, cfg, dat) {
  await page.goto("/index.html");
  await page.locator("#wwRdUploadBtn").first().click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, cfg));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, dat));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible();
}
// Bare VA/VB/VC -> one rootless bay, "Default Context" (A/B/C).
const uploadDefaultContext = (page) => upload(page, "phasor_bare_three_phase.cfg", "phasor_smoke_three_phase.dat");
// KPDN1 (R/Y/B), MCRS (A/B/C) and a lone AMBG_VB in one file (DEC-118).
const uploadMixedConventions = (page) => upload(page, "phase_convention_mixed.cfg", "phase_convention_mixed.dat");

// The rendered boundary whose left-hand text ends with `before` and whose
// next glyph is `after` -- e.g. ("Context", "V") or ("RMS", "(").
async function boundary(locator, before, after) {
  const [measured] = await wordBoundaryGeometry(locator);
  // context = "<up to 14 chars before>|<next glyph>"
  const b = measured.boundaries.find((x) => x.context.slice(-1) === after && x.context.slice(-2, -1) === "|" &&
    x.context.slice(0, -2).trimEnd().endsWith(before));
  expect(b, `${measured.text}: boundary "${before}|${after}"`).toBeTruthy();
  return b;
}
async function expectSpaceBetween(locator, before, after) {
  const b = await boundary(locator, before, after);
  expect(b.spaced, `DOM space before "${after}"`).toBe(true);
  expect(b.gapSpaces, `"${before} ${after}" renders one space`).toBeGreaterThan(0.6);
  expect(b.gapSpaces, `"${before} ${after}" not an oversized gap`).toBeLessThan(1.6);
}

test.describe("Composed labels keep their word spacing", () => {
          test("Analysis and Compliance: symbol labels and composed rows keep their spacing (R/Y/B and A/B/C)", async ({ page }) => {
    await uploadMixedConventions(page);
    const contexts = await page.evaluate(async () => {
      const url = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/engineering-contexts";
      return Object.fromEntries((await (await fetch(url)).json()).map((c) => [c.display_name, c.id]));
    });
    await page.locator("#mainNavAnalysisBtn").click();
    await expect(page.locator("#pageAnalysis")).toBeVisible();

    // Phasor values (V<sub>R</sub>) in both bays.
    for (const bay of ["KPDN1", "MCRS"]) {
      await ensureContextSelected(page, page.locator("#wwPhasorContextSelect"), contexts[bay]);
      await expect(page.locator("#wwPhasorValuesList .ww-electrical-symbol")).toHaveCount(6); // 3 V + 3 I
      await expectNoFlexWhitespaceLoss(page, "#pageAnalysis");
    }

    // Sequence: V<sub>2</sub> / V<sub>1</sub> ratios, a " / " between two symbols.
    await page.locator("#wwAnalysisTypeSequenceBtn").click();
    await ensureContextSelected(page, page.locator("#wwSequenceContextSelect"), contexts.KPDN1);
    const ratio = page.locator("#wwSequenceRatiosList .ww-phasor-role-label > .ww-rich-label");
    await expect(ratio.first()).toHaveText("V2 / V1");
    await expectWordSpacingPreserved(ratio);
    await expectTrueSubscripts(page.locator("#wwSequenceValuesList .ww-electrical-symbol"));
    await expectNoFlexWhitespaceLoss(page, "#pageAnalysis");

    // Distance Manual Input: "V<sub>A</sub> magnitude".
    await page.locator("#wwAnalysisTypeDistanceBtn").click();
    await page.locator("#wwDistanceInputSourceManualBtn").click();
    const distanceLabel = page.locator("#wwDistanceManualV1Label");
    await expect(distanceLabel).toHaveText("VA magnitude");
    await expectWordSpacingPreserved(distanceLabel, { count: 1 });
    await expectSpaceBetween(distanceLabel, "A", "m");
    await expectNoFlexWhitespaceLoss(page, "#pageAnalysis");

    // Compliance (DEC-167): the required voltages of the active Reference,
    // "V<sub>R</sub> — fundamental RMS needs preparation".
    const workspaceId = await page.evaluate(() => localStorage.getItem("powerwave.workspaceId"));
    const base = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || "8000"}/api/v1/workspaces/${encodeURIComponent(workspaceId)}`;
    const profile = await page.request.post(`${base}/reference-profiles`, { data: {
      name: "Spacing reference", category: "grid_requirement",
      assessment_definition: { representation: "phase_ground_rms", phase_treatment: "each_phase" },
      unit: "kV", display_start_time: 0, display_end_time: 3, evaluation_start_time: 0, evaluation_end_time: 3, tolerance: 0,
      lower_boundary: { segments: [{ start_time: 0, end_time: 3, start_value: 0.9, end_value: 0.9, segment_type: "constant" }] },
      upper_boundary: null, metadata: {},
    } });
    await page.request.post(`${base}/reference-layers`, { data: { profile_id: (await profile.json()).id, visible: true } });
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#mainNavComplianceBtn").click();
    await expect(page.locator("#wwComplianceGroupField")).toBeVisible();
    const groupLabel = (await page.locator("#wwComplianceGroupSelect option").allTextContents()).find((t) => t.startsWith("KPDN1"));
    await page.locator("#wwComplianceGroupSelect").selectOption({ label: groupLabel });
    const members = page.locator(".ww-compliance-member-list li");
    await expect(members).toHaveCount(3);
    await expect(members.first()).toContainText("VR — ");
    await expectWordSpacingPreserved(members.locator(".ww-rich-label"), { count: 3 });
    await expectNoFlexWhitespaceLoss(page, "#pageCompliance");
  });
});
