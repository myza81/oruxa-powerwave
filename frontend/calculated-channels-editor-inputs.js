// Slice 2D: Input Waveforms. Visual inspection of the native signals assigned to the configuration, in engineering units. This module
// owns only disposable request/plot state; it never writes the draft, never validates, calculates or substitutes samples, and never
// touches the main Waveform workspace (ww.panels / ww.displayed / its RMS display representation / its per-unit mode).
// Retrieval, reduction, timing and alignment stay in the shared helpers (DEC-127 pattern, as Event Reconstruction): wwFetchWaveformRange,
// wwAnalogLineTrace, wwAnalogPanelLayout and the time-group helpers. Engineering units only: the editor must show the values the
// calculation reads, so neither the Waveform ENG/PU selector nor the RMS display transform applies here.
(() => {
    'use strict';
    if (window.wwCcCreateInputWaveforms) return;
    const ZOOM_DEBOUNCE_MS = 140, MAX_RETAINED = 12;
    const sourceIdOf = ref => ref.kind === 'source' ? ref.source_id : ref.calculated_channel_id;
    // Pure projection (no DOM, no request): which plot pane each distinct signal belongs to. Panes split first by time group, so
    // recordings with no established common timeline are never drawn on one axis (a source with no known group is its own group), then
    // by quantity and unit so incompatible quantities never share a Y-axis. Repeated references are one entry carrying every tag.
    window.wwCcInputWaveformModel = Object.freeze({
        panes(entries) {
            const panes = new Map();
            for (const entry of entries) {
                const id = JSON.stringify([entry.groupKey, entry.quantity, entry.unit]);
                if (!panes.has(id)) panes.set(id, { id, groupKey: entry.groupKey, quantity: entry.quantity, unit: entry.unit, entries: [] });
                panes.get(id).entries.push(entry);
            }
            return [...panes.values()];
        },
        groupCount: panes => new Set(panes.map(pane => pane.groupKey)).size
    });
    window.wwCcCreateInputWaveforms = ({ getSession, operands, contextInputs, isActive }) => {
        const root = document.getElementById('wwCcInputWaveforms');
        const status = document.getElementById('wwCcInputWaveformStatus');
        const note = document.getElementById('wwCcInputWaveformNote');
        const holder = document.getElementById('wwCcInputWaveformPanes');
        const cache = new Map();       // canonical ref key -> { fingerprint, viewKey, state, status, body, error, token }
        const panes = new Map();       // pane id -> { node, chart, ... }
        const views = new Map();       // group key -> [workspace start, end] while zoomed; absent = full extent
        const stats = { requests: 0, paints: 0, relayouts: 0 };
        let frame = null, generation = 0, plan = [], entries = [], zoomTimer = null, queue = Promise.resolve(), serial = 0;
        let applying = 0; // programmatic Plotly changes in flight; their relayout reports are not user zooms
        let viewListener = null; // Slice 2F: told of every USER navigation (never of a linked one), so the owner can link the Preview card
        const measure = (name, start) => { const key = 'ww-cc-inputs:' + name; performance.clearMeasures(key); performance.measure(key, { start, end: performance.now() }); };
        const enqueue = job => { queue = queue.catch(() => {}).then(job); return queue; };
        const viewKey = groupKey => views.has(groupKey) ? JSON.stringify(views.get(groupKey)) : 'full';
        const plotWidth = () => Math.max(0, holder.clientWidth - 14);
        function fingerprint(entry) {
            const d = entry.signal.definition || {};
            return JSON.stringify([currentWorkspaceId(), ww.epoch, entry.key, wwDisplayTimingFingerprint(entry.sourceId),
                wwAlignmentOffsetForDisplaySourceId(entry.sourceId), entry.signal.unit || '', entry.signal.engineeringType || '',
                d.calibration_status ?? null, d.calibration_provenance_status ?? null, d.timing_status ?? null]);
        }
        // One entry per distinct canonical reference, in first-occurrence order (power: role order), carrying every tag it holds.
        function collect(session) {
            const order = new Map();
            const add = (ref, label, tag, kind) => {
                const key = wwCcPowerRefKey(ref);
                if (!order.has(key)) {
                    const signal = operands.resolve(ref), sourceId = sourceIdOf(ref);
                    const groupId = signal ? wwTimeGroupIdForDisplaySourceId(sourceId) : null;
                    order.set(key, { key, ref, signal, sourceId, groupId, label, tags: [], kind,
                        groupKey: groupId ?? 'source:' + wwTimingSourceIdForDisplaySourceId(sourceId),
                        channelName: signal?.name || ref.channel_name || '', unit: signal?.unit || '',
                        quantity: kind || (signal?.engineeringType && signal.engineeringType !== 'Undefined' ? signal.engineeringType : '') });
                }
                const entry = order.get(key);
                if (tag && !entry.tags.some(t => t.text === tag.text)) entry.tags.push(tag);
            };
            if (session.operationId === 'line_to_line_voltage') {
                const projection = contextInputs(session.sessionId), phase = session.context.applied?.phase_display;
                for (const { role, channelRef } of projection?.roles || []) {
                    if (!channelRef) continue;
                    const signal = operands.resolve(channelRef), described = signal ? operands.describe(signal) : null;
                    add(channelRef, described || { html: 'Unavailable input', text: 'Unavailable input' },
                        { html: wwRoleLabelHtml(role, phase), text: wwRoleLabelText(role, phase) }, 'Voltage');
                }
                return [...order.values()];
            }
            const roles = wwCcPowerRoles(session.operationId), multi = WW_CC_OPERATIONS[session.operationId]?.arity === 'multi';
            const ordered = roles.length ? roles.map(r => session.occurrences.find(o => o.role === r.id)).filter(Boolean) : session.occurrences;
            ordered.forEach((occurrence, index) => {
                const label = operands.assigned(occurrence), role = roles.find(r => r.id === occurrence.role);
                const tag = multi ? { html: String(index + 1), text: String(index + 1) }
                    : role?.pair ? { html: 'Pair ' + role.pair, text: 'Pair ' + role.pair } : null;
                add(occurrence.channelRef, { html: label.html, text: label.text }, tag, role?.kind === 'voltage' ? 'Voltage' : role?.kind === 'current' ? 'Current' : null);
            });
            return [...order.values()];
        }
        function paneNode(pane) {
            const node = document.createElement('section'); node.className = 'ww-cc-iw-pane';
            node.innerHTML = '<div class="ww-cc-iw-legend" role="list"></div><div class="ww-cc-iw-plot"><div class="ww-cc-iw-chart"></div>'
                + '<span class="ww-cc-iw-unit" hidden></span><p class="ww-cc-iw-pane-status ww-rd-readonly-note" role="status" hidden></p></div>';
            return node;
        }
        function paintLegend(pane, state) {
            const legend = pane.node.querySelector('.ww-cc-iw-legend');
            const keys = pane.entries.map(e => e.key);
            for (const chip of [...legend.children]) if (!keys.includes(chip.dataset.key)) chip.remove();
            pane.entries.forEach((entry, index) => {
                let chip = [...legend.children].find(c => c.dataset.key === entry.key);
                if (!chip) {
                    chip = document.createElement('span'); chip.className = 'ww-cc-iw-chip'; chip.setAttribute('role', 'listitem'); chip.dataset.key = entry.key;
                    chip.innerHTML = '<i class="ww-cc-iw-swatch" aria-hidden="true"></i><span class="ww-cc-iw-name"></span><span class="ww-cc-iw-note"></span>';
                }
                const tags = entry.tags.map(t => t.html).join(', '), cached = cache.get(entry.key);
                const html = wwRichLabelHtml((tags ? '<span class="ww-cc-iw-tag">' + tags + '</span> ' : '') + entry.label.html);
                const name = chip.querySelector('.ww-cc-iw-name');
                if (name.innerHTML !== html) name.innerHTML = html;
                const unavailable = !entry.signal ? 'Channel unavailable' : cached?.status === 'error' ? cached.message : '';
                const noteNode = chip.querySelector('.ww-cc-iw-note'); noteNode.textContent = unavailable; noteNode.hidden = !unavailable;
                chip.dataset.state = !entry.signal ? 'unavailable' : cached?.status || 'loading';
                chip.querySelector('.ww-cc-iw-swatch').style.background = entry.signal ? entry.color : 'transparent';
                const reduced = cached?.body?.representation === 'min_max_envelope';
                chip.title = [entry.tags.map(t => t.text).join(', '), entry.label.text, entry.unit,
                    reduced ? 'Display reduced to ' + cached.body.returned_point_count + ' of ' + cached.body.original_sample_count + ' samples (peak-preserving)' : '', unavailable]
                    .filter(Boolean).join(' · ');
                chip.setAttribute('aria-label', chip.title);
                if (legend.children[index] !== chip) legend.insertBefore(chip, legend.children[index] || null);
            });
        }
        async function retrieve(entry) {
            const prior = cache.get(entry.key), wanted = viewKey(entry.groupKey), print = fingerprint(entry);
            if (prior && prior.fingerprint === print && prior.viewKey === wanted) return;
            const width = plotWidth(); if (!width) return;
            // The previous arrays stay on screen while a zoom is re-requested (same evidence, new range); changed evidence never reuses them.
            const keep = prior?.fingerprint === print && prior.body;
            // The full-extent arrays are remembered across zooms, so returning to the full view (double-click) asks for nothing.
            const full = prior?.fingerprint === print ? (prior.viewKey === 'full' && prior.status === 'ready' ? prior.body : prior.full) || null : null;
            if (wanted === 'full' && full) {
                cache.delete(entry.key);
                cache.set(entry.key, { id: ++serial, fingerprint: print, viewKey: 'full', state: prior.state, status: 'ready', body: full, full, message: '', code: '', token: {}, ref: entry.ref });
                return;
            }
            const slot = { id: ++serial, fingerprint: print, viewKey: wanted, state: prior?.state || {}, status: keep ? 'refreshing' : 'loading',
                body: keep ? prior.body : null, full, message: '', code: '', token: {}, ref: entry.ref };
            cache.delete(entry.key); cache.set(entry.key, slot); // most recently requested last

            const version = generation, workspace = currentWorkspaceId(), epoch = ww.epoch, token = slot.token;
            const offset = wwAlignmentOffsetForDisplaySourceId(entry.sourceId), range = views.get(entry.groupKey) || null;
            const started = performance.now(); stats.requests++;
            const current = () => version === generation && workspace === currentWorkspaceId() && epoch === ww.epoch && cache.get(entry.key) === slot && slot.token === token;
            try {
                const result = await wwFetchWaveformRange({ requestState: slot.state, sourceId: entry.sourceId, channelName: entry.channelName,
                    isCalculated: entry.ref.kind === 'calculated',
                    nativeStart: range ? wwViewportTimeToSourceElapsed(range[0], offset) : null, nativeEnd: range ? wwViewportTimeToSourceElapsed(range[1], offset) : null,
                    pointBudget: wwPointBudgetForPlotWidth(Math.max(1, width - WW_PANEL_MARGIN.l - WW_PANEL_MARGIN.r)),
                    unitMode: 'engineering', timeOffsetS: offset, valueRepresentation: null });
                if (!current()) return;
                measure('retrieve', started);
                if (result.superseded) {
                    // Timing evidence moved while the request was in flight: ask again. Anything else (a removed recording) is not retried.
                    if (fingerprint(entry) !== slot.fingerprint) cache.delete(entry.key);
                    else { slot.status = 'error'; slot.code = 'unavailable'; slot.message = 'Channel unavailable'; slot.body = null; }
                    schedule(); return;
                }
                if (result.error) {
                    slot.status = 'error'; slot.code = result.error.code || 'retrieval_failed';
                    slot.message = wwFriendlyError(slot.code, result.error.message || '');
                } else {
                    const data = result.body, id = entry.ref.kind === 'calculated' ? data?.calculated_channel_id : data?.channel_name;
                    if (!data || id !== (entry.ref.kind === 'calculated' ? entry.ref.calculated_channel_id : entry.ref.channel_name)
                        || !Array.isArray(data.time) || !Array.isArray(data.values) || data.time.length !== data.values.length) {
                        slot.status = 'error'; slot.code = 'invalid_response'; slot.message = 'The waveform response was unavailable or incomplete.';
                    } else if (!data.time.length || !data.values.some(Number.isFinite)) {
                        slot.status = 'error'; slot.code = 'no_samples'; slot.message = 'No samples to display.';
                    } else { slot.status = 'ready'; slot.body = data; if (wanted === 'full') slot.full = data; }
                }
            } catch (error) {
                if (!current() || error.name === 'AbortError') return;
                slot.status = 'error'; slot.code = 'network_error'; slot.message = 'The waveform could not be retrieved.';
            }
            schedule();
        }
        function layoutFor(pane, bodies) {
            const groupId = pane.groupId, range = views.get(pane.groupKey);
            let start = Infinity, end = -Infinity;
            for (const { body, offset } of bodies) { start = Math.min(start, wwSourceElapsedToViewportTime(body.start_time, offset)); end = Math.max(end, wwSourceElapsedToViewportTime(body.end_time, offset)); }
            if (range) [start, end] = range;
            const layout = wwAnalogPanelLayout(wwThemeColors(), { xTitle: { text: wwTimeAxisTitle(groupId) },
                xRange: start < end ? [wwElapsedToPlotlyX(groupId, start), wwElapsedToPlotlyX(groupId, end)] : undefined,
                xTickFormat: wwTimeAxisTickFormat(start, end, groupId), yTitle: { text: '' }, dragMode: 'zoom' });
            layout.yaxis.fixedrange = true;
            Object.assign(layout, { autosize: true, width: pane.plot.clientWidth, height: pane.plot.clientHeight });
            return { layout, start, end };
        }
        function paint(pane) {
            const ready = pane.entries.filter(e => e.signal && ['ready', 'refreshing'].includes(cache.get(e.key)?.status));
            paintLegend(pane);
            const unit = pane.node.querySelector('.ww-cc-iw-unit'), statusNode = pane.node.querySelector('.ww-cc-iw-pane-status');
            const waiting = pane.entries.some(e => e.signal && ['loading', 'refreshing', undefined].includes(cache.get(e.key)?.status));
            const failed = pane.entries.length && pane.entries.every(e => !e.signal || cache.get(e.key)?.status === 'error');
            pane.node.dataset.state = ready.length ? (waiting ? 'loading' : 'available') : failed ? 'unavailable' : 'loading';
            statusNode.textContent = ready.length ? '' : failed ? 'No waveform available for the assigned input.' : 'Loading…';
            statusNode.hidden = !!ready.length;
            const caption = [pane.quantity, pane.unit || 'Unit n/a'].filter(Boolean).join(' · ');
            unit.textContent = caption; unit.hidden = !ready.length;
            const signature = JSON.stringify([pane.entries.map(e => [e.key, cache.get(e.key)?.id, cache.get(e.key)?.status, e.color]),
                ww.timeMode, pane.groupId, wwT0ForGroup(pane.groupId), PowerwaveTheme.getTheme(), viewKey(pane.groupKey)]);
            if (!ready.length) {
                pane.signature = '';
                if (pane.drawn) { pane.drawn = false; const chart = pane.chart; enqueue(() => { if (chart.data && window.Plotly) Plotly.purge(chart); }); }
                return;
            }
            if (signature === pane.signature) return;
            pane.signature = signature;
            const version = generation;
            enqueue(async () => {
                if (version !== generation || !isActive() || panes.get(pane.id) !== pane || pane.signature !== signature) return;
                if (!pane.plot.clientWidth || !pane.plot.clientHeight) { pane.signature = ''; return; } // no geometry yet; the size observer repaints
                const prepared = performance.now();
                const bodies = ready.map(e => ({ entry: e, body: cache.get(e.key).body, offset: wwAlignmentOffsetForDisplaySourceId(e.sourceId) }));
                const traces = bodies.map(({ entry, body }) => {
                    const channel = { sourceId: entry.sourceId, channelName: entry.channelName, time: body.time };
                    const clock = wwGroupUsesClockTimeDisplay(pane.groupId) && !wwHasT0(pane.groupId);
                    return wwAnalogLineTrace({ x: body.time.map(t => wwElapsedToPlotlyX(pane.groupId, t)), y: body.values,
                        customdata: wwTraceCustomData(channel), color: entry.color, name: entry.label.text,
                        hovertemplate: (clock ? '%{customdata}' : '%{x:.6f}s') + ': %{y}' + (body.unit ? ' ' + body.unit : '') + '<extra>' + escapeHtml(entry.label.text) + '</extra>',
                        meta: entry.key });
                });
                const { layout } = layoutFor(pane, bodies);
                measure('prepare', prepared);
                const rendered = performance.now(); stats.paints++;
                applying++;
                try { await Plotly.react(pane.chart, traces, layout, { displayModeBar: false, scrollZoom: false, doubleClick: false, responsive: false }); }
                finally { applying--; }
                if (!pane.listening) {
                    pane.listening = true; pane.chart.on('plotly_relayout', event => relayout(pane, event));
                    // Plotly's drag cover swallows the native dblclick; its own event is the reliable one (config.doubleClick stays false: no autorange).
                    pane.chart.on('plotly_doubleclick', () => resetView(pane.groupKey));
                }
                pane.drawn = true; pane.applied = [layout.width, layout.height];
                measure('render', rendered);
            }).catch(() => { if (version === generation) { pane.signature = ''; pane.node.dataset.state = 'unavailable'; statusNode.hidden = false; statusNode.textContent = 'The waveform could not be rendered.'; } });
        }
        // User zoom: the range becomes the group's shared view; panes of the same time group follow it; only then are the arrays
        // re-requested for that range (the existing viewport-based retrieval). Plotly's own reports of our programmatic changes are ignored.
        function relayout(pane, event) {
            if (applying || !event) return;
            if (event['xaxis.autorange']) { resetView(pane.groupKey); return; }
            const low = event['xaxis.range[0]'] ?? event['xaxis.range']?.[0], high = event['xaxis.range[1]'] ?? event['xaxis.range']?.[1];
            if (low === undefined || high === undefined) return;
            const a = wwPlotlyXToElapsed(pane.groupId, low), b = wwPlotlyXToElapsed(pane.groupId, high);
            if (!Number.isFinite(a) || !Number.isFinite(b) || !(a < b)) return;
            const previous = views.get(pane.groupKey);
            const tolerance = (b - a) * 1e-9 + 1e-12;
            if (previous && Math.abs(previous[0] - a) <= tolerance && Math.abs(previous[1] - b) <= tolerance) return;
            views.set(pane.groupKey, [a, b]);
            viewListener?.(pane.groupKey, [a, b]);
            for (const peer of panes.values()) {
                if (peer === pane || peer.groupKey !== pane.groupKey || !peer.drawn) continue;
                applying++; stats.relayouts++;
                Promise.resolve(Plotly.relayout(peer.chart, wwTimeAxisRelayout(a, b, peer.groupId))).finally(() => { applying--; });
            }
            applying++;
            Promise.resolve(Plotly.relayout(pane.chart, wwTimeAxisRelayout(a, b, pane.groupId))).finally(() => { applying--; });
            clearTimeout(zoomTimer); zoomTimer = setTimeout(() => { zoomTimer = null; schedule(); }, ZOOM_DEBOUNCE_MS);
        }
        function resetView(groupKey) {
            if (!views.delete(groupKey)) return;
            viewListener?.(groupKey, null);
            clearTimeout(zoomTimer); zoomTimer = null; schedule();
        }
        // Linked navigation (Slice 2F): the Preview card moved its time axis. The group's shared view follows it exactly like a zoom of one of
        // its own panes would, but this is never reported back (no bounce); retrieval stays debounced and re-requests only this group's arrays.
        function setView(groupKey, range) {
            if (!plan.some(p => p.groupKey === groupKey)) return false;
            if (!range) { if (!views.delete(groupKey)) return true; clearTimeout(zoomTimer); zoomTimer = null; schedule(); return true; }
            const previous = views.get(groupKey), [a, b] = range, tolerance = (b - a) * 1e-9 + 1e-12;
            if (previous && Math.abs(previous[0] - a) <= tolerance && Math.abs(previous[1] - b) <= tolerance) return true;
            views.set(groupKey, [a, b]);
            for (const peer of panes.values()) {
                if (peer.groupKey !== groupKey || !peer.drawn) continue;
                applying++; stats.relayouts++;
                Promise.resolve(Plotly.relayout(peer.chart, wwTimeAxisRelayout(a, b, peer.groupId))).finally(() => { applying--; });
            }
            clearTimeout(zoomTimer); zoomTimer = setTimeout(() => { zoomTimer = null; schedule(); }, ZOOM_DEBOUNCE_MS);
            return true;
        }
        function teardownPane(pane) {
            pane.signature = ''; const chart = pane.chart, node = pane.node; sizer.unobserve(pane.plot);
            enqueue(() => { if (chart.data && window.Plotly) Plotly.purge(chart); node.remove(); });
        }
        function render() {
            frame = null;
            const session = getSession();
            if (!session || !isActive()) return;
            entries = collect(session);
            for (const entry of entries) { entry.color = entry.signal ? entry.ref.kind === 'source' ? wwColorForChannel(entry.ref.source_id, entry.ref.channel_name)
                : wwColorForChannel(entry.ref.calculated_channel_id, entry.signal.name) : ''; }
            plan = wwCcInputWaveformModel.panes(entries);
            // Requests only for references that are new, whose evidence changed or whose group's view changed.
            // A reference that left the configuration stops loading at once; arrays already retrieved are kept (bounded) so removing and
            // re-adding an input, or switching a Line-to-Line output, asks for nothing while its evidence is unchanged. A recording that is
            // gone releases its arrays.
            const live = new Set(entries.map(e => e.key));
            for (const [key, slot] of cache) {
                if (live.has(key)) continue;
                if (slot.status !== 'ready' || !operands.resolve(slot.ref)) { slot.state.abortController?.abort(); cache.delete(key); }
            }
            while (cache.size > MAX_RETAINED) { const [key, slot] = cache.entries().next().value; slot.state.abortController?.abort(); cache.delete(key); }
            for (const group of [...views.keys()]) if (!plan.some(p => p.groupKey === group)) views.delete(group);
            const ids = new Set(plan.map(p => p.id));
            for (const [id, pane] of panes) if (!ids.has(id)) { teardownPane(pane); panes.delete(id); }
            let cursor = holder.firstElementChild;
            for (const spec of plan) {
                let pane = panes.get(spec.id);
                if (!pane) {
                    pane = { ...spec, node: null }; pane.node = paneNode(pane); pane.plot = pane.node.querySelector('.ww-cc-iw-plot'); pane.chart = pane.node.querySelector('.ww-cc-iw-chart');
                    pane.node.dataset.paneId = spec.id; panes.set(spec.id, pane); sizer.observe(pane.plot);
                }
                Object.assign(pane, { entries: spec.entries, groupId: spec.entries.find(e => e.signal)?.groupId ?? null });
                pane.node.dataset.quantity = spec.quantity; pane.node.dataset.unit = spec.unit;
                if (pane.node === cursor) cursor = cursor.nextElementSibling; else holder.insertBefore(pane.node, cursor);
            }
            const resolvable = entries.filter(e => e.signal);
            const message = !entries.length ? (session.operationId === 'line_to_line_voltage' ? 'Select an Engineering Context to inspect its inputs.' : 'Assign an input to inspect its waveform.') : '';
            status.textContent = message; status.hidden = !message;
            root.dataset.state = !entries.length ? 'empty' : !resolvable.length ? 'unavailable' : 'active';
            root.dataset.paneCount = String(plan.length);
            const unaligned = wwCcInputWaveformModel.groupCount(plan) > 1;
            note.textContent = unaligned ? 'These inputs are on different time bases and are not time-aligned.' : '';
            note.hidden = !unaligned;
            const historical = session.operationId === 'line_to_line_voltage' && contextInputs(session.sessionId)?.historical && entries.length;
            root.dataset.historical = String(!!historical);
            for (const entry of resolvable) retrieve(entry);
            for (const pane of panes.values()) paint(pane);
        }
        function schedule() { if (frame === null && getSession()) frame = requestAnimationFrame(render); }
        // Only a size change redraws geometry; it never asks for data.
        // One observer for the card and for every pane's plot area (a pane that appears or disappears changes its siblings' heights without
        // changing the card's). It only resizes geometry; it never asks for data.
        const sizer = new ResizeObserver(() => {
            if (!isActive()) return;
            // A card that gained a width only now (first layout, a stacked reflow) may still owe its first request or its first paint.
            if (plotWidth() && (entries.some(e => e.signal && !cache.has(e.key)) || [...panes.values()].some(p => !p.drawn && p.signature === ''))) schedule();
            for (const pane of panes.values()) {
                if (!pane.drawn) continue;
                const version = generation, width = pane.plot.clientWidth, height = pane.plot.clientHeight;
                if (!width || !height || (pane.applied && pane.applied[0] === width && pane.applied[1] === height)) continue;
                pane.applied = [width, height];
                enqueue(async () => {
                    if (version !== generation || panes.get(pane.id) !== pane || !pane.drawn) return;
                    const started = performance.now(); applying++;
                    try { await Plotly.relayout(pane.chart, { width, height }); } finally { applying--; }
                    measure('resize', started);
                });
            }
        });
        sizer.observe(holder);
        document.addEventListener('powerwave:theme-change', () => { if (getSession()) schedule(); });
        document.addEventListener('ww-waveform-context-change', () => { if (getSession()) schedule(); });
        return Object.freeze({ schedule, stats, get panes() { return plan; },
            viewOf: groupKey => views.has(groupKey) ? [...views.get(groupKey)] : null,
            setView, onViewChange(listener) { viewListener = listener; },
            start() { schedule(); },
            catalogue() { schedule(); },
            close() {
                generation++; if (frame !== null) cancelAnimationFrame(frame); frame = null; clearTimeout(zoomTimer); zoomTimer = null;
                for (const slot of cache.values()) slot.state.abortController?.abort();
                cache.clear(); views.clear(); entries = []; plan = [];
                for (const pane of panes.values()) teardownPane(pane);
                panes.clear(); holder.replaceChildren();
                status.hidden = false; status.textContent = 'Assign an input to inspect its waveform.'; note.hidden = true; root.dataset.state = 'empty'; root.dataset.paneCount = '0';
            } });
    };
})();
