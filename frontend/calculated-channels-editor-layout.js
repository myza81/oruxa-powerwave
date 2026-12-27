// Presentation-only Layer 2 sizing. Mirrors accepted Layer 1 conventions;
// deliberately owns no draft, channel, catalogue or engineering data.
(() => {
    'use strict';
    if (window.wwCcCreateEditorLayout) return;
    const owners = new WeakMap();
    window.wwCcCreateEditorLayout = ({ view, page }) => {
        if (owners.has(view)) return owners.get(view);
        const grid = view.querySelector('#wwCcEditorGrid');
        const right = view.querySelector('#wwCcEditorInspection');
        const horizontal = view.querySelector('#wwCcEditorChannelsResize');
        const vertical = view.querySelector('#wwCcEditorWaveformResize');
        const minimum = 260, nominalMaximum = 500, rightMinimum = 300;
        const waveformMinimum = parseFloat(getComputedStyle(right).getPropertyValue('--ww-cc-editor-wave-min'));
        let preferredWidth = minimum, effectiveWidth = minimum, maximum = nominalMaximum;
        let preferredRatio = 0.5, effectiveInput = 0, inputMaximum = 0, heightBudget = 0;
        let drag = null, frame = null, queued = null;
        const visible = () => !page.hidden && !view.hidden;
        const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
        function commitWidth() {
            effectiveWidth = clamp(preferredWidth, minimum, maximum);
            grid.style.setProperty('--ww-cc-editor-left-width', effectiveWidth + 'px');
            horizontal.setAttribute('aria-valuenow', String(Math.round(effectiveWidth)));
            horizontal.setAttribute('aria-valuetext', Math.round(effectiveWidth) + ' pixels Available Channels');
        }
        function commitInput() {
            effectiveInput = clamp(preferredRatio * heightBudget, waveformMinimum, inputMaximum);
            right.style.setProperty('--ww-cc-editor-input-height', effectiveInput + 'px');
            vertical.setAttribute('aria-valuenow', String(Math.round(effectiveInput)));
            vertical.setAttribute('aria-valuetext', Math.round(effectiveInput) + ' pixels Input Waveforms; ' + Math.round(heightBudget - effectiveInput) + ' pixels Calculated Waveform Preview');
        }
        function measure() {
            if (!visible() || !grid.clientWidth) return;
            const css = getComputedStyle(grid);
            const available = grid.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
            const configuration = parseFloat(css.getPropertyValue('--ww-cc-editor-config-width'));
            const gaps = 2 * parseFloat(css.columnGap);
            const stacked = available < minimum + configuration + rightMinimum + gaps;
            grid.dataset.stacked = String(stacked); horizontal.hidden = stacked;
            maximum = Math.max(minimum, Math.min(nominalMaximum, available - configuration - gaps - rightMinimum));
            horizontal.setAttribute('aria-valuemax', String(Math.floor(maximum))); commitWidth();
            // Fractional CSS height keeps both actual card minima at 260px;
            // clientHeight rounding can otherwise leave the lower card short.
            heightBudget = right.getBoundingClientRect().height - parseFloat(getComputedStyle(right).rowGap);
            inputMaximum = heightBudget - waveformMinimum;
            const split = !stacked && inputMaximum >= waveformMinimum;
            right.dataset.split = String(split); vertical.hidden = !split;
            if (drag && drag.handle.hidden) cancel();
            if (!split) return;
            vertical.setAttribute('aria-valuemin', String(waveformMinimum));
            vertical.setAttribute('aria-valuemax', String(Math.round(inputMaximum))); commitInput();
        }
        function flush() {
            frame = null;
            if (!drag || queued === null) return;
            const started = performance.now(), axis = drag.axis;
            if (axis === 'horizontal') { preferredWidth = clamp(queued, minimum, nominalMaximum); commitWidth(); }
            else { preferredRatio = clamp(queued, waveformMinimum, inputMaximum) / heightBudget; commitInput(); }
            queued = null;
            const key = 'ww-cc-editor-layout:' + axis;
            performance.clearMeasures(key); performance.measure(key, { start: started, end: performance.now() });
        }
        function finish(cancelled) {
            if (!drag) return;
            if (frame !== null) cancelAnimationFrame(frame);
            frame = null;
            if (!cancelled) flush();
            queued = null;
            const { handle, id } = drag; drag = null;
            delete grid.dataset.resizing; delete handle.dataset.active;
            if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
        }
        function cancel() { finish(true); }
        function bind(handle, axis) {
            const coordinate = event => axis === 'horizontal' ? event.clientX : event.clientY;
            handle.addEventListener('pointerdown', event => {
                if (event.button !== 0 || drag) return;
                measure(); if (handle.hidden || !visible()) return;
                event.preventDefault(); handle.focus({ preventScroll: true });
                drag = { handle, axis, id: event.pointerId, coordinate: coordinate(event), value: axis === 'horizontal' ? effectiveWidth : effectiveInput };
                grid.dataset.resizing = axis; handle.dataset.active = '';
                handle.setPointerCapture(event.pointerId);
            });
            handle.addEventListener('pointermove', event => {
                if (!drag || drag.handle !== handle || drag.id !== event.pointerId) return;
                queued = drag.value + coordinate(event) - drag.coordinate;
                if (frame === null) frame = requestAnimationFrame(flush);
            });
            handle.addEventListener('pointerup', event => { if (drag?.handle === handle && drag.id === event.pointerId) finish(false); });
            handle.addEventListener('pointercancel', event => { if (drag?.handle === handle && drag.id === event.pointerId) cancel(); });
            handle.addEventListener('lostpointercapture', event => { if (drag?.handle === handle && drag.id === event.pointerId) cancel(); });
            handle.addEventListener('keydown', event => {
                if (event.key === 'Escape' && drag) { event.preventDefault(); cancel(); return; }
                if (drag) return;
                const delta = (axis === 'horizontal' ? { ArrowLeft: -10, ArrowRight: 10 } : { ArrowUp: -10, ArrowDown: 10 })[event.key];
                if (!delta && !['Home', 'End'].includes(event.key)) return;
                event.preventDefault(); measure(); if (handle.hidden || !visible()) return;
                // Reuse the same bounded, measured commit as pointer frames.
                drag = { handle, axis, id: null };
                const low = axis === 'horizontal' ? minimum : waveformMinimum;
                const high = axis === 'horizontal' ? maximum : inputMaximum;
                const value = axis === 'horizontal' ? effectiveWidth : effectiveInput;
                queued = event.key === 'Home' ? low : event.key === 'End' ? high : clamp(value + delta, low, high);
                flush(); drag = null;
            });
        }
        bind(horizontal, 'horizontal'); bind(vertical, 'vertical');
        const dimensions = new ResizeObserver(measure);
        dimensions.observe(grid); dimensions.observe(right);
        const controller = Object.freeze({ measure, cancel, reset() {
            cancel(); preferredWidth = minimum; preferredRatio = 0.5; commitWidth(); measure();
        } });
        owners.set(view, controller);
        return controller;
    };
})();
