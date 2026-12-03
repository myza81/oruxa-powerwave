// Recording Details > Recording Timestamp: the badge after the Start time value opens the dialog over the existing time-reference flow.
const { expect } = require("@playwright/test");

const badge = (page, sourceId) => page.locator(`.ww-rd-time-badge[data-ww-ts-open="${sourceId}"]`);

async function openTimestampModal(page, sourceId) {
  await badge(page, sourceId).click();
  await expect(page.locator("#wwTsOverlay")).toBeVisible();
}

// value: "raw" (Preserve Raw Time) or the offset in minutes as a string ("0", "480", "-300", ...). Applies through the dialog's Apply button.
async function setTimeReference(page, sourceId, value) {
  await openTimestampModal(page, sourceId);
  await page.locator("#wwTsSelect").selectOption(value);
  await page.locator("#wwTsApplyBtn").click();
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
}

module.exports = { badge, openTimestampModal, setTimeReference };
