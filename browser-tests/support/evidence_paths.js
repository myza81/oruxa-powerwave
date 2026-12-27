// Test evidence authority. Live profiles/output use one fresh, short private run.
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('@playwright/test');
const workspace = path.resolve(__dirname, '../..');
const local = path.join(workspace, '.local-data');
const optionalOutputs = ['NF2_SCREENSHOT_DIR', 'TS_SHOT_DIR', 'COSMETIC_OUT', 'PW_DIAGNOSTICS_DIR', 'S5_SHOTS', 'VBS_SHOTS'];
const counters = new WeakMap();
function inside(base, target) {
    const relative = path.relative(base, target);
    return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
function physical(target) {
    let cursor = path.resolve(target), tail = [];
    while (true) {
        try { fs.lstatSync(cursor); break; }
        catch (error) {
            if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
            tail.unshift(path.basename(cursor));
            const parent = path.dirname(cursor);
            if (parent === cursor) throw new Error('Evidence ancestor missing');
            cursor = parent;
        }
    }
    return path.resolve(fs.realpathSync(cursor), ...tail);
}
function validateRunRoot(root) {
    root = path.resolve(root);
    if (path.dirname(root) !== local || !/^pw-[a-z0-9-]+$/i.test(path.basename(root)))
        throw new Error('Evidence requires a short private .local-data/pw-<run> root');
    if (physical(root) !== root) throw new Error('Evidence root link/junction escape');
    return root;
}
function prepareEvidenceRun(root, runId) {
    root = validateRunRoot(root);
    if (!runId || fs.existsSync(root)) throw new Error('Evidence run must be fresh');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, '.evidence-run.json'), JSON.stringify({ runId, root }), { flag: 'wx' });
    return root;
}
function runAuthority() {
    if (!process.env.PW_EVIDENCE_RUN_ROOT || !process.env.PW_EVIDENCE_RUN_ID)
        throw new Error('Missing private evidence run authority');
    const root = validateRunRoot(process.env.PW_EVIDENCE_RUN_ROOT);
    const marker = JSON.parse(fs.readFileSync(path.join(root, '.evidence-run.json'), 'utf8'));
    if (marker.root !== root || marker.runId !== process.env.PW_EVIDENCE_RUN_ID)
        throw new Error('Previous/foreign evidence run authority');
    return root;
}
function assertEvidenceDestination(destination, info) {
    const root = runAuthority(), target = path.resolve(destination);
    if (!inside(root, target) || !inside(root, physical(target)))
        throw new Error('Evidence destination escapes current private run');
    if (info) {
        const projectRoot = path.resolve(info.project.outputDir);
        const testRoot = path.resolve(info.outputPath());
        if (!inside(root, projectRoot) || !inside(root, testRoot) || !inside(testRoot, target))
            throw new Error('Evidence destination is outside current test identity');
    }
    return target;
}
function evidencePath(filename, info = test.info()) {
    if (!filename || path.basename(filename) !== filename || /[\\/]/.test(filename) || filename === '..')
        throw new Error('Evidence filename must be a single leaf');
    const sequence = (counters.get(info) || 0) + 1;
    counters.set(info, sequence);
    const destination = assertEvidenceDestination(info.outputPath(String(sequence).padStart(3, '0') + '-' + filename), info);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    // Recheck physical ancestry after directory creation before the caller writes.
    return assertEvidenceDestination(destination, info);
}
function validateConfiguredOutputs(env = process.env) {
    runAuthority();
    for (const name of optionalOutputs) {
        if (env[name]) assertEvidenceDestination(env[name]);
    }
}
module.exports = { evidencePath, prepareEvidenceRun, assertEvidenceDestination, validateConfiguredOutputs, optionalOutputs };
