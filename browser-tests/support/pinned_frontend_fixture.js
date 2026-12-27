// Real loopback HTTP fixture; production and owner frontend directories stay untouched.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { expect } = require('@playwright/test');
const { assertEvidenceDestination } = require('./evidence_paths');
const root = path.resolve(__dirname, '../..');
const pin = 'f120f9bc40c7a2a84b4b21f30df27d97cf61f285';
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const pinnedHtml = () => execFileSync('git', ['show', pin + ':frontend/index.html'], { cwd: root, maxBuffer: 16 * 1024 * 1024 });
function preparePinnedFrontendFixture(destination) {
    destination = assertEvidenceDestination(destination);
    if (fs.existsSync(destination)) throw new Error('Pinned frontend fixture must be fresh');
    const source = path.join(root, 'frontend');
    fs.cpSync(source, destination, { recursive: true, dereference: false });
    const files = {};
    function verify(directory) {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const original = path.join(directory, entry.name), relative = path.relative(source, original);
            if (entry.isSymbolicLink()) throw new Error('Unexpected frontend fixture link');
            if (entry.isDirectory()) verify(original);
            else {
                const before = fs.readFileSync(original), after = fs.readFileSync(path.join(destination, relative));
                if (!before.equals(after)) throw new Error('Candidate fixture bytes differ: ' + relative);
                files[relative] = digest(after);
            }
        }
    }
    verify(source);
    const body = pinnedHtml();
    fs.writeFileSync(path.join(destination, '__ic01_pinned_main.html'), body, { flag: 'wx' });
    return { pin, pinned_sha256: digest(body), candidate_files: files, destination };
}
async function assertPinnedFrontendFixture(page) {
    const frontend = 'http://127.0.0.1:8101';
    const result = await page.request.get(frontend + '/__ic01_pinned_main.html');
    expect(result.status()).toBe(200);
    expect(digest(await result.body())).toBe(digest(pinnedHtml()));
    const candidate = await page.request.get(frontend + '/index.html');
    expect(digest(await candidate.body())).toBe(digest(fs.readFileSync(path.join(root, 'frontend/index.html'))));
}
module.exports = { preparePinnedFrontendFixture, assertPinnedFrontendFixture };
