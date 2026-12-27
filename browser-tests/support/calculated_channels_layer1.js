// Layer 1 navigation through the real visible controls (the view selector, the category list and the operation items), shared by the specs
// that start from the Calculated Channels workspace. Operation items launch their configuration directly: there is no Configure Operation step.
const { expect } = require('@playwright/test');

const tab = (page, view) => page.locator(view === 'saved' ? '#wwCcViewSavedTab' : '#wwCcViewNewTab');
async function showView(page, view) {
  const control = tab(page, view);
  if ((await control.getAttribute('aria-selected')) !== 'true') await control.click();
  await expect(control).toHaveAttribute('aria-selected', 'true');
}
const showNew = page => showView(page, 'new');
const showSaved = page => showView(page, 'saved');
// Reach an operation item through the category list (All Operations lists every one of the 14) and return its locator.
async function operationItem(page, id) {
  const item = page.locator(`[data-cc-operation="${id}"]`);
  if (!(await item.isVisible())) {
    await showNew(page);
    if (await page.locator('#wwCcOperationsSearch').inputValue()) await page.locator('#wwCcOperationsSearch').fill('');
    await page.locator('[data-cc-category="all"]').click();
  }
  return item;
}
// Choose an operation: its configuration opens immediately (Layer 2 when the gate is on, the accepted legacy builder otherwise).
async function openOperation(page, id) {
  await (await operationItem(page, id)).click();
}
// Channel Information is collapsed inside the Waveform Preview card; open it (the choice is remembered for the page's lifetime).
async function openInformation(page) {
  const toggle = page.locator('#wwCcInformationToggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}
module.exports = { showView, showNew, showSaved, operationItem, openOperation, openInformation };
