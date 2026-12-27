// Slice 2E: Calculated Waveform Preview. An explicit Preview action asks the backend to evaluate the CURRENT configuration through the
// same authority Create uses (POST .../calculated-channels/preview, or the Line-to-Line context route) and plots the returned result.
// Nothing is created or stored, and nothing here calculates: the arrays are exactly what the backend evaluated over the full native
// extent and reduced for display (the existing min/max envelope). This module owns only disposable request and plot state; it never
// writes the draft, validates, acknowledges or classifies, and never touches the main Waveform workspace.
//
// Binding. The owner (`describe`) states whether the configuration may be previewed and a `key` that identifies the configuration, its
// ordered inputs, parameters, acknowledgement evidence, evidence digests and timing. A result is shown only while that key is unchanged;
// a material change discards the result at once (never presented as the current configuration's) and aborts obsolete work. Theme,
// resizing, search, focus and scrolling never reach the key, so they neither invalidate a result nor ask for another calculation.
(() => {
    'use strict';
    if (window.wwCcCreatePreview) return;
    const ZOOM_DEBOUNCE_MS = 140;
    const DEFAULT_ERROR = 'The preview could not be calculated.';
    // Slice 2F, display scaling ONLY (a plotted value, a hover value and the calculation are never touched): the Y axis always spans at least
    // this much, so a result whose whole spread is floating-point noise (a constant power computed from sampled phasors) is drawn as the
    // flat line it is instead of being magnified into a fourteen-digit axis. The range always CONTAINS the data, so genuine small variation
    // is drawn (as a small excursion inside the minimum span), never clipped or replaced. `relative` is a fraction of the largest magnitude,
    // `absolute` the floor for a result that is (nearly) zero.
    const MIN_VISUAL_SPAN = Object.freeze({ relative: 1e-3, absolute: 1e-9 });
    // The Y range to draw for data spanning [low, high]: null = let the axis follow the data; otherwise a range of at least the minimum span,
    // centred on the data and always containing it. Pure display arithmetic; it never sees or changes a value.
    function displayRange(low, high) {
        if (!Number.isFinite(low) || !Number.isFinite(high) || high < low) return null;
        const minimum = Math.max(Math.max(Math.abs(low), Math.abs(high)) * MIN_VISUAL_SPAN.relative, MIN_VISUAL_SPAN.absolute);
        if (high - low >= minimum) return null;
        const mid = (low + high) / 2;
        return [Math.min(mid - minimum / 2, low), Math.max(mid + minimum / 2, high)];
    }
    window.wwCcCreatePreview = ({ getSession, isActive, describe, onRefused, onChange, inheritView }) => {
        const root = document.getElementById('wwCcEditorPreview');
        const run = document.getElementById('wwCcEditorPreviewRun');
        const status = document.getElementById('wwCcEditorPreviewStatus');
        const holder = document.getElementById('wwCcEditorPreviewPanes');
        const stats = { requests: 0, paints: 0, discarded: 0, aborted: 0, invalidated: 0 };
        let state = 'idle', message = '', frame = null, generation = 0, controller = null, zoomTimer = null, queue = Promise.resolve();
        let result = null;        // { key, id, body (current range), full (full extent), outputs, groupId, groupKey, offset, range }
        let view = null;          // [start, end] in workspace time while zoomed; null = full extent
        let pane = null, applying = 0, serial = 0, pending = null, runningKey = '', failedKey = '', failedVersion = -1;
        let viewListener = null;  // Slice 2F: told of every USER navigation (never of a linked one), so the owner can link the Input Waveforms card
        const measure = (name, start) => { const key = 'ww-cc-preview:' + name; performance.clearMeasures(key); performance.measure(key, { start, end: performance.now() }); };
        const enqueue = job => { queue = queue.catch(() => {}).then(job); return queue; };
        const plotWidth = () => Math.max(0, holder.clientWidth - 14);
        const viewKey = () => view ? JSON.stringify(view) : 'full';
        function abort() {
            clearTimeout(zoomTimer); zoomTimer = null;
            if (controller) { controller.abort(); controller = null; stats.aborted++; }
            pending = null;
        }
        function discard() {
            abort(); generation++;
            if (result) stats.invalidated++;
            result = null; view = null; releasePane();
        }
        function releasePane() {
            if (!pane) return;
            const { chart, node, plot } = pane; pane = null; sizer.unobserve(plot);
            enqueue(() => { if (chart.data && window.Plotly) Plotly.purge(chart); node.remove(); });
        }
        function paneNode() {
            const node = document.createElement('section'); node.className = 'ww-cc-iw-pane';
            node.innerHTML = '<div class="ww-cc-iw-legend" role="list"></div><div class="ww-cc-iw-plot"><div class="ww-cc-iw-chart"></div>'
                + '<span class="ww-cc-iw-unit" hidden></span><p class="ww-cc-iw-pane-status ww-rd-readonly-note" role="status" hidden></p></div>';
            return node;
        }
        // ---- the request ------------------------------------------------------------------------------------------------------------
        async function post(session, spec, key, range, offset) {
            const mine = ++generation;
            if (controller) { controller.abort(); stats.aborted++; }
            controller = new AbortController();
            const signal = controller.signal;
            const native = range ? { start_time: wwViewportTimeToSourceElapsed(range[0], offset), end_time: wwViewportTimeToSourceElapsed(range[1], offset) } : {};
            const draft = { session_id: session.sessionId, workspace_epoch: String(session.workspaceEpoch), edit_version: session.editVersion, request_generation: mine };
            const body = { ...spec.body, ...native, point_budget: wwPointBudgetForPlotWidth(Math.max(1, plotWidth() - WW_PANEL_MARGIN.l - WW_PANEL_MARGIN.r)), draft };
            stats.requests++;
            let response = null, payload = null;
            try {
                response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(session.workspaceId) + '/calculated-channels' + spec.path,
                    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
                payload = await response.json().catch(() => null);
            } catch (error) {
                if (error?.name === 'AbortError') return null;
                response = null;
            }
            const live = getSession(), now = live && live.sessionId === session.sessionId ? describe(live) : null;
            // A reply is shown only when nothing has moved on since it was requested.
            if (mine !== generation || signal.aborted || !now || !now.eligible || now.key !== key) {
                stats.discarded++; if (mine === generation) controller = null; return null;
            }
            controller = null;
            const echoed = payload?.draft;
            if (response?.ok && (echoed?.request_generation !== mine || echoed?.edit_version !== session.editVersion || echoed?.session_id !== session.sessionId
                || String(echoed?.workspace_epoch) !== String(session.workspaceEpoch) || !Array.isArray(payload.outputs))) { stats.discarded++; return { error: DEFAULT_ERROR, code: 'invalid_response' }; }
            if (!response) return { error: 'The preview could not be reached. Try again.', code: 'network_error' };
            if (!response.ok) {
                const detail = payload?.detail || {};
                return { error: wwFriendlyError(detail.code, detail.message || DEFAULT_ERROR), code: detail.code || 'preview_failed' };
            }
            return { payload };
        }
        function usable(payload) {
            return payload.outputs.length > 0 && payload.outputs.every(o => Array.isArray(o.waveform?.time) && Array.isArray(o.waveform?.values)
                && o.waveform.time.length === o.waveform.values.length);
        }
        async function start() {
            const session = getSession(); if (!session || !isActive() || state === 'running') return;
            const spec = describe(session); if (!spec.eligible) { refresh(); return; }
            discard(); state = 'running'; message = ''; paintChrome();
            const key = spec.key, started = performance.now(); runningKey = key;
            const reply = await post(session, spec, key, null, 0);
            if (reply === null) { if (state === 'running' && !controller) { state = 'idle'; refresh(); } return; }
            measure('request', started);
            if (reply.error) {
                state = reply.code === 'preview_not_ready' || reply.code === 'preview_configuration_changed' ? 'refused' : 'error'; message = reply.error; failedKey = key; failedVersion = session.editVersion;
                paintChrome();
                if (state === 'refused') onRefused?.(reply.code);
                return;
            }
            if (!usable(reply.payload)) { state = 'error'; message = DEFAULT_ERROR; failedKey = key; failedVersion = session.editVersion; paintChrome(); return; }
            const first = reply.payload.outputs[0], ref = first.reference_source_id;
            const groupId = wwTimeGroupIdForDisplaySourceId(ref);
            result = { key, id: ++serial, payload: reply.payload, full: reply.payload, range: 'full', ref, groupId,
                groupKey: groupId ?? 'source:' + wwTimingSourceIdForDisplaySourceId(ref), labels: spec.labels };
            state = 'ready'; message = ''; view = null; paintChrome(); schedule();
            // Linked navigation: a result drawn while the inputs of its own time group are zoomed opens on that same range.
            const inherited = inheritView?.(result.groupKey) ?? null;
            if (inherited) { view = inherited; refine(); }
        }
        // A zoom re-requests the evaluation for the visible range (the backend evaluates the full extent and clips afterwards, so windowed
        // operations are never evaluated on a sub-range); returning to the full extent reuses the retained full-extent arrays.
        async function refine() {
            const session = getSession(), current = result; if (!session || !current || state !== 'ready') return;
            const spec = describe(session); if (!spec.eligible || spec.key !== current.key) { refresh(); return; }
            // The payload already held is the one for this view (e.g. a reset before the zoom's reply arrived): only the axis may differ, so it is laid out again.
            const wanted = viewKey(); if (current.range === wanted) { if (pane) pane.signature = ''; schedule(); return; }
            if (!view) { current.payload = current.full; current.range = 'full'; schedule(); return; }
            const range = view, started = performance.now();
            pending = wanted;
            const reply = await post(session, spec, current.key, range, wwAlignmentOffsetForDisplaySourceId(current.ref));
            // A reset (or a newer zoom) while this request was in flight supersedes it: its reply must never install the old range.
            if (reply === null || result !== current || pending !== wanted || viewKey() !== wanted) return;
            pending = null;
            if (reply.error || !usable(reply.payload)) { message = reply.error || DEFAULT_ERROR; state = 'error'; failedKey = current.key; failedVersion = session.editVersion; paintChrome(); return; }
            measure('zoom', started);
            current.payload = reply.payload; current.range = wanted; schedule();
        }
        // ---- state reconciliation ----------------------------------------------------------------------------------------------------
        // Called by the owner after any change that could matter. A changed key discards the result at once.
        function refresh() {
            const session = getSession();
            if (!session) { close(); return; }
            const spec = describe(session);
            if (result && (!spec.eligible || spec.key !== result.key)) { discard(); state = 'stale'; message = 'The configuration changed. Preview again to update.'; }
            else if (state === 'running' && (!spec.eligible || spec.key !== runningKey)) { discard(); state = 'stale'; message = 'The configuration changed. Preview again to update.'; }
            // A failure stays on screen until the configuration changes (a later edit, or a different valid configuration); a transient
            // re-validation in between does not clear it.
            else if ((state === 'error' || state === 'refused') && (session.editVersion !== failedVersion || (spec.eligible && spec.key !== failedKey))) { state = 'idle'; message = ''; }
            paintChrome(spec);
            if (result) schedule();
        }
        function paintChrome(spec = null) {
            const session = getSession();
            const described = spec || (session ? describe(session) : null);
            const busy = state === 'running', current = !!result && state === 'ready';
            run.disabled = busy || current || !described?.eligible;
            run.title = current ? 'The preview is current' : '';
            run.textContent = busy ? 'Calculating…' : 'Preview';
            let text = '';
            if (busy) text = 'Calculating…';
            else if (state === 'stale') text = described?.eligible ? message : (described?.reason || message);
            else if (state === 'error' || state === 'refused') text = message;
            else if (!current) text = described?.eligible ? 'Select Preview to calculate the result.' : (described?.reason || '');
            else if (result && !result.payload.outputs.some(o => o.waveform.values.some(v => v !== null))) text = 'The result has no valid samples.';
            status.textContent = text; status.hidden = !text;
            root.dataset.state = busy ? 'loading' : current ? 'ready' : state === 'idle' ? (described?.eligible ? 'available' : 'unavailable') : state;
            root.dataset.paneCount = String(pane ? 1 : 0);
            onChange?.();
        }
        // ---- drawing -----------------------------------------------------------------------------------------------------------------
        function labelOf(output) {
            if (output.key === 'result') return result.labels?.result || { html: escapeHtml('Result'), text: 'Result' };
            return { html: wwLineToLinePairHtml(output.key, output.phase_display), text: wwLineToLinePairText(output.key, output.phase_display) };
        }
        function colorOf(output, index) {
            const slot = WW_LINE_TO_LINE_PAIR_COLOR_SLOT[output.key];
            return CHANNEL_TRACE_COLORS[(slot ?? index) % CHANNEL_TRACE_COLORS.length];
        }
        function paintLegend(outputs) {
            const legend = pane.node.querySelector('.ww-cc-iw-legend');
            legend.replaceChildren(...outputs.map((output, index) => {
                const chip = document.createElement('span'); chip.className = 'ww-cc-iw-chip'; chip.setAttribute('role', 'listitem');
                const label = labelOf(output), wf = output.waveform;
                chip.innerHTML = '<i class="ww-cc-iw-swatch" aria-hidden="true"></i><span class="ww-cc-iw-name">' + wwRichLabelHtml(label.html) + '</span>';
                chip.querySelector('.ww-cc-iw-swatch').style.background = colorOf(output, index);
                const reduced = wf.representation === 'min_max_envelope';
                chip.title = [label.text, output.unit, reduced ? 'Display reduced to ' + wf.returned_point_count + ' of ' + wf.original_sample_count + ' samples (peak-preserving)' : ''].filter(Boolean).join(' · ');
                chip.setAttribute('aria-label', chip.title);
                return chip;
            }));
        }
        function layoutFor(outputs) {
            const groupId = result.groupId, offset = wwAlignmentOffsetForDisplaySourceId(result.ref);
            let start = Infinity, end = -Infinity;
            for (const { waveform } of outputs) { start = Math.min(start, wwSourceElapsedToViewportTime(waveform.start_time, offset)); end = Math.max(end, wwSourceElapsedToViewportTime(waveform.end_time, offset)); }
            if (view) [start, end] = view;
            const layout = wwAnalogPanelLayout(wwThemeColors(), { xTitle: { text: wwTimeAxisTitle(groupId) },
                xRange: start < end ? [wwElapsedToPlotlyX(groupId, start), wwElapsedToPlotlyX(groupId, end)] : undefined,
                xTickFormat: wwTimeAxisTickFormat(start, end, groupId), yTitle: { text: '' }, dragMode: 'zoom' });
            // A computed result can span many digits (a near-constant power); the axis makes room for its own labels instead of clipping them.
            layout.yaxis.fixedrange = true; layout.yaxis.automargin = true;
            // Display scaling only (the values are untouched): the axis spans at least MIN_VISUAL_SPAN, centred on the data and always containing it.
            let low = Infinity, high = -Infinity;
            for (const { waveform } of outputs) for (const v of waveform.values) if (v !== null && Number.isFinite(v)) { if (v < low) low = v; if (v > high) high = v; }
            const flat = displayRange(low, high); if (flat) layout.yaxis.range = flat;
            Object.assign(layout, { autosize: true, width: pane.plot.clientWidth, height: pane.plot.clientHeight });
            return layout;
        }
        function paint() {
            if (!result || !isActive() || !getSession()) return;
            const outputs = result.payload.outputs;
            if (!pane) {
                const node = paneNode();
                pane = { node, plot: node.querySelector('.ww-cc-iw-plot'), chart: node.querySelector('.ww-cc-iw-chart'), signature: '', drawn: false, applied: null, listening: false };
                holder.replaceChildren(node); sizer.observe(pane.plot);
            }
            paintLegend(outputs);
            const first = outputs[0], caption = [first.engineering_type !== 'Undefined' ? first.engineering_type : '', first.unit || 'Unit n/a'].filter(Boolean).join(' · ');
            const unitNode = pane.node.querySelector('.ww-cc-iw-unit'); unitNode.textContent = caption; unitNode.hidden = false;
            pane.node.querySelector('.ww-cc-iw-pane-status').hidden = true;
            const offset = wwAlignmentOffsetForDisplaySourceId(result.ref);
            const signature = JSON.stringify([result.id, result.range, ww.timeMode, result.groupId, wwT0ForGroup(result.groupId), offset, PowerwaveTheme.getTheme(), viewKey()]);
            if (signature === pane.signature) return;
            pane.signature = signature;
            const mine = result, target = pane;
            enqueue(async () => {
                if (result !== mine || pane !== target || target.signature !== signature || !isActive()) return;
                if (!target.plot.clientWidth || !target.plot.clientHeight) { target.signature = ''; return; } // no geometry yet; the size observer repaints
                const prepared = performance.now();
                const traces = outputs.map((output, index) => {
                    const wf = output.waveform, label = labelOf(output);
                    const channel = { sourceId: result.ref, channelName: label.text, time: wf.time };
                    const clock = wwGroupUsesClockTimeDisplay(result.groupId) && !wwHasT0(result.groupId);
                    return wwAnalogLineTrace({ x: wf.time.map(t => wwElapsedToPlotlyX(result.groupId, wwSourceElapsedToViewportTime(t, offset))), y: wf.values,
                        customdata: wwTraceCustomData({ ...channel, time: wf.time.map(t => wwSourceElapsedToViewportTime(t, offset)) }), color: colorOf(output, index), name: label.text,
                        hovertemplate: (clock ? '%{customdata}' : '%{x:.6f}s') + ': %{y}' + (output.unit ? ' ' + output.unit : '') + '<extra>' + escapeHtml(label.text) + '</extra>',
                        meta: output.key });
                });
                const layout = layoutFor(outputs);
                measure('prepare', prepared);
                const rendered = performance.now(); stats.paints++; applying++;
                try { await Plotly.react(target.chart, traces, layout, { displayModeBar: false, scrollZoom: false, doubleClick: false, responsive: false }); }
                finally { applying--; }
                if (!target.listening) {
                    target.listening = true; target.chart.on('plotly_relayout', event => relayout(event));
                    target.chart.on('plotly_doubleclick', () => resetView());
                }
                target.drawn = true; target.applied = [layout.width, layout.height];
                measure('render', rendered);
            }).catch(() => { if (pane === target) { target.signature = ''; status.textContent = 'The preview could not be drawn.'; status.hidden = false; } });
        }
        function schedule() { if (frame === null && getSession()) frame = requestAnimationFrame(() => { frame = null; paint(); }); }
        function relayout(event) {
            if (applying || !event || !result || !pane) return;
            if (event['xaxis.autorange']) { resetView(); return; }
            const low = event['xaxis.range[0]'] ?? event['xaxis.range']?.[0], high = event['xaxis.range[1]'] ?? event['xaxis.range']?.[1];
            if (low === undefined || high === undefined) return;
            const a = wwPlotlyXToElapsed(result.groupId, low), b = wwPlotlyXToElapsed(result.groupId, high);
            if (!Number.isFinite(a) || !Number.isFinite(b) || !(a < b)) return;
            const tolerance = (b - a) * 1e-9 + 1e-12;
            if (view && Math.abs(view[0] - a) <= tolerance && Math.abs(view[1] - b) <= tolerance) return;
            view = [a, b];
            viewListener?.(result.groupKey, [a, b]);
            applying++;
            Promise.resolve(Plotly.relayout(pane.chart, wwTimeAxisRelayout(a, b, result.groupId))).finally(() => { applying--; });
            clearTimeout(zoomTimer); zoomTimer = setTimeout(() => { zoomTimer = null; refine(); }, ZOOM_DEBOUNCE_MS);
        }
        function resetView() {
            if (!view) return;
            view = null; viewListener?.(result?.groupKey ?? null, null); abort(); refine();
        }
        // Linked navigation (Slice 2F): the Input Waveforms card moved the shared time axis of this result's own time group. Applied exactly like
        // a zoom of this card, but never reported back (no bounce); the re-request stays debounced, the reset reuses the retained full extent.
        function setView(range) {
            if (!result || state !== 'ready' || !pane) return false;
            if (!range) { if (!view) return true; view = null; abort(); refine(); return true; }
            const [a, b] = range, tolerance = (b - a) * 1e-9 + 1e-12;
            if (view && Math.abs(view[0] - a) <= tolerance && Math.abs(view[1] - b) <= tolerance) return true;
            view = [a, b];
            if (pane.drawn) { applying++; Promise.resolve(Plotly.relayout(pane.chart, wwTimeAxisRelayout(a, b, result.groupId))).finally(() => { applying--; }); }
            clearTimeout(zoomTimer); zoomTimer = setTimeout(() => { zoomTimer = null; refine(); }, ZOOM_DEBOUNCE_MS);
            return true;
        }
        // Only a size change redraws geometry; it never asks for a calculation.
        const sizer = new ResizeObserver(() => {
            if (!isActive() || !pane) return;
            if (!pane.drawn && pane.signature === '' && result) { schedule(); return; }
            const target = pane, width = target.plot.clientWidth, height = target.plot.clientHeight;
            if (!target.drawn || !width || !height || (target.applied && target.applied[0] === width && target.applied[1] === height)) return;
            target.applied = [width, height];
            enqueue(async () => {
                if (pane !== target || !target.drawn) return;
                const started = performance.now(); applying++;
                try { await Plotly.relayout(target.chart, { width, height }); } finally { applying--; }
                measure('resize', started);
            });
        });
        sizer.observe(holder);
        document.addEventListener('powerwave:theme-change', () => { if (result) schedule(); });
        document.addEventListener('ww-waveform-context-change', () => { if (result) schedule(); });
        run.addEventListener('click', () => { start(); });
        function close() {
            discard(); state = 'idle'; message = ''; runningKey = ''; failedKey = '';
            if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
            holder.replaceChildren(); run.disabled = true; run.textContent = 'Preview'; run.title = '';
            status.textContent = 'Complete the configuration to preview.'; status.hidden = false;
            root.dataset.state = 'unavailable'; root.dataset.paneCount = '0';
        }
        return Object.freeze({ refresh, close, stats, start() { refresh(); }, setView, onViewChange(listener) { viewListener = listener; },
            get groupKey() { return result && state === 'ready' ? result.groupKey : null; },
            get view() { return view ? [...view] : null; },
            get state() { return state; }, get current() { return result ? { key: result.key, id: result.id, outputs: result.payload.outputs.map(o => ({ key: o.key, unit: o.unit,
                engineeringType: o.engineering_type, waveformForm: o.waveform_form, points: o.waveform.time.length, representation: o.waveform.representation })), range: result.range } : null; } });
    };
    window.wwCcCreatePreview.displayRange = displayRange;
})();
