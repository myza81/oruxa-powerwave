"""The sample-instant arrays are never mutated in place (DEC-015): the precondition of the S8 timing-proof cache (DEC-221 Amendment 32).

`record.waveform_data["time"]` of a recording and the `time` of a retained calculated result are the arrays the cache identifies by the identity of the array that
owns their memory. If one of them could change in place, a cached "compatible" outcome could outlive the change. Two independent pieces of evidence:
  * a static audit of the application for the ways an array or a data frame column is written in place (assignment into `waveform_data`, `.loc` / `.at` writes,
    `inplace=True`, `writeable = True`, `setflags`, `np.copyto`, an assignment into the `time` column) -- none exists;
  * a runtime audit: every sample-instant array of a workspace (recordings and calculated results) is frozen (`flags.writeable = False` on the OWNING array, so a
    write through any alias raises), the Table's real flows run against them (independent window, calculated timing gate on a cross-recording result, independent
    and synchronised export), and the bytes are unchanged afterwards. A single in-place write anywhere in those paths raises `ValueError: assignment destination
    is read-only` and fails the test.
Synthetic recordings only (DEC-222).
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import numpy as np
import pytest

from app.domain.calculated_channel import ChannelRef
from test_table_calculated_export_s8 import A_KEYS, add_calculated, calc_cols  # noqa: F401
from test_table_export_service import (  # noqa: F401  (pytest fixtures and helpers of the S6 export bench)
    BASE, BASE_URL, H, MS, NAN, WS, add, client, download, independent, pair, read_csv, run_export, runtime, synchronised, wait_for,
)

APP = Path(__file__).resolve().parents[1] / "app"

#: The ways a sample-instant array (or the column that owns it) is written in place.
IN_PLACE_WRITES = {
    "assignment into a waveform_data column": r"waveform_data\[[^\]]+\]\s*(=|\+=|-=|\*=|/=)(?!=)",
    "label-based write on waveform_data": r"waveform_data\.(loc|at|iat)\b",
    "assignment into the time column": r"\[\"time\"\]\s*(=|\+=|-=|\*=|/=)(?!=)",
    "inplace=True": r"inplace\s*=\s*True",
    "re-enabling writes": r"writeable\s*=\s*True|\.setflags\(",
    "np.copyto": r"\bnp\.copyto\(",
}


def _code_lines(path: Path):
    """The file's lines without comments and docstring-only lines (what runs, not what is said)."""
    inside = False
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        stripped = line.strip()
        quotes = stripped.count('"""') + stripped.count("'''")
        if inside:
            inside = quotes % 2 == 0
            continue
        if quotes % 2 == 1:
            inside = True
            continue
        if stripped.startswith("#") or (quotes and stripped.startswith(('"""', "'''"))):
            continue
        yield number, re.sub(r"\s#.*$", "", line)


def test_no_production_code_writes_a_sample_instant_array_in_place():
    findings = []
    for path in sorted(APP.rglob("*.py")):
        for number, line in _code_lines(path):
            for label, pattern in IN_PLACE_WRITES.items():
                if re.search(pattern, line):
                    findings.append(f"{path.relative_to(APP)}:{number}: {label}: {line.strip()}")
    assert findings == [], "\n".join(findings)


def _owner(array: np.ndarray) -> np.ndarray:
    while isinstance(array.base, np.ndarray):
        array = array.base
    return array


def _digest(array: np.ndarray) -> str:
    return hashlib.sha256(np.ascontiguousarray(array).tobytes()).hexdigest()


def _freeze_every_sample_instant_array(client) -> dict[str, tuple[np.ndarray, str]]:
    frozen: dict[str, tuple[np.ndarray, str]] = {}
    for active in client.app.state.workspace_registry.list_for_workspace(WS):
        root = _owner(active.record.waveform_data["time"].to_numpy())
        frozen[f"recording {active.metadata.source_id}"] = (root, _digest(root))
        root.flags.writeable = False
    for channel in client.app.state.calculated_channel_registry.list_for_workspace(WS):
        root = _owner(channel.time)
        frozen[f"calculated {channel.id}"] = (root, _digest(root))
        root.flags.writeable = False
    return frozen


def test_the_tables_flows_never_write_a_sample_instant_array_and_leave_every_byte_unchanged(client, pair):
    keys = [BASE + i * MS for i in range(10)]
    add(client, "C", keys, analog={"VA": np.arange(10, dtype=np.float64)})
    add(client, "D", keys, analog={"VA": np.arange(10, dtype=np.float64) * 2.0})
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64) * -3.0, name="negVA")
    add_calculated(client, "calc-CD", "C", np.arange(10, dtype=np.float64) * 3.0, name="C+D",
                   inputs=[ChannelRef(kind="source", source_id="C", channel_name="VA"), ChannelRef(kind="source", source_id="D", channel_name="VA")])
    frozen = _freeze_every_sample_instant_array(client)
    assert len(frozen) == 6 and not any(root.flags.writeable for root, _ in frozen.values())
    with pytest.raises(ValueError, match="read-only"):
        next(iter(frozen.values()))[0][0] = 0.0                                  # the freeze is real: a write through the owning array would raise

    window = {"channels": [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "C+D", "calculated_channel_id": "calc-CD"}], "offset": 0, "limit": 10,
              "include_timestamps": True}
    for _ in range(3):                                                           # cold, then warm (timing-proof cache hits)
        response = client.post(f"/api/v1/workspaces/{WS}/sources/C/table-window", json=window, headers=H)
        assert response.status_code == 200, response.text
        assert [c["availability"] for c in response.json()["columns"]] == ["available", "available"]
    assert client.get(f"/api/v1/workspaces/{WS}/calculated-channels", headers=H).status_code == 200      # the catalogue's timing metadata reads them too

    job = run_export(client, independent("C", calc_cols(("C", "analog", "VA"), ("C", "calculated", "calc-CD", "C+D"))))
    assert [r[2] for r in read_csv(download(client, job))[1:]] == [f"{i * 3:g}" for i in range(10)]
    job = run_export(client, synchronised("A", ["A", "B"], calc_cols(("A", "analog", "VA"), ("A", "calculated", "calc-A", "negVA"), ("B", "analog", "VA"))))
    assert len(read_csv(download(client, job))) == 13                            # the union of A and B: 12 rows and the header

    for label, (root, digest) in frozen.items():
        assert _digest(root) == digest, f"{label}: the sample instants changed"
