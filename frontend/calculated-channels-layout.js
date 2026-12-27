// Presentation-only card sizing for Layer 1. One workspace grid draws the left and right cards of BOTH views, so the two views cannot
// differ in geometry; this adapter owns only the shared left-card width and the stacked switch. The saved chart observes its own container;
// this adapter owns no waveform viewport, engineering state or metadata render.
(() => {
    'use strict';
    const root = document.getElementById('wwCcFoundation');
    const page = document.getElementById('pageCalculatedChannels');
    const workspace = document.getElementById('wwCcWorkspace');
    const handle = document.getElementById('wwCcNavigatorResize');
    const minimum = 260, nominalMaximum = 500, rightMinimum = 360;
    let requested = minimum, effective = minimum, maximum = nominalMaximum;
    let drag = null, frame = null, queued = null;
    function commit(width) {
        effective = Math.max(minimum, Math.min(maximum, width));
        root.style.setProperty('--ww-cc-left-width', effective + 'px');
        handle.setAttribute('aria-valuenow', String(Math.round(effective)));
    }
    function measure() {
        if (page.hidden || root.hidden || !workspace.clientWidth) return;
        const gap = parseFloat(getComputedStyle(root).getPropertyValue('--ww-cc-gap'));
        const available = workspace.clientWidth;
        const stacked = available < minimum + rightMinimum + gap;
        const state = String(stacked);
        if (root.dataset.stacked !== state) root.dataset.stacked = state;
        if (page.dataset.ccStacked !== state) page.dataset.ccStacked = state;
        handle.hidden = stacked;
        maximum = Math.max(minimum, Math.min(nominalMaximum, available - gap - rightMinimum));
        handle.setAttribute('aria-valuemax', String(Math.floor(maximum)));
        commit(requested);
    }
    function flush() {
        frame = null;
        if (queued === null) return;
        requested = Math.max(minimum, Math.min(nominalMaximum, queued)); queued = null;
        commit(requested);
    }
    function finish(cancelled = false) {
        if (!drag) return;
        const id = drag.id; drag = null;
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        if (!cancelled) flush(); else queued = null;
        delete root.dataset.resizing; delete handle.dataset.active;
        if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
    }
    handle.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        measure(); if (handle.hidden) return;
        event.preventDefault(); handle.focus({ preventScroll: true });
        drag = { id: event.pointerId, x: event.clientX, width: effective };
        root.dataset.resizing = ''; handle.dataset.active = '';
        handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        queued = drag.width + event.clientX - drag.x;
        if (frame === null) frame = requestAnimationFrame(flush);
    });
    handle.addEventListener('pointerup', () => finish());
    handle.addEventListener('pointercancel', () => finish(true));
    handle.addEventListener('lostpointercapture', () => finish(true));
    handle.addEventListener('keydown', event => {
        if (event.key === 'Escape' && drag) { event.preventDefault(); finish(true); return; }
        const delta = { ArrowLeft: -10, ArrowRight: 10 }[event.key];
        if (!delta && !['Home', 'End'].includes(event.key)) return;
        event.preventDefault(); measure();
        requested = event.key === 'Home' ? minimum : event.key === 'End' ? maximum : Math.max(minimum, Math.min(maximum, effective + delta));
        commit(requested);
    });
    const dimensions = new ResizeObserver(measure);
    dimensions.observe(root); dimensions.observe(workspace);
    const visibility = new MutationObserver(() => {
        if (page.hidden || root.hidden) finish(true); else measure();
    });
    visibility.observe(page, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(root, { attributes: true, attributeFilter: ['hidden'] });
    wwSignalCatalogueSubscribe(event => {
        if (event.type !== 'reset') return;
        finish(true); requested = minimum; commit(minimum); measure();
    });
    measure();
})();
