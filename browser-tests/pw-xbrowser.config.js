// Local cross-browser run (not committed): the project's own config with Firefox and WebKit projects.
const base = require('./playwright.config.js');
module.exports = { ...base, projects: [{ name: 'firefox', use: { browserName: 'firefox' } }, { name: 'webkit', use: { browserName: 'webkit' } }] };
