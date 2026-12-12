"""Table S8-3: calculated columns in a SYNCHRONISED Table (`/table-groups/{group}/window`, additive `calculated` kind).

Recordings are synthetic `ActiveSource`s with exact canonical keys (the S5 oracle bridge) and the calculated channels are built from the domain model on
those exact arrays, so every expectation is arithmetic on keys and values the test chose. What is established:
  * a calculated column is gathered through the SAME union index as a native column (the row axis is the participants' native axes; a calculated
    channel adds no axis): the recording's own sample at each union row where it has one, `missing` (never zero) where it has none;
  * a recording declared by a calculated channel ALONE is a participant, and every S5 eligibility and refusal rule applies to it unchanged (they depend on the
    recordings and their axes, not on columns);
  * adding or removing a calculated column never rebuilds the union index and never changes the group's tokens;
  * a calculated channel is declared only under the recording that owns it; inputs of a calculated channel are NOT made participants;
  * a result that is not usable answers per column (reason, no values) and never fails the native columns.
"""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.main import create_app
from app.services import table_calculated
from table_s5_oracle.production_bridge import make_active

WS = "ws-sync-calc"
BASE = 1_772_791_500 * 10**9 + 123_456_000
MS = 1_000_000


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def add(client, source_id, keys, **kwargs):
    active = make_active(source_id, keys, workspace_id=WS, **kwargs)
    client.app.state.workspace_registry.add(active)
    return active


def grid(start_ns, step_ns, n):
    return [BASE + start_ns + i * step_ns for i in range(n)]


def url(group_id="A", tail=""):
    return f"/api/v1/workspaces/{WS}/table-groups/{group_id}{tail}"


def add_calculated(client, cid, reference, values, *, inputs=None, name=None, operation="reverse_polarity", unit="V"):
    active = client.app.state.workspace_registry.get(WS, reference)
    channel = CalculatedChannel(
        id=cid, workspace_id=WS, name=name or cid, unit=unit, operation=operation,
        inputs=inputs or [ChannelRef(kind="source", source_id=reference, channel_name="VA")], parameters={}, dependency_ids=[],
        reference_source_id=reference, time=active.record.waveform_data["time"].to_numpy(), values=np.asarray(values, dtype=np.float64),
        created_at=datetime(2026, 12, 12, tzinfo=timezone.utc),
    )
    client.app.state.calculated_channel_registry.add(channel)
    return channel


def decl(*specs):
    """specs: (source_id, [("analog", "VA") | ("calculated", cid), ...])"""
    out = []
    for sid, channels in specs:
        refs = []
        for kind, ident in channels:
            refs.append({"kind": "calculated", "name": "c", "calculated_channel_id": ident} if kind == "calculated" else {"kind": kind, "name": ident})
        out.append({"source_id": sid, "channels": refs})
    return out


def col(source_id, kind, ident, **extra):
    base = {"source_id": source_id, "kind": kind, "name": ident}
    if kind == "calculated":
        base = {"source_id": source_id, "kind": "calculated", "name": "c", "calculated_channel_id": ident}
    return {**base, **extra}


A_KEYS = grid(0, MS, 10)
B_KEYS = [BASE + 3 * MS, BASE + 4 * MS, BASE + 6 * MS, BASE + 7 * MS + 500_000, BASE + 9 * MS, BASE + 12 * MS]


@pytest.fixture
def pair(client):
    a = add(client, "A", A_KEYS, analog={"VA": np.arange(10, dtype=np.float64) * 10.0})
    b = add(client, "B", B_KEYS, analog={"VA": np.array([100.0, 200.0, np.nan, 400.0, 500.0, 600.0])})
    return a, b


def window(client, columns, participant_ids=("A", "B"), **extra):
    response = client.post(url(tail="/window"), json={"participant_ids": list(participant_ids), "columns": columns, "limit": 50, **extra})
    return response


def test_a_calculated_column_is_gathered_through_the_same_union_index_and_missing_is_never_zero(client, pair):
    values = np.arange(10, dtype=np.float64) * -3.0
    add_calculated(client, "calc-A", "A", values)
    b_values = np.array([1.0, 2.0, np.nan, 4.0, 5.0, 6.0])
    add_calculated(client, "calc-B", "B", b_values, inputs=[ChannelRef(kind="source", source_id="B", channel_name="VA")])
    elig = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))})
    assert elig.status_code == 200 and elig.json()["status"] == "eligible"
    response = window(client, [col("A", "calculated", "calc-A"), col("B", "calculated", "calc-B"), col("A", "analog", "VA")])
    assert response.status_code == 200, response.text
    body = response.json()
    native = body["native_indices"]
    ca, cb, va = body["columns"]
    assert ca["availability"] == "available" and cb["availability"] == "available" and ca["kind"] == "calculated"
    assert ca["calculated_channel_id"] == "calc-A" and ca["unit"] == "V" and ca["result_revision"].startswith("calc-A@")
    for union_row, native_a in enumerate(native["A"]):
        if native_a is None:
            assert ca["values"][union_row] is None and [union_row, "missing"] in ca["exceptions"]
        else:
            assert ca["values"][union_row] == values[native_a]
    for union_row, native_b in enumerate(native["B"]):
        if native_b is None:
            assert cb["values"][union_row] is None and [union_row, "missing"] in cb["exceptions"]
        elif np.isnan(b_values[native_b]):
            assert cb["values"][union_row] is None and [union_row, "nan"] in cb["exceptions"]      # the result's own unavailable sample stays a NaN
        else:
            assert cb["values"][union_row] == b_values[native_b]
    # the calculated column of A has exactly the same blank rows as A's native column: they share the row axis
    assert [v is None for v in ca["values"]] == [v is None for v in va["values"]]


def test_a_recording_declared_by_a_calculated_channel_alone_is_a_participant_and_s5_still_applies(client, pair):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64))
    only = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("calculated", "calc-A")]), ("B", [("analog", "VA")]))})
    assert only.status_code == 200 and only.json()["status"] == "eligible"
    assert only.json()["timeline"]["row_count"] == 12 and only.json()["group"]["member_ids"] == ["A", "B"]
    both_calculated = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("calculated", "calc-A")]), ("B", [("calculated", "calc-B")]))})
    assert both_calculated.status_code == 422                       # calc-B does not exist: not a declaration
    # the refusals do not depend on the kind of column: a recording of another group is refused exactly as for a native column
    add(client, "FAR", grid(10**12, MS, 5), analog={"VA": np.arange(5, dtype=np.float64)})
    add_calculated(client, "calc-FAR", "FAR", np.arange(5, dtype=np.float64))
    far = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("calculated", "calc-A")]), ("FAR", [("calculated", "calc-FAR")]))})
    assert far.status_code == 422 and far.json()["detail"]["code"] == "table_group_participant_invalid"


def test_a_calculated_channel_is_declared_only_under_the_recording_that_owns_it(client, pair):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64))
    wrong = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("analog", "VA")]), ("B", [("calculated", "calc-A")]))})
    assert wrong.status_code == 422 and wrong.json()["detail"]["code"] == "table_group_participant_invalid"
    missing = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("analog", "VA")]), ("B", [("calculated", "no-such")]))})
    assert missing.status_code == 422
    dup = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("calculated", "calc-A"), ("calculated", "calc-A")]), ("B", [("analog", "VA")]))})
    assert dup.status_code == 422 and dup.json()["detail"]["code"] == "table_group_participant_invalid"
    response = window(client, [col("B", "calculated", "calc-A")])                 # requested under the wrong recording: one unavailable column
    assert response.status_code == 200 and response.json()["columns"][0]["reason"] == "reference_recording_mismatch"
    dup_window = window(client, [col("A", "calculated", "calc-A"), col("A", "calculated", "calc-A")])
    assert dup_window.status_code == 422


def test_adding_or_removing_a_calculated_column_never_rebuilds_the_union_or_changes_the_tokens(client, pair):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64))
    first = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()
    assert first["diagnostics"]["index_cache"] == "built"
    native_only = window(client, [col("A", "analog", "VA")]).json()
    with_calculated = window(client, [col("A", "analog", "VA"), col("A", "calculated", "calc-A")]).json()
    calculated_only = window(client, [col("A", "calculated", "calc-A")]).json()
    for body in (native_only, with_calculated, calculated_only):
        assert body["diagnostics"]["index_cache"] == "hit"                    # the one index built by the eligibility call is reused every time
        assert body["tokens"] == first["tokens"]
        assert body["total_row_count"] == first["timeline"]["row_count"]
    assert native_only["elapsed_ns"] == with_calculated["elapsed_ns"] == calculated_only["elapsed_ns"]
    assert native_only["native_indices"] == with_calculated["native_indices"]


def test_the_inputs_of_a_calculated_channel_are_not_made_participants(client, pair):
    add(client, "C", grid(0, MS, 10), analog={"VA": np.arange(10, dtype=np.float64)})          # a third recording of the same group, on A's exact grid
    inputs = [ChannelRef(kind="source", source_id="A", channel_name="VA"), ChannelRef(kind="source", source_id="C", channel_name="VA")]
    add_calculated(client, "sum-AC", "A", np.arange(10, dtype=np.float64) * 2, inputs=inputs, operation="addition")
    out = client.post(url(tail="/eligibility"), json={"participants": decl(("A", [("calculated", "sum-AC")]), ("B", [("analog", "VA")]))}).json()
    assert out["status"] == "eligible"
    assert [p["source_id"] for p in out["participants"]] == ["A", "B"]          # C is an input only: it neither joins nor changes the union
    assert out["timeline"]["row_count"] == 12
    column = window(client, [col("A", "calculated", "sum-AC")]).json()["columns"][0]
    assert column["availability"] == "available"


def test_an_unusable_result_answers_per_column_and_never_fails_the_native_columns(client, pair, monkeypatch):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64))
    # the timing gate: the calculated channel's input recording disappears
    add(client, "GONE", grid(0, MS, 10), analog={"VA": np.zeros(10)})
    add_calculated(client, "needs-gone", "A", np.arange(10, dtype=np.float64), inputs=[
        ChannelRef(kind="source", source_id="A", channel_name="VA"), ChannelRef(kind="source", source_id="GONE", channel_name="VA")], operation="addition")
    assert client.app.state.workspace_registry.remove(WS, "GONE")
    stale = SimpleNamespace(stale=True)
    columns = [col("A", "analog", "VA"), col("A", "calculated", "calc-A"), col("A", "calculated", "needs-gone")]
    body = window(client, columns).json()
    native, good, gone = body["columns"]
    assert native["availability"] == "available" and len(native["values"]) == body["returned_row_count"]
    assert good["availability"] == "available"
    assert gone["availability"] == "unavailable" and gone["reason"] == "timing_incompatible" and gone["values"] == [] and gone["exceptions"] == []
    monkeypatch.setattr(table_calculated, "frequency_staleness", lambda *a, **k: stale)
    stale_body = window(client, [col("A", "analog", "VA"), col("A", "calculated", "calc-A")]).json()
    assert stale_body["columns"][0]["availability"] == "available"
    assert stale_body["columns"][1]["availability"] == "stale" and stale_body["columns"][1]["reason"] == "stale_calculation"
    assert stale_body["columns"][1]["values"] == []                                   # a stale result is never presented as current values
    monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("exploratory_unverified", "physical_calibration_unverified"))
    monkeypatch.setattr(table_calculated, "frequency_staleness", lambda *a, **k: SimpleNamespace(stale=False))
    exploratory = window(client, [col("A", "calculated", "calc-A")]).json()["columns"][0]
    assert exploratory["availability"] == "available" and exploratory["qualifier"] == "exploratory"


def test_an_expected_result_revision_is_checked_per_column(client, pair):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64))
    revision = window(client, [col("A", "calculated", "calc-A")]).json()["columns"][0]["result_revision"]
    ok = window(client, [col("A", "calculated", "calc-A", expected_result_revision=revision)]).json()["columns"][0]
    changed = window(client, [col("A", "calculated", "calc-A", expected_result_revision=revision + "!")]).json()["columns"][0]
    assert ok["availability"] == "available" and changed["availability"] == "unavailable" and changed["reason"] == "result_revision_changed"
    assert changed["values"] == []
