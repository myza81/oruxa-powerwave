const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { expect } = require('@playwright/test');
async function enableNfProfile(page) {
    const api = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '8000'}`;
    const frontend = `http://127.0.0.1:${process.env.PW_FRONTEND_PORT || '8101'}`;
    if (api !== 'http://127.0.0.1:8000' || frontend !== 'http://127.0.0.1:8101')
        throw new Error('NF-positive recovery requires verified canonical origins');
    const config = fs.readFileSync(path.resolve(__dirname, '../../frontend/config.js'), 'utf8');
    const sandbox = { window: {} }; vm.runInNewContext(config, sandbox);
    expect(sandbox.window.POWERWAVE_CONFIG.featureFlags.rmsDisplay).toBe(true);
    expect(sandbox.window.POWERWAVE_CONFIG.featureFlags.nominalFrequencyOverride).toBeUndefined();
    const health = await page.request.get(api + '/health');
    expect(health.ok()).toBe(true);
    const body = config + `\nwindow.POWERWAVE_CONFIG.apiBaseUrl = ${JSON.stringify(api)};\n` +
        'window.POWERWAVE_CONFIG.featureFlags = {...window.POWERWAVE_CONFIG.featureFlags, nominalFrequencyOverride: true};\n';
    const check = { window: {} }; vm.runInNewContext(body, check);
    expect(check.window.POWERWAVE_CONFIG.apiBaseUrl).toBe(api);
    expect(check.window.POWERWAVE_CONFIG.featureFlags).toEqual({ ...sandbox.window.POWERWAVE_CONFIG.featureFlags, nominalFrequencyOverride: true });
    await page.route(frontend + '/config.js', route => route.fulfill({ contentType: 'application/javascript', body }));
}
module.exports = { enableNfProfile };
