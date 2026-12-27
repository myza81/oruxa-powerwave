// Saved-result inspection only. Engineering arrays, reduction, units and time
// authority remain in the existing services/shared Waveform helpers.
(() => {
    'use strict';
    if (window.wwCcWaveformInspection) return;
    const page = document.getElementById('pageCalculatedChannels');
    const foundation = document.getElementById('wwCcFoundation');
    const savedView = document.getElementById('wwCcSavedView');
    const body = document.getElementById('wwCcWaveformBody');
    const chart = document.getElementById('wwCcWaveformChart');
    const plot = document.getElementById('wwCcWaveformPlot');
    const label = document.getElementById('wwCcWaveformLabel');
    const status = document.getElementById('wwCcWaveformStatus');
    const unit = document.getElementById('wwCcWaveformUnit');
    let generation = 0, paintRevision = 0, previousId = null;
    let request = null, pendingKey = null, saved = null, painted = '', ready = false;
    let scheduled = false, force = false, resizeFrame = null;
    let plotQueue = Promise.resolve();
    // The saved waveform is read and drawn only while the Saved Channels view is on screen; hiding the view aborts and purges it.
    const visible = () => !page.hidden && !foundation.hidden && !savedView.hidden;
    // The shared calculated adapter uses the existing "Calculated" kind;
    // the fetch core's raw-Current exception must not be applied to these results.
    const mode = () => ww.unitMode;
    function context(calc) {
        return JSON.stringify([currentWorkspaceId(), ww.epoch, calc.id, wwDisplayTimingFingerprint(calc.id),
            wwAlignmentOffsetForDisplaySourceId(calc.id), mode(calc), wwDisplayBasisGenerations.get(calc.id) || 0,
            calc.timing_status, calc.calibration_provenance_status]);
    }
    function measure(name, start) {
        const key = 'ww-cc-inspection:' + name;
        performance.clearMeasures(key); performance.measure(key, { start, end: performance.now() });
    }
    function enqueue(job) {
        plotQueue = plotQueue.catch(() => {}).then(job);
        return plotQueue;
    }
    function retire() {
        generation++; paintRevision++;
        request?.abortController?.abort(); request = null; pendingKey = null; saved = null; painted = ''; ready = false;
        chart.hidden = true; unit.hidden = true; label.hidden = true;
        delete chart.dataset.calculatedId;
        enqueue(() => { if (chart.data && window.Plotly) Plotly.purge(chart); });
    }
    function state(name, message, code = '') {
        body.dataset.state = name; body.dataset.errorCode = code;
        body.setAttribute('aria-busy', String(name === 'loading'));
        status.textContent = message; status.hidden = name === 'available';
    }
    function cap(channel) {
        const resolved = wwWaveformAxisUnit({ chartEl: chart, channels: [channel] }, 'y');
        unit.textContent = resolved.text; unit.title = resolved.description;
        const size = chart._fullLayout?._size;
        if (size) {
            unit.style.left = (size.l + 3) + 'px'; unit.style.top = Math.max(0, size.t - 10) + 'px';
            unit.style.maxWidth = Math.max(0, (size.w - 8) / 2) + 'px';
        }
        unit.hidden = false;
    }
    function draw(calc) {
        if (!saved || !visible()) return;
        const groupId = wwTimeGroupIdForDisplaySourceId(calc.id);
        const signature = JSON.stringify([saved.key, ww.timeMode, groupId, wwT0ForGroup(groupId),
            wwCalculatedChannelDisplayText(calc), wwColorForChannel(calc.id, calc.name), PowerwaveTheme.getTheme()]);
        if (signature === painted) return;
        painted = signature;
        const version = generation, revision = ++paintRevision, data = saved.body;
        enqueue(async () => {
            if (version !== generation || revision !== paintRevision || !visible()) return;
            const prepareStart = performance.now();
            const channel = { ...wwCalculatedChannelMeta(calc),
                engineeringQuantity: calc.display_axis_quantity, unit: data.unit, time: data.time, values: data.values,
                color: wwColorForChannel(calc.id, calc.name) };
            const trace = wwBuildTrace(channel);
            trace.uid = calc.id; trace.hoverinfo = 'skip';
            const offset = wwAlignmentOffsetForDisplaySourceId(calc.id);
            const start = wwSourceElapsedToViewportTime(data.start_time, offset);
            const end = wwSourceElapsedToViewportTime(data.end_time, offset);
            const layout = wwAnalogPanelLayout(wwThemeColors(), {
                xTitle: { text: wwTimeAxisTitle(groupId) },
                xRange: start < end ? [wwElapsedToPlotlyX(groupId, start), wwElapsedToPlotlyX(groupId, end)] : undefined,
                xTickFormat: wwTimeAxisTickFormat(start, end, groupId), yTitle: { text: '' }, dragMode: false,
            });
            Object.assign(layout.xaxis, { fixedrange: true, showspikes: false });
            Object.assign(layout.yaxis, { fixedrange: true, showspikes: false });
            Object.assign(layout, { hovermode: false, autosize: true, width: plot.clientWidth, height: plot.clientHeight });
            const reference = wwPuReferenceStatus(data.per_unit_status, data.per_unit_reference_compatibility, data.per_unit_verification_state) ||
                (mode(calc) === 'per_unit' && data.per_unit_status === 'base_required'
                    ? { label: 'PU unavailable', detail: 'No applicable per-unit base is available. Engineering values are shown.' } : null);
            label.innerHTML = wwRichLabelHtml(wwCalculatedChannelNameHtml(calc) + escapeHtml(data.unit ? ' (' + data.unit + ')' : '') + wwPuReferenceBadgeHtml(reference));
            // Native attributes cannot render rich electrical notation.
            chart.setAttribute('aria-label', wwCalculatedChannelDisplayText(calc) + (data.unit ? ' (' + data.unit + ')' : '') + ' — saved waveform');
            measure('prepare', prepareStart);
            chart.hidden = false;
            const renderStart = performance.now();
            await Plotly.react(chart, [trace], layout, { staticPlot: true, displayModeBar: false, scrollZoom: false, doubleClick: false, responsive: false });
            measure('render', renderStart);
            if (version !== generation || revision !== paintRevision || !visible()) return;
            ready = true; label.hidden = false; cap(channel);
            chart.dataset.calculatedId = calc.id;
            state('available', '');
        }).catch(() => {
            if (version !== generation) return;
            retire(); state('error', 'The saved waveform could not be rendered.', 'render_failed');
        });
    }
    async function refresh() {
        scheduled = false;
        if (!visible()) return;
        const mustFetch = force; force = false;
        const id = wwCcNavigator.selectedId;
        const calc = id ? ww.calculatedChannels.get(id) : null;
        if (!calc) {
            const removed = previousId && !ww.calculatedChannels.has(previousId);
            retire(); delete body.dataset.calculatedId;
            state(removed ? 'removed' : 'empty', removed ? 'The selected calculated channel is no longer available.' : 'Select a calculated channel to inspect its saved waveform.');
            return;
        }
        const key = context(calc);
        if (!mustFetch && saved?.key === key) { draw(calc); return; }
        if (!mustFetch && pendingKey === key) return;
        retire(); previousId = id; pendingKey = key; body.dataset.calculatedId = id;
        state('loading', 'Loading saved waveform…');
        const version = generation, workspace = currentWorkspaceId(), epoch = ww.epoch;
        request = { ...wwCalculatedChannelMeta(calc) };
        const budget = wwPointBudgetForPlotWidth(Math.max(1, plot.clientWidth - WW_PANEL_MARGIN.l - WW_PANEL_MARGIN.r));
        const retrievalStart = performance.now();
        try {
            const result = await wwFetchChannelRange(request, null, null, budget);
            if (version !== generation || workspace !== currentWorkspaceId() || epoch !== ww.epoch || id !== wwCcNavigator.selectedId || !visible()) return;
            pendingKey = null;
            const latest = ww.calculatedChannels.get(id);
            if (!latest || context(latest) !== key) { schedule(); return; }
            measure('retrieve', retrievalStart);
            if (result.superseded) { state('unavailable', 'The saved waveform is unavailable in the current timing context.'); return; }
            if (result.error) {
                const error = result.error;
                state(error.code === 'incompatible_time_base' ? 'timing-incompatible' : 'unavailable',
                    wwFriendlyError(error.code, error.message || (typeof error === 'string' ? error : '')), error.code || 'retrieval_failed');
                return;
            }
            const data = result.body;
            if (!data || data.calculated_channel_id !== id || !Array.isArray(data.time) || !Array.isArray(data.values) || data.time.length !== data.values.length) {
                state('error', 'The saved waveform response was unavailable or incomplete.', 'invalid_response'); return;
            }
            if (!data.time.length || !data.values.some(Number.isFinite)) { state('empty-data', 'No saved waveform samples are available to display.'); return; }
            saved = { key, body: data }; draw(latest);
        } catch (error) {
            if (version !== generation || error.name === 'AbortError') return;
            pendingKey = null; state('error', 'The saved waveform could not be retrieved. Select another channel or return to this page to retry.', 'network_error');
        }
    }
    function schedule(revalidate = false) {
        force ||= revalidate;
        if (!scheduled) { scheduled = true; queueMicrotask(refresh); }
    }
    document.getElementById('wwCcNavigatorList').addEventListener('ww-cc-selection-change', () => schedule());
    wwSignalCatalogueSubscribe(event => {
        if (event.type === 'reset') { retire(); previousId = null; schedule(); return; }
        schedule();
    });
    document.addEventListener('powerwave:theme-change', () => schedule());
    document.addEventListener('ww-waveform-context-change', event => {
        const calc = ww.calculatedChannels.get(wwCcNavigator.selectedId);
        const ids = event.detail?.sourceIds;
        const affected = !ids || (calc && (ids.includes(calc.id) || wwTimingSourcesForDisplay(calc.id).some(id => ids.includes(id))));
        schedule(event.detail?.reason === 'basis' && affected && calc && mode(calc) === 'per_unit');
    });
    const visibility = new MutationObserver(() => {
        if (visible()) schedule(true); else { retire(); force = true; }
    });
    visibility.observe(page, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(foundation, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(savedView, { attributes: true, attributeFilter: ['hidden'] });
    new ResizeObserver(() => {
        if (resizeFrame !== null || !ready || !visible()) return;
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = null; const version = generation;
            enqueue(async () => {
                if (version !== generation || !ready || !visible()) return;
                const started = performance.now();
                await Plotly.relayout(chart, { width: plot.clientWidth, height: plot.clientHeight });
                const calc = ww.calculatedChannels.get(wwCcNavigator.selectedId);
                if (version === generation && saved && calc) cap({ sourceId: calc.id, channelName: calc.name, unit: saved.body.unit });
                measure('resize', started);
            });
        });
    }).observe(plot);
    window.wwCcWaveformInspection = Object.freeze({});
    schedule();
})();
