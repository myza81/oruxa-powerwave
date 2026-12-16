// D3-S3 (ER-D3) test support: synthetic CSV recordings with NO physical time scale, brought in through the SUPPORTED preparation workflow of the real backend
// (upload, header row, data region, column roles, Time-Axis interpreter, convert) driven over its HTTP API. Nothing about the importer is bypassed. FIXTURES are
// synthetic (DEC-222). The interpreter is `sample_index` (the file's own index column, kept exactly) or `row_order` (no column; rows numbered from 1, offered by the
// server only while the closed-by-default ingestion gate is open).
const { BACKEND_PORT } = require("./relay_import_helpers");

const base = (workspace) => `http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}`;

// The file's own index column with a gap and a repeated value, so the three counts differ: `rows` samples, a native index span of `span + 1`, and
// `rows - distinct` repeats. Returns { csv, indices, rows }.
function indexedCsv({ start = 5000, rows = 300, gapAt = 200, gap = 40, repeatAt = 150, header = "Index,IA,VA" } = {}) {
  const indices = [];
  for (let i = 0; i < rows - 1; i += 1) indices.push(start + i + (i >= gapAt ? gap : 0));
  indices.splice(repeatAt, 0, indices[repeatAt - 1]);
  const lines = [header];
  indices.forEach((index, n) => lines.push(`${index},${(100 * Math.sin(n / 12)).toFixed(3)},${(60 * Math.sin(n / 12 + 1)).toFixed(3)}`));
  return { csv: lines.join("\n") + "\n", indices, rows: indices.length };
}

// A file with NO index column at all (Row order).
function rowsOnlyCsv({ rows = 120, header = "IA,VA" } = {}) {
  const lines = [header];
  for (let n = 0; n < rows; n += 1) lines.push(`${(100 * Math.sin(n / 12)).toFixed(3)},${(60 * Math.sin(n / 12 + 1)).toFixed(3)}`);
  return { csv: lines.join("\n") + "\n", rows };
}

async function put(page, root, url, data) {
  const response = await page.request.put(url, { data });
  if (!response.ok()) throw new Error(`PUT ${url.replace(root, "")} refused: ${response.status()} ${await response.text()}`);
  return response.json();
}

// Upload and configure up to (not including) the conversion. -> { workspace, root, prep, preparationId }
async function prepareIndexCsv(page, { filename = "index.csv", csv, rowOrder = false, columns = [{ quantity: "Current", unit: "A" }, { quantity: "Voltage", unit: "V" }] }) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const root = base(workspace);
  const upload = await page.request.post(`${root}/preparation-sources`, { multipart: { csv_file: { name: filename, mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") } } });
  if (!upload.ok()) throw new Error("CSV upload refused: " + upload.status() + " " + (await upload.text()));
  const preparationId = (await upload.json()).source_id;
  const prep = `${root}/preparation-sources/${preparationId}`;
  await put(page, root, `${prep}/working/header`, { row_number: 1 });
  await put(page, root, `${prep}/working/data-region`, { start_row: 2, end_mode: "source_end" });
  const first = rowOrder ? 0 : 1;               // the first value column; column 0 is the index column unless Row order is used
  if (!rowOrder) await put(page, root, `${prep}/working/columns/0/role`, { role: "time_axis" });
  for (const [offset, column] of columns.entries()) {
    const index = first + offset;
    await put(page, root, `${prep}/working/columns/${index}/role`, { role: "waveform" });
    await put(page, root, `${prep}/working/columns/${index}/engineering-quantity`, { engineering_quantity: column.quantity });
    await put(page, root, `${prep}/working/columns/${index}/measured-unit`, { measured_unit: column.unit });
  }
  return { workspace, root, prep, preparationId };
}

async function configureIndexAxis(page, prepared, { rowOrder = false } = {}) {
  const body = rowOrder ? { interpreter_id: "row_order", column_indices: [], confirmed: true } : { interpreter_id: "sample_index", column_indices: [0], confirmed: true };
  const response = await page.request.put(`${prepared.prep}/working/time-axis`, { data: body });
  return { status: response.status(), body: response.ok() ? await response.json() : await response.text() };
}

// Whole workflow, converted. -> { sourceId, summary, preparationId }
async function createIndexRecording(page, options) {
  const prepared = await prepareIndexCsv(page, options);
  const axis = await configureIndexAxis(page, prepared, { rowOrder: !!options.rowOrder });
  if (axis.status !== 200) throw new Error("time axis refused: " + axis.status + " " + JSON.stringify(axis.body));
  const converted = await page.request.post(`${prepared.prep}/convert`);
  if (!converted.ok()) throw new Error("CSV conversion refused: " + converted.status() + " " + (await converted.text()));
  const summary = await converted.json();
  return { sourceId: summary.source_id, summary, preparationId: prepared.preparationId };
}

// An Excel workbook (sheet "Data": an index column and one Current column, no header row), built with the backend's own openpyxl so no extra npm package is
// needed, brought in through the SAME supported preparation workflow as the CSV. -> { sourceId, summary, preparationId }
function indexedWorkbook(rows) {
  const { execFileSync } = require("child_process");
  const script = ["import sys, io, json", "from openpyxl import Workbook", "wb = Workbook(); wb.active.title = 'Data'",
    "for row in json.loads(sys.argv[1]): wb.active.append(row)", "buf = io.BytesIO(); wb.save(buf); sys.stdout.buffer.write(buf.getvalue())"].join("\n");
  return execFileSync(process.env.PW_PYTHON || "python", ["-I", "-c", script, JSON.stringify(rows)], { maxBuffer: 16 * 1024 * 1024 });
}

async function createIndexExcelRecording(page, { filename = "index.xlsx", rows }) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const root = base(workspace);
  const upload = await page.request.post(`${root}/preparation-sources`, {
    multipart: { excel_file: { name: filename, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: indexedWorkbook(rows) } },
  });
  if (!upload.ok()) throw new Error("Excel upload refused: " + upload.status() + " " + (await upload.text()));
  const preparationId = (await upload.json()).source_id;
  const prep = `${root}/preparation-sources/${preparationId}`;
  await put(page, root, `${prep}/working/columns/0/role`, { role: "time_axis" });
  await put(page, root, `${prep}/working/columns/1/role`, { role: "waveform" });
  await put(page, root, `${prep}/working/columns/1/engineering-quantity`, { engineering_quantity: "Current" });
  await put(page, root, `${prep}/working/columns/1/measured-unit`, { measured_unit: "A" });
  await put(page, root, `${prep}/working/time-axis`, { interpreter_id: "sample_index", column_indices: [0], confirmed: true });
  const converted = await page.request.post(`${prep}/convert`);
  if (!converted.ok()) throw new Error("Excel conversion refused: " + converted.status() + " " + (await converted.text()));
  const summary = await converted.json();
  return { sourceId: summary.source_id, summary, preparationId };
}

module.exports = { indexedCsv, rowsOnlyCsv, prepareIndexCsv, configureIndexAxis, createIndexRecording, createIndexExcelRecording };
