// Live-DEV smoke-only config for the D3-UAT-001 post-deployment check.
//
// Points Playwright at the live DEV URL (dev.powerwave.oruxa.uk). No webServer is started -- DEV is the target. The config is used ONCE, by hand, after the
// Deploy Powerwave target=dev workflow reports success, to execute the owner-authorised post-deployment smoke. It is NOT wired into any automated run.
//
// Scope: a few manual-interaction-style steps; it uploads two D3 UAT fixtures and leaves the converted recordings in DEV storage for the owner's UAT to clean up.
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEV_URL = process.env.D3_SMOKE_URL || "https://dev.powerwave.oruxa.uk";

module.exports = {
  testDir: __dirname,
  testMatch: "d3-uat-001-dev-smoke.spec.js",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: DEV_URL,
    ignoreHTTPSErrors: false,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
};
