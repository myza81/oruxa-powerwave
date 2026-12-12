"""Table S8 diagnostic: what one calculated column costs a Table window request (DEC-221 Amendment 30, C15).

Synthetic recordings only (DEC-222). For a recording of N samples it measures, per request:
  * `resolve_calculated_column` for a calculated channel grounded on ONE recording (the gate proves alignment structurally, the axis proof is O(1) by memory identity);
  * the same for a channel calculated from TWO recordings (the existing timing gate compares the sample instants of the second recording element by element, every time:
    the O(N) cost the S8-0 assessment named);
  * a 500-row `fetch_table_window` slice of each, to put the validation in proportion.
Nothing is cached by the Table: the numbers are what every window request pays. Run:  python scripts/diagnostics/table_s8_calculated_cost.py [N] [repeats]
"""

from __future__ import annotations

import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend" / "tests"))

from app.domain.calculated_channel import CalculatedChannel, ChannelRef  # noqa: E402
from app.services.calculated_channel_registry import CalculatedChannelRegistry  # noqa: E402
from app.services.nominal_frequency_access import NominalFrequencyAccess  # noqa: E402
from app.services.nominal_frequency_registry import NominalFrequencyRegistry  # noqa: E402
from app.services.table_calculated import CalculatedReadContext, resolve_calculated_column  # noqa: E402
from app.services.table_data_service import TableSignalRequest, fetch_table_window  # noqa: E402
from app.services.workspace_registry import WorkspaceRegistry  # noqa: E402
from table_s5_oracle.production_bridge import make_active  # noqa: E402

WS = "ws-cost"
BASE = 1_772_791_500 * 10**9


def timed(fn, repeats):
    samples = []
    for _ in range(repeats):
        start = time.perf_counter()
        fn()
        samples.append((time.perf_counter() - start) * 1000.0)
    return statistics.median(samples), max(samples)


def main() -> None:
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1_000_000
    repeats = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    keys = [BASE + i * 1_000 for i in range(n)]                       # 1 MHz keys: n samples
    registry = WorkspaceRegistry()
    calc_registry = CalculatedChannelRegistry()
    for source_id in ("A", "B"):
        registry.add(make_active(source_id, keys, workspace_id=WS, analog={"VA": np.arange(n, dtype=np.float64)}))
    frequency = NominalFrequencyAccess(registry, NominalFrequencyRegistry(), manual_override_enabled=False)
    ctx = CalculatedReadContext(WS, registry, calc_registry, frequency)
    a = registry.get(WS, "A")
    time_axis = a.record.waveform_data["time"].to_numpy()
    made = datetime(2026, 12, 12, tzinfo=timezone.utc)
    ref = lambda sid: ChannelRef(kind="source", source_id=sid, channel_name="VA")  # noqa: E731
    one = CalculatedChannel(id="one", workspace_id=WS, name="one", unit="V", operation="reverse_polarity", inputs=[ref("A")], parameters={}, dependency_ids=[],
                            reference_source_id="A", time=time_axis, values=-np.arange(n, dtype=np.float64), created_at=made)
    two = CalculatedChannel(id="two", workspace_id=WS, name="two", unit="V", operation="addition", inputs=[ref("A"), ref("B")], parameters={}, dependency_ids=[],
                            reference_source_id="A", time=time_axis, values=np.arange(n, dtype=np.float64) * 2, created_at=made)
    calc_registry.add(one)
    calc_registry.add(two)

    print(f"N = {n:,} samples, {repeats} repeats (median / worst, ms)")
    for label, channel in (("grounded on one recording", one), ("calculated from two recordings", two)):
        gate = timed(lambda: resolve_calculated_column(ctx, calculated_channel_id=channel.id, reference_source_id="A", native_time=time_axis), repeats)
        window = timed(lambda: fetch_table_window(a, channels=[TableSignalRequest("calculated", channel.id, channel.id)], offset=n // 2, limit=500, include_timestamps=True,
                                                  calculated=ctx), repeats)
        raw = timed(lambda: fetch_table_window(a, channels=[TableSignalRequest("analog", "VA")], offset=n // 2, limit=500, include_timestamps=True), repeats)
        print(f"  {label:34s} validation {gate[0]:8.2f} / {gate[1]:8.2f}    500-row window {window[0]:8.2f} / {window[1]:8.2f}    (a raw column's window: {raw[0]:.2f})")


if __name__ == "__main__":
    main()
