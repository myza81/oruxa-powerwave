// Private reference-recording configuration for the owner-data Table specs (Table Page Redesign S0 and S3).
//
// Actual owner disturbance recordings, and anything derived from them, are confidential and are never committed. The specs that measure or
// photograph the application on those recordings therefore learn WHICH files to use from a small private JSON file that lives next to the
// recordings (or wherever TABLE_REFERENCE_RECORDINGS_FILE points), not from the repository. Without a reference directory, or without a
// valid configuration, those specs skip -- CI never runs them.
//
// Contract (a template is committed as table_reference_recordings.example.json; the real file is never committed):
//   { "recordings": { "A": { "stem": "<file name without .cfg/.dat>", "label": "<text its sidebar / list name contains>",
//                            "rows": <native sample count>, "analog": <analog channel count>, "digital": <digital channel count> }, ... } }
// The letters are neutral roles, not identifiers: A = the smallest recording of a multi-recorder event, E = a long one (tens of thousands of
// rows), F = the widest (many analog and digital channels), G = the longest (over 100,000 rows); B, C and D are further short recorders of the
// same event. Each spec asks only for the letters it uses. Every named .cfg and .dat must exist in the reference directory.
const fs = require("fs");
const path = require("path");

const CONFIG_FILE_NAME = "table_reference_recordings.json";
const ALL_KEYS = ["A", "B", "C", "D", "E", "F", "G"];

function unusable(reason) {
  return { ok: false, reason, stems: {}, labels: {}, rows: {}, analog: {}, digital: {} };
}

// dir: the reference directory (TABLE_S0_REFERENCE_DIR / TABLE_S3_REFERENCE_DIR); keys: the letters the caller needs.
function loadReferenceRecordings(dir, keys = ALL_KEYS) {
  if (!dir) return unusable("the reference directory is not set");
  const file = process.env.TABLE_REFERENCE_RECORDINGS_FILE || path.join(dir, CONFIG_FILE_NAME);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return unusable(`no readable ${CONFIG_FILE_NAME} (place it in the reference directory or set TABLE_REFERENCE_RECORDINGS_FILE)`);
  }
  const entries = parsed && parsed.recordings;
  if (!entries || typeof entries !== "object") return unusable(`${CONFIG_FILE_NAME} has no "recordings" object`);
  const result = { ok: true, reason: "", stems: {}, labels: {}, rows: {}, analog: {}, digital: {} };
  for (const key of keys) {
    const entry = entries[key];
    const count = (value) => Number.isInteger(value) && value >= 0;
    if (!entry || typeof entry.stem !== "string" || !entry.stem || typeof entry.label !== "string" || !entry.label || !Number.isInteger(entry.rows) || entry.rows <= 0 || !count(entry.analog) || !count(entry.digital)) {
      return unusable(`${CONFIG_FILE_NAME} has no complete entry for recording ${key}`);
    }
    if (!fs.existsSync(path.join(dir, entry.stem + ".cfg")) || !fs.existsSync(path.join(dir, entry.stem + ".dat"))) {
      return unusable(`the .cfg/.dat pair configured for recording ${key} is not in the reference directory`);
    }
    result.stems[key] = entry.stem;
    result.labels[key] = entry.label;
    result.rows[key] = entry.rows;
    result.analog[key] = entry.analog;
    result.digital[key] = entry.digital;
  }
  return result;
}

module.exports = { loadReferenceRecordings, CONFIG_FILE_NAME, ALL_KEYS };
