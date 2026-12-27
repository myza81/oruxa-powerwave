// Shared helpers for the Slice 2F (Create and Save) specs: the real editor, the explicit Preview and Create actions, request tracking that
// separates the reviewed-create calls from every other write, and read-only probes of the creation area and of the saved channels.
const { expect } = require('@playwright/test');
const preview = require('./calculated_channels_preview');

const runCreate = '#wwCcEditorCreateRun', statusCreate = '#wwCcEditorFooterNote', rootCreate = '#wwCcEditorCreate', notice = '#wwCcFoundationNotice';
// Every reviewed-create request (generic and Line-to-Line) with the body the backend received and the status it answered.
function trackCreates(page) {
    const calls = [];
    page.on('request', r => {
        const path = new URL(r.url()).pathname;
        if (r.method() === 'POST' && /\/calculated-channels\/(line-to-line-voltage\/)?create-reviewed$/.test(path)) calls.push({ path, body: JSON.parse(r.postData() || '{}'), status: null });
    });
    page.on('response', r => {
        const path = new URL(r.url()).pathname;
        if (r.request().method() === 'POST' && /\/calculated-channels\/(line-to-line-voltage\/)?create-reviewed$/.test(path)) {
            const open = calls.find(c => c.path === path && c.status === null); if (open) open.status = r.status();
        }
    });
    return calls;
}
// Every calculated-channels write that is NOT a preview, a preflight or a reviewed create (a legacy Create, a DELETE, a PUT...).
function trackOtherWrites(page) {
    const writes = [];
    page.on('request', r => {
        const path = new URL(r.url()).pathname;
        if (!/\/calculated-channels/.test(path) || /\/preview$|\/preflight$|\/create-reviewed$/.test(path)) return;
        if (r.method() !== 'GET') writes.push(r.method() + ' ' + path);
    });
    return writes;
}
const snapshot = page => page.evaluate(() => {
    const run = document.getElementById('wwCcEditorCreateRun'), status = document.getElementById('wwCcEditorFooterNote'), show = document.getElementById('wwCcEditorCreateShow');
    return { state: document.getElementById('wwCcEditorCreate').dataset.state, ownerState: wwCcDraftWorkspace.create?.state ?? null, run: { disabled: run.disabled, text: run.textContent },
        status: status.textContent, show: { checked: show.checked, disabled: show.disabled },
        names: [...document.querySelectorAll('#wwCcEditorCreateNames input')].map(i => ({ key: i.dataset.nameKey, value: i.value, invalid: i.getAttribute('aria-invalid') === 'true', disabled: i.disabled })),
        stats: wwCcDraftWorkspace.create ? { ...wwCcDraftWorkspace.create.stats } : null };
});
const saved = page => page.evaluate(async () => (await (await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels')).json()));
const savedWaveform = (page, id, budget) => page.evaluate(async ({ id, budget }) =>
    (await (await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels/' + id + '/waveform?point_budget=' + budget)).json()), { id, budget });
// The engineer's explicit Create action, then the editor returning to the Calculated Channels workspace with the saved result.
async function create(page) {
    await expect(page.locator(runCreate)).toBeEnabled();
    await page.locator(runCreate).click();
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    await preview.frame(page);
}
async function setName(page, value, key) {
    const input = page.locator('#wwCcEditorCreateNames input' + (key ? '[data-name-key="' + key + '"]' : '')).first();
    await input.fill(value); await preview.frame(page);
}
module.exports = { ...preview, runCreate, statusCreate, rootCreate, notice, trackCreates, trackOtherWrites, createSnapshot: snapshot, saved, savedWaveform, create, setName };
