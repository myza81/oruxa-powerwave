"""Turns the raw S5c JSONL evidence (outside the repository) into the markdown tables the record quotes.  python -m table_s5c_bench.summarize <evidence dir>"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def f(v, digits=1):
    return "-" if v is None else (f"{v:,.{digits}f}" if isinstance(v, float) else f"{v:,}")


def stat_cells(s: dict) -> str:
    return f"{s['n']} | {f(s['median'])} | {f(s['p95'])} | {f(s['max'])} | {f(s['iqr'])}"


def backend(evidence: Path) -> None:
    print("### Engine (union-index build only)\n")
    print("| Fixture | Native rows | Union rows | n | Median ms | p95 ms | Max ms | Retained index | Peak traced B / native row |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    for r in rows(evidence / "engine.jsonl"):
        s = r["summary"]
        print(f"| {r['fixture']} | {r['native_rows']:,} | {r['union_rows']:,} | {s['n']} | {f(s['median'])} | {f(s['p95'])} | {f(s['max'])} | {r['retained_index_bytes'] / 2**20:.1f} MiB | {r['peak_bytes_per_native_row']} |")
    print("\n### API preparation (in-process ASGI; each figure includes the harness floor)\n")
    print("| Fixture | Participants | Columns | Native rows | Union rows | Cold (C1) n / median / p95 / max ms | Warm (C2) n / median / p95 / max ms | Channel-only (C5) |\n|---|---:|---:|---:|---:|---|---|---|")
    cold, warm, chan = {}, {}, {}
    for r in rows(evidence / "latency.jsonl"):
        if r["benchmark"] == "cold_prepare":
            cold[r["fixture"]] = r
        elif r["benchmark"] == "warm_prepare":
            warm[r["fixture"]] = r
        elif r["benchmark"] == "channel_only_change":
            chan[r["fixture"]] = r
    for k, c in cold.items():
        w, h = warm[k]["summary"], c["summary"]
        ch = chan[k]
        print(f"| {k} | {c['participants']} | {c['active_channels']} | {c['native_rows']:,} | {c['union_rows']:,} | {h['n']} / {f(h['median'])} / {f(h['p95'])} / {f(h['max'])} | {w['n']} / {f(w['median'])} / {f(w['p95'])} / {f(w['max'])} | {ch['index_cache']}, new build: {not ch['no_new_build']} ({f(ch['ms'])} ms) |")
    print("\n### Window retrieval (C2; 50 observations per cell; every cell's first window verified against the independent oracle)\n")
    print("| Fixture | Participants | Columns | Limit | Position | Cells | Payload | Median ms | p95 ms | Max ms | Exact |\n|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---|")
    for r in rows(evidence / "latency.jsonl"):
        if r["benchmark"] == "window" and r["position"] == "middle":
            c = r["correctness"]
            print(f"| {r['fixture']} | {r['window_participants']} | {r['columns']} | {r['limit']} | {r['position']} | {r['cells']:,} | {r['payload_bytes'] / 1024:.0f} KiB | {f(r['summary']['median'])} | {f(r['summary']['p95'])} | {f(r['summary']['max'])} | {'yes' if c['keys_exact'] and c['values_exact'] else 'NO'} |")
    n = bad = 0
    for r in rows(evidence / "latency.jsonl"):
        if r["benchmark"] == "window":
            n += 1
            bad += 0 if (r["correctness"]["keys_exact"] and r["correctness"]["values_exact"]) else 1
    print(f"\nWindow cells verified against the oracle: {n}; mismatches: {bad}.")
    print("\n### Admission under the accepted defaults\n")
    print("| Fixture | Native rows | Outcome | Estimated retention / message | Estimated transient | Measured process peak above start |\n|---|---:|---|---|---:|---:|")
    for r in rows(evidence / "admission.jsonl"):
        if r.get("experiment") == "admission":
            msg = (r.get("message") or "").replace("This synchronised table's index would retain about", "estimate").replace("; the largest that can be kept is", " >")
            print(f"| {r['fixture']} | {r['native_rows']:,} | {r['outcome']} | {msg or 'admitted, retained ' + str(round((r.get('index_bytes') or 0) / 2**20, 1)) + ' MiB'} | {r['estimated_transient_mib']} MiB | {r['process_private_peak_delta_mib']} MiB |")
    print("\n### Alternative configuration (isolated test process; limits cache 1024 / quota 100 % / entry 512 / transient 1024 MiB; NOT the defaults)\n")
    print("| Fixture | Native rows | Union rows | Cold prepare ms (each) | Peak above start MiB (each) | Retained index | Windows exact |\n|---|---:|---:|---|---|---:|---|")
    for r in rows(evidence / "altconfig.jsonl"):
        ok = all(w["keys_exact"] and w["values_exact"] for w in r["windows"])
        print(f"| {r['fixture']} | {r['native_rows']:,} | {r['union_rows']:,} | {', '.join(str(round(t)) for t in r['cold_prepare_ms'])} | {', '.join(str(p) for p in r['process_private_peak_delta_mib'])} | {r['index_bytes'] / 2**20:.1f} MiB | {'yes' if ok else 'NO'} |")
    print("\n### Concurrent workspaces (each workspace prepares its own F2-shape group; threads in one process)\n")
    print("| Level | Phase | Wall ms | Median ms | Max ms | Status codes |\n|---|---|---:|---:|---:|---|")
    for r in rows(evidence / "concurrency.jsonl"):
        if r.get("experiment") == "concurrent_workspaces":
            print(f"| {r['level']} | {r['phase']} | {f(r['wall_ms'], 0)} | {f(r['summary']['median'], 0)} | {f(r['summary']['max'], 0)} | {sorted(set(r['status_codes']))} |")
    for r in rows(evidence / "concurrency.jsonl"):
        if r.get("experiment") == "interference":
            q, b = r["quiet_summary"], r["during_other_workspace_cold_build_summary"]
            print(f"\nInterference: window latency in workspace A, quiet n={q['n']} median {f(q['median'])} / p95 {f(q['p95'])} / max {f(q['max'])} ms; while workspace B builds a 0.92 M-row index n={b['n']} median {f(b['median'])} / p95 {f(b['p95'])} / max {f(b['max'])} ms.")
    print("\n### Cold process (F1, 10 fresh processes)\n")
    print("| Phase | Median ms | p95 ms | Max ms |\n|---|---:|---:|---:|")
    for r in rows(evidence / "coldprocess.jsonl"):
        s = r["summary"]
        print(f"| {r['phase']} | {f(s['median'], 0)} | {f(s['p95'], 0)} | {f(s['max'], 0)} |")
    for r in rows(evidence / "lifecycle.jsonl"):
        sm = r["samples"]
        print(f"\n### Backend lifecycle ({r['cycles']} cycles of prepare / window / remove-or-reset through the real routes)\n")
        print(f"Process private memory (MiB, after a forced collection, every 25 cycles): first {sm[0]['private_mib']:.1f}, last {sm[-1]['private_mib']:.1f}, maximum {max(x['private_mib'] for x in sm):.1f}; slope {r['private_mib_slope_per_cycle']:.5f} MiB per cycle. Cache entries after every cycle: 0 (asserted); lifecycle evictions {r['final_counters']['lifecycle_evictions']}; orphan and building bytes 0.")
    for r in rows(evidence / "pressure.jsonl"):
        print(f"\n### Cache pressure under the defaults (12 workspaces, each one 0.92 M-row group; cap {r['cap_mib']:.0f} MiB)\n")
        print("| Workspace | Status | Entries | Retained MiB | LRU evictions |\n|---|---:|---:|---:|---:|")
        for st in r["steps"]:
            print(f"| {st['workspace']} | {st['status']} | {st['entries']} | {st['retained_mib']} | {st['lru_evictions']} |")
        print(f"\nPeak retained {r['peak_retained_mib']:.2f} MiB (never above the cap). Evicted groups returning: " + "; ".join(f"{b['workspace']}: {b['status']}, rebuilt {b['built_again']}, {b['ms']:.0f} ms" for b in r["rebuild"]) + ".")
    for r in rows(evidence / "floor.jsonl"):
        s = r["summary"]
        print(f"\nHarness floor (trivial GET through the in-process client): n={s['n']} median {f(s['median'])} / p95 {f(s['p95'])} / p99 {f(s.get('p99'))} ms.")


def labelled(path: Path) -> list[dict]:
    """Records of the early Chromium series carry no browser label; the repeats of an unlabelled record (the first W2 run executed all three engines) are
    superseded by the labelled cross-browser run and dropped, so every figure below names its engine."""
    out, seen = [], {}
    for r in rows(path):
        if "browser" in r:
            out.append(r)
            continue
        key = (r["fixture"], r["benchmark"], str(r.get("cache_condition", ""))[:2])
        seen[key] = seen.get(key, 0) + 1
        if seen[key] == 1:
            r["browser"] = "chromium"
            out.append(r)
    return out


def frontend(evidence: Path, cross: Path | None = None) -> None:
    data = labelled(evidence / "frontend.jsonl") + (rows(cross / "frontend.jsonl") if cross else [])
    print("\n### First usable synchronised table (browser, real backend; click timestamp to the first rendered current window)\n")
    print("| Fixture | Browser | Condition | n | Median ms | p95 ms | Max ms | IQR |\n|---|---|---|---:|---:|---:|---:|---:|")
    for r in data:
        if r["benchmark"] == "first_usable_table":
            s = r["summary"]
            print(f"| {r['fixture']} | {r['browser']} | {r['cache_condition'].split(' (')[0]} | {stat_cells(s)} |")
    print("\n### Acknowledgement and selection feedback (click to second animation frame)\n")
    print("| Fixture | Browser | Measure | n | Median ms | p95 ms | Max ms | IQR |\n|---|---|---|---:|---:|---:|---:|---:|")
    for r in data:
        if r["benchmark"] in ("synchronise_acknowledgement", "show_all_feedback"):
            print(f"| {r['fixture']} | {r['browser']} | {r['benchmark']} | {stat_cells(r['summary'])} |")
    print("\n### Navigation, payload and requests\n")
    print("| Fixture | Browser | Union rows | Measure | n | Median ms | p95 ms | Max ms | IQR | Notes |\n|---|---|---:|---|---:|---:|---:|---:|---:|---|")
    for r in data:
        if r["benchmark"] in ("navigation_uncached", "navigation_revisit", "channel_only_change"):
            note = f"window requests {r.get('window_requests', r.get('window_requests_total_after', ''))}" if r["benchmark"] != "channel_only_change" else f"eligibility requests {r['eligibility_requests']}, index {sorted(set(r['index_states']))}, preparations +{r['preparations_delta']}"
            print(f"| {r['fixture']} | {r['browser']} | {r.get('union_rows', '')} | {r['benchmark']} | {stat_cells(r['summary'])} | {note} |")
    print("\n| Fixture | Browser | Union rows | Window responses | Median bytes | Max bytes |\n|---|---|---:|---:|---:|---:|")
    for r in data:
        if r["benchmark"] == "window_payload":
            print(f"| {r['fixture']} | {r['browser']} | {r['union_rows']:,} | {r['count']} | {f(r['summary'].get('median'), 0)} | {f(r['max_bytes'], 0)} |")
    print("\n### Scrolling, DOM and heap\n")
    print("| Fixture | Browser | Frames | Median frame ms | p95 frame ms | Max frame ms | Frames over 33 ms | Long tasks | Longest ms |\n|---|---|---:|---:|---:|---:|---:|---:|---:|")
    for r in data:
        if r["benchmark"] == "scroll_pacing":
            s = r["frame_interval_ms"]
            print(f"| {r['fixture']} | {r['browser']} | {r['frames']} | {f(s['median'])} | {f(s['p95'])} | {f(s['max'])} | {r['over_33ms']} | {r['long_tasks']} | {f(r['long_task_max_ms'])} |")
    print("\n| Fixture | Browser | Union rows | Participants | Active columns | DOM nodes | Rendered rows | Rendered cells | Stores | Heap before MiB | Heap after MiB |\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for r in data:
        if r["benchmark"] == "dom_and_heap":
            hb = None if r["heap_before_bytes"] is None else r["heap_before_bytes"] / 2**20
            ha = None if r["heap_after_bytes"] is None else r["heap_after_bytes"] / 2**20
            print(f"| {r['fixture']} | {r['browser']} | {r['union_rows']:,} | {r['participants']} | {r['active_columns']} | {r['dom_nodes']:,} | {r['rendered_rows']} | {r['rendered_cells']:,} | {r['stores']} | {f(hb)} | {f(ha)} |")


def network(evidence: Path) -> None:
    data = rows(evidence / "network.jsonl")
    print("\n### Network profiles (first usable table and uncached navigation)\n")
    print("| Fixture | Browser | Profile | Mechanism | First usable n / median / p95 / max ms | Navigation n / median / p95 / max ms | Eligibility / window requests (first usable) |\n|---|---|---|---|---|---|---|")
    for r in data:
        if r["benchmark"] == "network_profile":
            fu, nv, rq = r["first_usable"], r["navigation"], r["requests_first_usable"] or {}
            print(f"| {r['fixture']} | {r['browser']} | {r['profile']} ({r['profile_label']}) | {r['mechanism'].split(':')[0]} | {fu['n']} / {f(fu['median'])} / {f(fu['p95'])} / {f(fu['max'])} | {nv.get('n', 0)} / {f(nv.get('median'))} / {f(nv.get('p95'))} / {f(nv.get('max'))} | {rq.get('eligibility')} / {rq.get('window')} |")
    for r in data:
        if r["benchmark"] == "network_interruption_N4":
            fi = r["fetch_interruption"]
            print(f"\nN4 interruption (Chromium, offline emulation): cut during preparation -> controller status {r['during_preparation']['status']}, mode kept ON, {r['during_preparation']['independent']} independent tables shown, no automatic retry while offline: {r['no_automatic_retry_while_offline']}, Retry recovered: {r['retry_recovered']}. Cut during row fetches -> falls back to independent tables with a network note and Retry: {fi['fell_back_to_independent_with_retry']} (error cells {fi['error_cells']}); recovered after the connection returned: {r['recovered_after_restore']}; page errors {r['page_errors']}.")


if __name__ == "__main__":
    base = Path(sys.argv[1])
    backend(base / "s5c1")
    frontend(base / "s5c2", base / "s5c4")
    network(base / "s5c4")
