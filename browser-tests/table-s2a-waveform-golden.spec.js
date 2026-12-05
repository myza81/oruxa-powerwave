// Table Page Redesign, Slice S2a -- the Waveform Available Channels sidebar, compared byte for byte with the markup the
// PRE-S2a code produced.
//
// `browser-tests/golden/table-s2a-waveform-sidebar.s1.json` was captured from the S1 commit (8e27c04), i.e. before the shared
// renderer learned about rendering contexts, with TABLE_S2A_WRITE_GOLDEN=1 and this same spec. Every run since compares the
// sidebar's innerHTML (source ids normalised) in three states: freshly rendered, after one analog row is activated, and
// filtered by a search. Any change to the Waveform sidebar's DOM, grouping, order, columns, badges, labels or state classes fails here.
//
// The golden file is regenerated ONLY from a commit that is known to be the approved Waveform reference, never to make a
// failing run pass.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { routeConfig } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const GOLDEN = path.join(__dirname, "golden", "table-s2a-waveform-sidebar.s1.json");
const WRITE = process.env.TABLE_S2A_WRITE_GOLDEN === "1";

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];
const RECORDINGS = [
  { station: "STN_A", trigger: "10:05:00.500000", file: "first" },
  { station: "STN_B", trigger: "10:05:00.600000", file: "second" },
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

// Source ids are per-run identifiers; everything else in the markup is deterministic.
function normalise(html) {
  const ids = new Map();
  return html.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|src-[0-9a-z]+/g, (id) => {
    if (!ids.has(id)) ids.set(id, `<SOURCE-${ids.size + 1}>`);
    return ids.get(id);
  });
}

test("the Waveform sidebar markup is identical to the pre-S2a (S1) markup in its rendered, activated and searched states", async ({ page }) => {
  await routeConfig(page);
  await page.goto("/index.html");
  for (const recording of RECORDINGS) await upload(page, recording);
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await expect(page.locator("#channelGroups details.source-recording")).toHaveCount(2);

  const panel = () => page.evaluate(() => document.getElementById("channelsPanel").innerHTML);
  const captured = {};
  captured.rendered = normalise(await panel());

  // activate the first analog row of the first recording: aria-pressed, class and label change, nothing else
  const first = page.locator("#channelGroups details.source-recording").first().locator('tr.channel-row--toggle[data-channel-name="V1"]');
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(1);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll("#channelGroups tr[aria-pressed='true']").length)).toBe(1);
  captured.activated = normalise(await panel());

  await page.locator("#channelSearch").fill("v2");
  await expect(page.locator("#channelSearchCount")).toContainText("of");
  captured.searched = normalise(await page.evaluate(() => document.getElementById("channelsPanel").innerHTML));

  if (WRITE) {
    fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
    fs.writeFileSync(GOLDEN, JSON.stringify(captured, null, 1) + "\n");
    return;
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
  expect(captured.rendered).toBe(golden.rendered);
  expect(captured.activated).toBe(golden.activated);
  expect(captured.searched).toBe(golden.searched);
});
