// S5c-4 cross-browser configuration (test support only): the project's ordinary Playwright configuration, unchanged, plus one project per engine so the EXISTING
// Table specifications (S5b and the earlier Table slices) run on Chromium, Firefox and WebKit against the real local backend. No new framework, no new dependency.
// Playwright WebKit is a WebKit engine build, not Safari and not iOS: a pass here is not Safari or iOS certification.
//
//   npx playwright test -c playwright.s5c-browsers.config.js --project=firefox table-s5b-core ...
const base = require("./playwright.config.js");

module.exports = {
  ...base,
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
};
