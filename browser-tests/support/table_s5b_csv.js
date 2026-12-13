// Genuine CSV recordings for the S5b closure specs: the SUPPORTED preparation flow of the real backend (upload a CSV, assign the column roles, choose the Time-Axis
// interpreter, convert) driven through its HTTP API -- no importer or backend behaviour is bypassed or changed. A recording made this way is an ordinary workspace
// recording; the page picks it up on its next load (call `reload` / navigate). FIXTURES are synthetic (DEC-222).
const { BACKEND_PORT } = require("./relay_import_helpers");

const base = (workspace) => `http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}`;

// csv: the file text (first line a header). valueColumns: how many waveform columns follow the time column. interpreter: the Time-Axis interpreter id
// (`time_of_day`, `absolute_datetime`, `elapsed_numeric`, `repeated_timestamp_precision_loss`, ...). columns: optional [{ quantity, unit }]. -> { sourceId, summary }
async function createCsvSource(page, { filename, csv, interpreter, valueColumns = 1, intervalSeconds, unit, options, columns }) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const root = base(workspace);
  const upload = await page.request.post(`${root}/preparation-sources`, { multipart: { csv_file: { name: filename, mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") } } });
  if (!upload.ok()) throw new Error("CSV upload refused: " + upload.status() + " " + (await upload.text()));
  const sourceId = (await upload.json()).source_id;
  const prep = `${root}/preparation-sources/${sourceId}`;
  const put = async (url, data) => {
    const response = await page.request.put(url, { data });
    if (!response.ok()) throw new Error(`PUT ${url.replace(root, "")} refused: ${response.status()} ${await response.text()}`);
  };
  await put(`${prep}/working/columns/0/role`, { role: "time_axis" });
  for (let column = 1; column <= valueColumns; column += 1) await put(`${prep}/working/columns/${column}/role`, { role: "waveform" });
  // optional per-column Engineering Quantity and Measured Unit: [{ quantity, unit }] for the value columns 1..n (the quantity first: a unit is valid only for the quantity it belongs to)
  for (const [index, column] of (columns || []).entries()) {
    await put(`${prep}/working/columns/${index + 1}/engineering-quantity`, { engineering_quantity: column.quantity });
    await put(`${prep}/working/columns/${index + 1}/measured-unit`, { measured_unit: column.unit });
  }
  const axis = { interpreter_id: interpreter, column_indices: [0], confirmed: true, options: options || {} };
  if (intervalSeconds !== undefined) axis.interval_seconds = intervalSeconds;
  if (unit !== undefined) axis.unit = unit;
  await put(`${prep}/working/time-axis`, axis);
  const converted = await page.request.post(`${prep}/convert`);
  if (!converted.ok()) throw new Error("CSV conversion refused: " + converted.status() + " " + (await converted.text()));
  const summary = await converted.json();
  return { sourceId: summary.source_id, summary };
}

const get = async (page, suffix) => {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const response = await page.request.get(`${base(workspace)}${suffix}`);
  return { status: response.status(), body: response.ok() ? await response.json() : await response.text() };
};

const post = async (page, suffix, data) => {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const response = await page.request.post(`${base(workspace)}${suffix}`, { data });
  return { status: response.status(), body: response.ok() ? await response.json() : await response.text() };
};

module.exports = { createCsvSource, get, post };
