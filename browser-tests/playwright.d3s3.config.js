// D3-S3 (ER-D3) Playwright configuration (test support only). It is playwright.config.js unchanged except for ONE thing: the isolated, throw-away TEST backend
// is started with the closed-by-default index-recording ingestion gate OPEN (INDEX_RECORDING_INGESTION_ENABLED), exactly as the base config opens the BEN5K and
// manual nominal-frequency test gates. The default config keeps the gate closed, so the whole existing suite doubles as the gate-closed regression run.
// Nothing under compose, scripts, workflows or the container entrypoint sets this variable; the gate stays closed in every deployed environment.
//
//   PW_BROWSERS   comma list of chromium,firefox,webkit (default chromium)
//   PW_BACKEND_PORT / PW_FRONTEND_PORT / PW_PYTHON / PW_FRONTEND_DIR as for playwright.config.js
const base = require("./playwright.config.js");

process.env.D3S3_GATE_OPEN = "1";        // read by the d3-s3 specs to tell which behaviour they are checking (workers inherit it)
const [backend, frontend] = base.webServer;
const browsers = (process.env.PW_BROWSERS || "chromium").split(",").map((name) => name.trim()).filter(Boolean);

module.exports = {
  ...base,
  testMatch: "d3-s3-*.spec.js",
  projects: browsers.map((name) => ({ name, use: { browserName: name } })),
  webServer: [
    { ...backend, env: { ...backend.env, INDEX_RECORDING_INGESTION_ENABLED: "1" }, reuseExistingServer: false },
    frontend,
  ],
};
