const { expect } = require('@playwright/test');
async function installEditorResourceProbe(page) {
    await page.addInitScript(() => {
        const callbacks = new WeakMap(), targets = new WeakMap(), active = new Map();
        let callbackSerial = 0, targetSerial = 0, adds = 0;
        const owner = () => {
            const stack = new Error().stack;
            if (/plotly/i.test(stack)) return null; // Plotly's own listeners (Input Waveforms panes) are released by Plotly.purge, not owned by the editor modules
            const match = stack.match(/(calculated-channels-editor(?:-[a-z]+)?\.js):(\d+):\d+/);
            return match ? { module: match[1], line: Number(match[2]) } : null;
        };
        // Catalogue subscriptions: remember, per listener function, the file that called wwSignalCatalogueSubscribe(), so a count can be asserted per OWNER
        // (the editor stack) instead of as one page-wide total that every other page's subscribers change.
        const subscribedBy = new WeakMap(), setAdd = Set.prototype.add;
        Set.prototype.add = function(value) {
            if (typeof value === 'function' && !subscribedBy.has(value)) {
                const frames = new Error().stack.split('\n'), at = frames.findIndex(f => /wwSignalCatalogueSubscribe/.test(f));
                if (at >= 0) { const m = (frames[at + 1] || '').match(/([\w.-]+\.(?:js|html))(?:\?[^:\s)]*)?(?::\d+){2}/); subscribedBy.set(value, m ? m[1] : 'unattributed'); }
            }
            return setAdd.call(this, value);
        };
        const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
        EventTarget.prototype.addEventListener = function(type, callback, options) {
            const module = owner();
            if (module && callback) {
                if (!targets.has(this)) targets.set(this, ++targetSerial);
                if (!callbacks.has(callback)) callbacks.set(callback, ++callbackSerial);
                const capture = typeof options === 'boolean' ? options : !!options?.capture;
                const key = [targets.get(this), type, callbacks.get(callback), capture].join(':');
                if (!active.has(key)) { active.set(key, { key, ...module, type, capture,
                    target: this === window ? 'window' : this === document ? 'document' : this.id || this.nodeName }); adds++; }
            }
            return add.call(this, type, callback, options);
        };
        EventTarget.prototype.removeEventListener = function(type, callback, options) {
            const capture = typeof options === 'boolean' ? options : !!options?.capture;
            if (callbacks.has(callback)) active.delete([targets.get(this), type, callbacks.get(callback), capture].join(':'));
            return remove.call(this, type, callback, options);
        };
        const observers = { mutation: 0, resize: 0 };
        for (const [name, key] of [['MutationObserver', 'mutation'], ['ResizeObserver', 'resize']]) {
            const Native = window[name]; window[name] = class extends Native {
                constructor(callback) { super(callback); if (owner()) observers[key]++; }
            };
        }
        const stats = {
            get active() { return active.size; }, get adds() { return adds; },
            get beforeUnload() { return [...active.values()].filter(r => r.type === 'beforeunload').length; },
            get mutation() { return observers.mutation; }, get resize() { return observers.resize; }
        };
        window.c1ResourceProbe = window.threeResources = stats;
        window.editorModuleResources = { get listeners() { return active.size; },
            get mutationObservers() { return observers.mutation; }, get resizeObservers() { return observers.resize; } };
        window.editorOwnedResources = () => ({ active: [...active.values()].sort((a,b) => a.key.localeCompare(b.key)),
            observers: { ...observers }, subscribers: typeof wwSignalCatalogue === 'undefined' ? undefined : wwSignalCatalogue.listeners.size,
            catalogueSubscribers: typeof wwSignalCatalogue === 'undefined' ? undefined : [...wwSignalCatalogue.listeners].map(fn => subscribedBy.get(fn) || 'unattributed').sort() });
    });
}
const editorResourceSnapshot = page => page.evaluate(() => editorOwnedResources());
async function assertEditorResources(page, baseline, dirty = false) {
    const current = await editorResourceSnapshot(page);
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
        expect(current.active.filter(r => r.module === 'calculated-channels-editor-power.js' && r.target === 'wwCcOperandList' && r.type === type && !r.capture)).toHaveLength(1);
    expect(current.active.filter(r => r.type === 'beforeunload')).toHaveLength(dirty ? 1 : 0);
    expect(current.observers).toEqual({ mutation: 2, resize: 3 });
    // Catalogue subscriptions (replaces the page-wide absolute pin of 11, which every other page's subscribers also change -- the integrated application has
    // the Table page's five as well). The requirement is about OWNERSHIP and LIFECYCLE: the editor stack holds exactly these nine module-lifetime
    // subscriptions (the Layer 1 view selector is the ninth), each registered once and never one per session; every listener of the page is
    // attributable to the module that registered it; and the total never changes between sessions (the baseline comparison below).
    const editorOwned = current.catalogueSubscribers.filter(file => /^calculated-channels-/.test(file));
    expect(editorOwned).toEqual(['calculated-channels-editor-navigator.js', 'calculated-channels-editor.js', 'calculated-channels-information.js', 'calculated-channels-layout.js',
        'calculated-channels-navigator.js', 'calculated-channels-operations.js', 'calculated-channels-saved-actions.js', 'calculated-channels-views.js', 'calculated-channels-waveform.js']);
    expect(current.catalogueSubscribers).not.toContain('unattributed');
    expect(current.catalogueSubscribers).toHaveLength(current.subscribers);
    if (baseline) {
        const fixed = s => s.active.filter(r => r.type !== 'beforeunload');
        expect(fixed(current)).toEqual(fixed(baseline));
        expect(current.observers).toEqual(baseline.observers);
        expect(current.subscribers).toBe(baseline.subscribers);
    }
    return current;
}
module.exports = { installEditorResourceProbe, editorResourceSnapshot, assertEditorResources };
