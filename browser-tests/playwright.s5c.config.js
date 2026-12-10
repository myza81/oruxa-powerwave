// S5c scale-test Playwright configuration (test support only). It reuses the project's Playwright infrastructure unchanged and differs from
// playwright.config.js in ONE thing: the backend that the browser talks to is the REAL application (same create_app factory, routes and limits) started by
// `table_s5c_bench.bench_server` with a SYNTHETIC fixture already registered in a named workspace, so a browser can drive fixtures far larger than a COMTRADE
// upload. Everything else (frontend static server, ports, transport shim) is the existing one.
//
//   TABLE_S5C_FIXTURE   F0 F1 F2 F3 F4 F5 W1a W1b W2 W3   (default F0)
//   TABLE_S5C_CHANNELS  channels per recording for the F1.. family (default 4)
//   TABLE_SYNC_*        the application's own resource variables, passed through unchanged (an alternative configuration is labelled as such by the caller)
//   PW_BACKEND_PORT / PW_FRONTEND_PORT / PW_PYTHON / PW_FRONTEND_DIR as for playwright.config.js
const path = require("path");
const base = require("./playwright.config.js");

const REPO_ROOT = path.resolve(__dirname, "..");
const BACKEND_PORT = process.env.PW_BACKEND_PORT || "8000";
const FRONTEND_PORT = process.env.PW_FRONTEND_PORT || "8101";
const PYTHON = process.env.PW_PYTHON || "python3";
const FIXTURE = process.env.TABLE_S5C_FIXTURE || "F0";
const CHANNELS = process.env.TABLE_S5C_CHANNELS || "4";
const WORKSPACE = "ws-s5c";

const [backend, frontend] = base.webServer;
module.exports = {
  ...base,
  testMatch: ["table-s5c-*.spec.js", "table-s5c6-*.spec.js"],
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  timeout: 600_000,
  // Frame-pacing experiments: the headless shell composites in software. TABLE_S5C_CHANNEL=chromium selects the full browser in its new headless mode; TABLE_S5C_CHROMIUM_ARGS is a JSON array.
  use: { ...base.use, ...(process.env.TABLE_S5C_CHANNEL ? { channel: process.env.TABLE_S5C_CHANNEL } : {}), launchOptions: { args: JSON.parse(process.env.TABLE_S5C_CHROMIUM_ARGS || "[]") } },
  webServer: [
    {
      ...backend,
      command: `${PYTHON} -W ignore -m table_s5c_bench.bench_server --port ${BACKEND_PORT} --fixture ${FIXTURE} --workspace ${WORKSPACE} --channels ${CHANNELS} --cors http://127.0.0.1:${FRONTEND_PORT},http://localhost:${FRONTEND_PORT}`,
      cwd: path.join(REPO_ROOT, "backend", "tests"),
      env: { ...process.env, PYTHONPATH: "..", ...(backend.env || {}) },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    { ...frontend, reuseExistingServer: false },
  ],
};
