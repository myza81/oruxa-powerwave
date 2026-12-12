"""Generates backend/tests/data/table_copy_timestamp_vectors.json from the BACKEND's own S6 timestamp formatter (Table Page Redesign S7-5).

    python backend/tests/data/gen_table_copy_timestamp_vectors.py            writes the JSON
    python backend/tests/data/gen_table_copy_timestamp_vectors.py --check    exits 1 when the committed JSON differs from what the formatter now produces

The backend formatter (`app.services.table_export_format.TimestampFormatter`, `timestamp_header`, `day_span_of`) is the authority for the canonical timestamp text of an
export. A COPY from the Table writes the same text, produced in the browser by `wwTpFmtCanonicalTimeline` in frontend/table-format.js; this file is the independent
evidence that the two agree: every expected text here comes from Python, and the frontend is checked against it under Node (`test_table_copy_timestamp_vectors.py`) and
in Chromium, Firefox and WebKit (`browser-tests/table-s7-copy-timestamps.spec.js`). All data is synthetic: fixed instants and zones, no recording.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))                      # backend/

from app.services.table_export_format import (  # noqa: E402
    ExportPrecisionError, TimestampFormatter, day_span_of, timestamp_header,
)

NS = 1_000_000_000
DAY_NS = 86_400 * NS
OUT = HERE / "table_copy_timestamp_vectors.json"

ZONES = [
    "Asia/Kuala_Lumpur", "UTC", "America/New_York", "Europe/London", "Australia/Lord_Howe", "Pacific/Chatham", "Asia/Kathmandu", "Asia/Kolkata",
    "America/St_Johns", "Pacific/Auckland", "Europe/Dublin",
]

# whole-second instants (epoch seconds): a typical recording, midnight crossings, the instants around clock changes, and the edges of a zone's history
INSTANTS = [
    0, 86_399, 315_532_799,                                                   # 1970-01-01, the end of that day, 1999-12-31T23:59:59Z
    378_000_000, 394_000_000,                                                 # 1981-12 (Kuala Lumpur moved from +07:30 to +08:00 on 1982-01-01 00:00 local)
    1_772_759_100,                                                            # 2026-03-06T01:05:00Z (09:05:00 +08:00)
    1_772_812_799, 1_772_812_800,                                             # 2026-03-06T16:59:59Z / 17:00:00Z: a UTC and a Kuala Lumpur midnight crossing
    1_772_812_799 - 3600, 1_772_812_800 - 3600,                               # 2026-03-06T15:59:59Z / 16:00:00Z = 2026-03-07 00:00 in Kuala Lumpur
    1_772_953_199, 1_772_953_200, 1_772_953_201,                              # 2026-03-08T06:59:59Z / 07:00:00Z: New York spring forward
    1_793_520_000 - 1, 1_793_520_000, 1_793_520_001,                          # around 2026-11-01T06:00:00Z: New York fall back
    1_774_746_000 - 1, 1_774_746_000, 1_774_746_001,                          # around 2026-03-29T01:00:00Z: London spring forward
    1_792_890_000 - 1, 1_792_890_000, 1_792_890_001,                          # around 2026-10-25T01:00:00Z: London fall back
    1_775_314_800 - 1, 1_775_314_800, 1_775_314_801,                          # around 2026-04-04T15:00:00Z: Lord Howe leaves daylight time (a 30-minute change)
    1_790_955_000 - 1, 1_790_955_000, 1_790_955_001,                          # around 2026-10-03T15:30:00Z: Lord Howe enters daylight time
    1_775_920_800, 1_791_000_000, 4_102_444_799, 4_102_444_800,               # April / October 2026 in Chatham and Auckland; 2099-12-31T23:59:59Z / 2100-01-01T00:00:00Z
]
ORIGIN_FRACTIONS = [0, 123_456_000, 999_999_999, 500_000_000]
DIGITS = [0, 3, 6, 9]
KEYS = [0, 1, 1_000, 999_999, 1_000_000, 123_456_789, 999_999_999, NS, NS + 1, 5 * NS + 250_000_000, 3_600 * NS, 86_399 * NS + 999_999_999, DAY_NS, 2 * DAY_NS + 7,
        -1, -NS, -NS - 1, -123_456_789, -DAY_NS]


def texts(formatter: TimestampFormatter, keys: list[int]) -> list[str | None]:
    out: list[str | None] = []
    for key in keys:
        try:
            out.append(formatter.text(key))
        except ExportPrecisionError:
            out.append(None)                                        # refused, never truncated
    return out


def build() -> dict:
    absolute = []
    wide = [0, NS - 1, NS, 3_600 * NS + 123_456_789, -NS - 1]                     # every zone at every instant: nine fraction digits hold all of them
    for zone in ZONES:
        for epoch in INSTANTS:
            for frac in (0, 123_456_789):
                formatter = TimestampFormatter("absolute", 9, origin_epoch_s=epoch, origin_frac_ns=frac, zone=zone)
                absolute.append({"zone": zone, "origin_epoch_s": epoch, "origin_frac_ns": frac, "digits": 9, "keys": wide, "texts": texts(formatter, wide)})
    for zone in ("Asia/Kuala_Lumpur", "America/New_York"):                          # a few instants at every digit count, every origin fraction and every key (incl. refusals)
        for epoch in (1_772_759_100, 1_772_953_199, 1_793_519_999):
            for frac in ORIGIN_FRACTIONS:
                for digits in DIGITS:
                    formatter = TimestampFormatter("absolute", digits, origin_epoch_s=epoch, origin_frac_ns=frac, zone=zone)
                    absolute.append({"zone": zone, "origin_epoch_s": epoch, "origin_frac_ns": frac, "digits": digits, "keys": KEYS, "texts": texts(formatter, KEYS)})
    time_of_day = []
    for origin in (0, 12 * 3600 * NS, 86_399 * NS + 500_000_000, DAY_NS - 1):
        for digits in DIGITS:
            for prefix in (False, True):
                formatter = TimestampFormatter("time_of_day", digits, origin_time_of_day_ns=origin, day_prefix=prefix)
                time_of_day.append({"origin_tod_ns": origin, "digits": digits, "day_prefix": prefix, "keys": KEYS, "texts": texts(formatter, KEYS)})
    elapsed = []
    for digits in DIGITS:
        formatter = TimestampFormatter("elapsed", digits)
        elapsed.append({"digits": digits, "keys": KEYS, "texts": texts(formatter, KEYS)})
    day_prefix = []
    for origin in (0, 12 * 3600 * NS, DAY_NS - 1):
        for first, last in ((0, NS), (0, DAY_NS), (-1, 5), (-DAY_NS, 0), (12 * 3600 * NS, 12 * 3600 * NS + 1), (DAY_NS, 2 * DAY_NS)):
            first_day, last_day = day_span_of(origin, first, last)
            day_prefix.append({"origin_tod_ns": origin, "first": first, "last": last, "expected": not (first_day == 0 and last_day == 0)})
    headers = []
    for kind, zone, reason, prefix in (("absolute", "Asia/Kuala_Lumpur", None, False), ("absolute", "UTC", None, False), ("time_of_day", None, None, False),
                                       ("time_of_day", None, None, True), ("elapsed", None, None, False), ("elapsed", None, "clock_unverified", False)):
        headers.append({"kind": kind, "zone": zone, "elapsed_reason": reason, "day_prefix": prefix, "text": timestamp_header(kind, zone=zone, elapsed_reason=reason, day_prefix=prefix)})
    return {"format": 1, "source": "backend/app/services/table_export_format.py", "absolute": absolute, "time_of_day": time_of_day, "elapsed": elapsed, "day_prefix": day_prefix, "headers": headers}


def main() -> int:
    text = json.dumps(build(), indent=None, separators=(",", ":"), ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        return 0 if OUT.exists() and OUT.read_text(encoding="utf-8").replace("\r\n", "\n") == text else 1
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {OUT.name}: {len(text):,} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
