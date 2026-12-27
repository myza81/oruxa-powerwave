// Optional isolated browser for owner UAT. Requires this worktree's local
// Playwright installation and the existing :31540/:31541 runtime. It imports
// synthetic COMTRADE through the UI and creates 12 real backend calculations.
// Ordinary browser profiles/workspaces are not touched. Closing discards this
// script's own demo workspace. --unresolved adds frontend-only malformed graphs;
// they are presentation fixtures, not backend-valid engineering definitions.
const { chromium } = require('../../browser-tests/node_modules/@playwright/test');
process.env.PW_BACKEND_PORT = '31540';
const { populate, addUnresolved } = require('../../browser-tests/support/calculated_channels_navigator');
(async () => {
    const check = process.argv.includes('--check');
    const browser = await chromium.launch({ headless: check });
    let workspaceId;
    try {
        const context = await browser.newContext({ baseURL: 'http://127.0.0.1:31541', viewport: { width: 1440, height: 1000 } });
        const page = await context.newPage();
        const ids = await populate(page);
        workspaceId = await page.evaluate(() => currentWorkspaceId());
        if (process.argv.includes('--unresolved')) {
            await addUnresolved(page, ids.created.voltage.id);
            await page.locator('#wwCcNavigatorSearch').fill('missing');
        }
        console.log('Local Slice 1B UAT: http://127.0.0.1:31541/index.html');
        console.log('Two synthetic PULU TEST recordings; 12 API-created calculations. No owner recordings used.');
        console.log('This isolated demo workspace is discarded when its browser closes.');
        if (check) await browser.close();
        else await new Promise(resolve => browser.once('disconnected', resolve));
    } finally {
        if (browser.isConnected()) await browser.close();
        if (workspaceId) {
            const response = await fetch('http://127.0.0.1:31540/api/v1/workspaces/' + workspaceId, { method: 'DELETE' });
            if (![200, 204, 404].includes(response.status)) throw new Error('Demo workspace cleanup failed: ' + response.status);
        }
    }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
