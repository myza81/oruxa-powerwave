"""Table redesign S0 / D2 -- what 'shortest round-trip' display looks like on real recordings.

Read-only. For each analog column of the given COMTRADE recordings: how many significant digits the shortest
round-trip text of the stored float64 needs, and how much the CURRENT Table formatter (``wwFormatEngineeringValue``:
1 decimal for |v| >= 1, 3 decimals for |v| >= 0.001, 2-digit exponent below) loses. JavaScript's ``String(number)`` and
Python's ``repr(float)`` are both the shortest text that parses back to the same double, so ``repr`` here is what the
new Table would show and what Copy/Export would write.

    python scripts/diagnostics/table_s0_numeric_display_evidence.py --backend backend <file.cfg> [<file.cfg> ...]
"""
from __future__ import annotations

import argparse
import re
import sys
import warnings
from pathlib import Path

import numpy as np


def significant_digits(text: str) -> int:
    mantissa = text.lower().split("e")[0].replace("-", "").replace(".", "").lstrip("0")
    return len(mantissa.rstrip("0")) or 1


def current_formatter(value: float) -> str:  # frontend/index.html wwFormatEngineeringValue, ported 1:1
    if not np.isfinite(value):
        return "—"
    if value == 0:
        return "0.0"
    a = abs(value)
    if a >= 1:
        return f"{value:.1f}"
    if a >= 0.001:
        return f"{value:.3f}"
    return re.sub(r"e([+-])0*(\d)", r"e\1\2", f"{value:.2e}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="backend")
    ap.add_argument("--sample", type=int, default=2000, help="rows sampled per column (evenly spaced)")
    ap.add_argument("cfg", nargs="+")
    args = ap.parse_args()
    sys.path.insert(0, args.backend)
    warnings.simplefilter("ignore")
    from app.providers.comtrade import ComtradeProvider

    for cfg in args.cfg:
        rec = ComtradeProvider().load(Path(cfg))
        frame = rec.waveform_data
        analog = [c.name for c in rec.analog_channels]
        idx = np.linspace(0, len(frame) - 1, min(args.sample, len(frame))).astype(int)
        digits, lossy, rel_err, texts = [], 0, [], 0
        for name in analog:
            for v in frame[name].to_numpy()[idx]:
                v = float(v)
                if not np.isfinite(v):
                    continue
                texts += 1
                digits.append(significant_digits(repr(v)))
                shown = current_formatter(v)
                try:
                    back = float(shown)
                except ValueError:
                    continue
                if back != v:
                    lossy += 1
                    if v != 0:
                        rel_err.append(abs(back - v) / abs(v))
        d = np.asarray(digits)
        print(f"{Path(cfg).name}: analog columns={len(analog)} sampled values={texts:,}")
        print(f"    shortest round-trip significant digits: median {int(np.median(d))}, p95 {int(np.percentile(d, 95))}, max {d.max()}; "
              f">=12 digits: {100 * (d >= 12).mean():.1f}%, >=15 digits: {100 * (d >= 15).mean():.1f}%")
        print(f"    current formatter changes the value for {100 * lossy / texts:.1f}% of cells; median relative error {np.median(rel_err) if rel_err else 0:.2e}, max {max(rel_err) if rel_err else 0:.2e}")


if __name__ == "__main__":
    main()
