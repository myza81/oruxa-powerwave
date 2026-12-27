// Test-only reference for the shared CSS authority after HCG retired RD Sort.
// A visible native select/label in the existing RD toolbar permits computed
// normal/focus comparisons without restoring any production sorting control.
async function installRecordingDetailsStyleProbe(page) {
  await page.evaluate(() => {
    if (document.getElementById('ic03RdSortProbe')) return;
    const host = document.querySelector('#pageRecordingDetails .ww-rd-toolbar');
    if (!host) throw new Error('Recording Details toolbar is unavailable');
    const label = document.createElement('label');
    label.className = 'ww-rd-sort-label'; label.htmlFor = 'ic03RdSortProbe';
    label.textContent = 'Shared style probe';
    const select = document.createElement('select');
    select.id = 'ic03RdSortProbe'; select.className = 'ww-rd-sort';
    const option = document.createElement('option');
    option.textContent = 'Name (A–Z)'; select.append(option);
    const row = document.createElement('div');
    row.id = 'ic03RdRowProbe'; row.className = 'ww-rd-recording-item';
    row.tabIndex = 0; row.setAttribute('aria-selected', 'false');
    row.textContent = 'Shared base row style';
    // HCG deliberately adds hierarchy indentation to actual recording rows.
    // Compare the unchanged base class outside that structure, not that indent.
    const list = document.createElement('div');
    list.id = 'ic03RdListProbe'; list.className = 'ww-rd-recording-list';
    // HCG also removes its own top inset for sticky headers. The base list
    // inset remains authoritative for the accepted non-HCG Calc navigator.
    host.append(label, select, row, list);
  });
}
module.exports = { installRecordingDetailsStyleProbe };
