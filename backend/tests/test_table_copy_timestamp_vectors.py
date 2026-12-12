"""S7-5: the canonical timestamp text of a Table COPY equals the backend's S6 export text.

`data/table_copy_timestamp_vectors.json` is generated from the backend formatter (`app.services.table_export_format`) by `data/gen_table_copy_timestamp_vectors.py`. The
frontend counterpart (`wwTpFmtCanonicalTimeline` in `frontend/table-format.js`) is checked against it under Node here and in Chromium, Firefox and WebKit by
`browser-tests/table-s7-copy-timestamps.spec.js`. Both run the same comparison (`browser-tests/support/copy_timestamp_check.js`).

Known, documented limitation (not a defect of either side): the backend reads the time-zone database installed with the server and a browser reads its own, so a zone
whose rules changed between the two database versions can give a different UTC offset for the same instant (observed while building these vectors: Africa/Casablanca after
October 2026, tzdata 2026d in Python against ICU 78.2 / tzdata 2026a in Node). The Table's own display and the S6 export are subject to the same skew; the vectors use zones
whose 2026 rules both databases agree on.
"""

from __future__ import annotations

import importlib.util
import json
import re
import shutil
import subprocess
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parent / "data"
ROOT = Path(__file__).resolve().parents[2]
VECTORS = DATA / "table_copy_timestamp_vectors.json"


_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d+)([+-])(\d{2}):(\d{2})(?::(\d{2}))?$")


def _instant(text: str):
    """(epoch seconds, fraction digits) of a canonical absolute text: independent of which wall clock and offset wrote it."""
    m = _ISO.match(text)
    if not m:
        return None
    y, mo, d, h, mi, s = (int(m.group(i)) for i in range(1, 7))
    offset = (-1 if m.group(8) == "-" else 1) * (int(m.group(9)) * 3600 + int(m.group(10)) * 60 + int(m.group(11) or 0))
    return int(datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc).timestamp()) - offset, m.group(7)


def test_the_vectors_are_what_the_backend_formatter_produces() -> None:
    """Regenerate the vectors from the backend formatter and compare with the committed file. A DIFFERENT TIME-ZONE DATABASE on this machine may give another wall clock and
    offset for the same instant (a recorded, documented skew): that alone is reported as a warning. Any other difference -- a digit, a format, a day prefix, a header, a
    refusal, or an instant that moved -- fails."""
    spec = importlib.util.spec_from_file_location("gen_table_copy_timestamp_vectors", DATA / "gen_table_copy_timestamp_vectors.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    fresh = json.loads(json.dumps(module.build()))
    committed = json.loads(VECTORS.read_text(encoding="utf-8"))
    for section in ("time_of_day", "elapsed", "day_prefix", "headers"):
        assert fresh[section] == committed[section], f"section {section} drifted from the backend formatter"
    assert len(fresh["absolute"]) == len(committed["absolute"])
    skewed: set[str] = set()
    for new, old in zip(fresh["absolute"], committed["absolute"]):
        assert {k: v for k, v in new.items() if k != "texts"} == {k: v for k, v in old.items() if k != "texts"}, "an absolute case changed"
        for a, b in zip(new["texts"], old["texts"]):
            if a == b:
                continue
            assert a is not None and b is not None and _instant(a) == _instant(b), f"{new['zone']}: a canonical text changed other than by wall clock and offset: {a!r} vs {b!r}"
            skewed.add(new["zone"])
    if skewed:
        warnings.warn(f"the installed time-zone database differs from the one the vectors were generated with for: {sorted(skewed)} (same instants, other wall clock / offset)")


def test_the_vectors_cover_the_cases_the_owner_named() -> None:
    data = json.loads(VECTORS.read_text(encoding="utf-8"))
    zones = {case["zone"] for case in data["absolute"]}
    assert {"Asia/Kuala_Lumpur", "UTC", "America/New_York", "Europe/London", "Australia/Lord_Howe", "Pacific/Chatham", "Asia/Kathmandu"} <= zones
    digits = {case["digits"] for case in data["absolute"]}
    assert digits == {0, 3, 6, 9}                                                  # up to nanosecond precision
    offsets = {text[-6:] for case in data["absolute"] for text in case["texts"] if text}
    assert {"+08:00", "+00:00", "-05:00", "-04:00", "+01:00", "+10:30", "+11:00", "+12:45", "+13:45", "+05:45"} <= offsets          # offset transitions, 30- and 45-minute zones
    assert any(text is None for case in data["absolute"] for text in case["texts"])                                                     # a key that needs more digits is refused
    assert any(text and text.startswith("D1 ") for case in data["time_of_day"] for text in case["texts"] if text)                       # day displacement
    assert any(text and text.startswith("D-1 ") for case in data["time_of_day"] for text in case["texts"] if text)
    assert any(text and text.startswith("-") for case in data["elapsed"] for text in case["texts"] if text)


def test_the_frontend_formatter_equals_the_vectors_under_node() -> None:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed")
    done = subprocess.run([node, str(DATA / "check_table_copy_timestamps.js")], capture_output=True, text=True, cwd=ROOT)
    assert done.returncode == 0, done.stdout[:2000] + done.stderr[:500]
