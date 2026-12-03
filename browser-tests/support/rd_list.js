// Recording Details groups its recordings by event date and substation (Hierarchical Channel Grouping), so the DOM
// order of `.ww-rd-recording-item` is no longer upload order and two recordings of one substation start collapsed.
// Specs that treat the list as "the recording I just uploaded" use these helpers instead of `.first()` / `.last()`.
const RD_ITEM = "#wwRdRecordingList .ww-rd-recording-item";

// Open every date and substation group (the page's own Expand all control).
async function expandAllRecordings(page) {
  const button = page.locator("#wwRdExpandAll");
  if (await button.isVisible()) await button.click();
}

// The most recently uploaded recording: `wwRdState.sources` is kept in upload order.
async function newestSourceId(page) {
  return page.evaluate(() => {
    const sources = (typeof wwRdState !== "undefined" && wwRdState.sources) || [];
    return sources.length ? sources[sources.length - 1].source_id : null;
  });
}

// The row of a recording, with every group open so that it is visible and clickable.
async function recordingRow(page, sourceId) {
  await expandAllRecordings(page);
  return page.locator(`${RD_ITEM}[data-source-id="${sourceId}"]`);
}

async function newestRecordingRow(page) {
  return recordingRow(page, await newestSourceId(page));
}

module.exports = { RD_ITEM, expandAllRecordings, newestSourceId, recordingRow, newestRecordingRow };
