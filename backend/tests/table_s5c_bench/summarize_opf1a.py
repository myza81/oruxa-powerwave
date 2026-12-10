"""S5c-6A: summarise the OP-F1A before / after captures (raw JSONL kept outside the repository) into sanitised markdown tables, and compare the cells the two
trees showed at the same scroll positions. Run from `backend/tests` with `PYTHONPATH=..`:

    python -m table_s5c_bench.summarize_opf1a <evidence dir> [--out summary.md]

"baseline" is the frontend of `041aa83` (every logical column in the DOM); "candidate" is the OP-F1A frontend. Both ran the same specifications, fixtures, viewport
and backend, one after the other on the same host.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

ORDER = ["W1a", "F1", "W2", "W3", "W4c"]


def load(path: Path) -> list[dict]:
    out = []
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
    return out


def tag(record: dict) -> str:
    return str(record.get("commit", "")).split(":")[0]


def fmt(value, digits: int = 1):
    return "-" if value is None else (f"{value:.{digits}f}" if isinstance(value, float) else str(value))


def p(summary: dict | None, key: str, digits: int = 1):
    return fmt((summary or {}).get(key), digits)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("evidence")
    parser.add_argument("--out")
    args = parser.parse_args()
    root = Path(args.evidence)
    bench = {t: load(root / f"opf1a-{t}.jsonl") for t in ("baseline", "candidate")}
    scale = load(root / "frontend.jsonl")
    equiv = load(root / "opf1a-equivalence.jsonl")
    lines: list[str] = []
    add = lines.append

    def rows_of(records, benchmark):
        return {(r["fixture"], tag(r)): r for r in records if r.get("benchmark") == benchmark}

    add("### Rendered structure at the first usable table (same viewport, 1,600 x 900)")
    add("")
    add("| Fixture | Logical columns | Tree | Rendered rows | Channel headers drawn | Header cells | DOM cells (rows x cells) | DOM nodes |")
    add("|---|---|---|---|---|---|---|---|")
    for fx in ORDER:
        for t in ("baseline", "candidate"):
            r = next((x for x in bench[t] if x["fixture"] == fx and x["benchmark"] == "structure"), None)
            if r:
                add(f"| {fx} | {r['logicalColumns']} | {t} | {r['renderedRows']} | {r['renderedChannelHeaders']} | {r['renderedHeaderCells']} | {r['renderedCells']} | {r['domNodes']} |")
    add("")
    add("### Scrolling pacing (headless Chromium, 120 wheel events, one frame callback per display refresh; milliseconds between frames; the _notch rows are ordinary 120 px mouse-wheel notches every 33 ms, the others are stress patterns of 300 to 900 px every 16 ms)")
    add("")
    add("| Fixture | Columns | Direction | Tree | frame p50 | frame p95 | over 33 ms | long tasks | script s | layout s | task s | window requests | DOM cells after |")
    add("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for fx in ORDER:
        for label in ("vertical", "horizontal", "diagonal", "vertical_notch", "horizontal_notch"):
            for t in ("baseline", "candidate"):
                r = next((x for x in bench[t] if x["fixture"] == fx and x["benchmark"] == "scroll_pacing" and x["label"] == label), None)
                if r:
                    cpu = r.get("cpu") or {}
                    add(f"| {fx} | {r['counts_after']['logicalColumns']} | {label} | {t} | {p(r['frame_interval_ms'], 'median')} | {p(r['frame_interval_ms'], 'p95')} | {r['over_33ms']} | {r['long_tasks']} | "
                        f"{fmt(cpu.get('script_s'), 2)} | {fmt(cpu.get('layout_s'), 2)} | {fmt(cpu.get('task_s'), 2)} | {r['window_requests']} | {r['counts_after']['renderedCells']} |")
    add("")
    add("### Go to Time, Apply and Reset (milliseconds from the click to the settled table)")
    add("")
    add("| Fixture | Tree | Go to Time median | p95 | Apply median | p95 | Reset median | p95 |")
    add("|---|---|---|---|---|---|---|---|")
    for fx in ORDER:
        for t in ("baseline", "candidate"):
            r = next((x for x in bench[t] if x["fixture"] == fx and x["benchmark"] == "goto_apply_reset"), None)
            if r:
                add(f"| {fx} | {t} | {p(r['goto'], 'median')} | {p(r['goto'], 'p95')} | {p(r['apply'], 'median')} | {p(r['apply'], 'p95')} | {p(r['reset'], 'median')} | {p(r['reset'], 'p95')} |")
    add("")
    add("### Final row and final column")
    add("")
    add("| Fixture | Tree | Logical columns | Total rows | Final row rendered | Final column inside viewport | Last cell of the last row |")
    add("|---|---|---|---|---|---|---|")
    for fx in ORDER:
        for t in ("baseline", "candidate"):
            r = next((x for x in bench[t] if x["fixture"] == fx and x["benchmark"] == "final_reachability"), None)
            if r:
                add(f"| {fx} | {t} | {r['logical_columns']} | {r['total_rows']} | {r['last_row_is_final']} | {r['last_header_inside_viewport']} | {r['last_row_last_cell']} |")
    add("")
    add("### First usable table, acknowledgement and navigation (scale specification; milliseconds, p95 unless stated)")
    add("")
    add("| Fixture | Tree | first usable cold | first usable warm | Synchronise ack | Show all ack | uncached navigation | cached navigation | channel-only change | max window response bytes | heap before to after (MiB) | DOM cells |")
    add("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for fx in ORDER:
        for t in ("baseline", "candidate"):
            recs = [r for r in scale if r.get("fixture") == fx and tag(r) == t]

            def pick(benchmark, cond=lambda r: True):
                return next((r for r in recs if r.get("benchmark") == benchmark and cond(r)), None)
            cold = pick("first_usable_table", lambda r: "C1" in r.get("cache_condition", ""))
            warm = pick("first_usable_table", lambda r: "C2" in r.get("cache_condition", ""))
            ack = pick("synchronise_acknowledgement")
            show = pick("show_all_feedback")
            nav_u = pick("navigation_uncached")
            nav_c = pick("navigation_revisit")
            chan = pick("channel_only_change")
            pay = pick("window_payload")
            dom = pick("dom_and_heap")
            heap = f"{dom['heap_before_bytes'] / 2**20:.1f} to {dom['heap_after_bytes'] / 2**20:.1f}" if dom and dom.get("heap_before_bytes") else "-"
            add(f"| {fx} | {t} | {p((cold or {}).get('summary'), 'p95', 0)} | {p((warm or {}).get('summary'), 'p95', 0)} | {p((ack or {}).get('summary'), 'p95', 0)} | {p((show or {}).get('summary'), 'p95', 0)} | "
                f"{p((nav_u or {}).get('summary'), 'p95', 0)} | {p((nav_c or {}).get('summary'), 'p95', 0)} | {p((chan or {}).get('summary'), 'p95', 0)} | {fmt((pay or {}).get('max_bytes'))} | {heap} | {fmt((dom or {}).get('rendered_cells'))} |")
    add("")
    add("### Cell equivalence at 16 fixed scroll positions (rendered cells of the candidate against the baseline's cells of the same row and column)")
    add("")
    add("| Fixture | Positions | Cells compared | Mismatches | Visible columns not drawn by the candidate | Columns drawn (candidate, max) | Columns drawn (baseline) |")
    add("|---|---|---|---|---|---|---|")
    for fx in ORDER:
        by_pos: dict[tuple, dict] = defaultdict(dict)
        for r in equiv:
            if r["fixture"] == fx:
                by_pos[(r["fv"], r["fh"])][tag(r)] = r
        compared = mismatches = uncovered = positions = 0
        cand_max = base_cols = 0
        for _, pair in by_pos.items():
            if "baseline" not in pair or "candidate" not in pair:
                continue
            positions += 1
            b, c = pair["baseline"], pair["candidate"]
            cand_max = max(cand_max, len(c["rendered_keys"]))
            base_cols = max(base_cols, len(b["rendered_keys"]))
            uncovered += len(set(c["visible_keys"]) - set(c["rendered_keys"]))
            for row, cr in c["rows"].items():
                br = b["rows"].get(row)
                if br is None:
                    continue
                for key, text in cr["cells"].items():
                    if key in br["cells"]:
                        compared += 1
                        mismatches += br["cells"][key] != text
                if cr["time"] != br["time"]:
                    mismatches += 1
        add(f"| {fx} | {positions} | {compared} | {mismatches} | {uncovered} | {cand_max} | {base_cols} |")
    text = "\n".join(lines) + "\n"
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
