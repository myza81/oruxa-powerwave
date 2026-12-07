"""S5a-1: the synchronised-table timestamp TRANSPORT contract (DEC-221 Amendment 9, U-6).

Group origin as separate integers (`origin_epoch_s` + `origin_frac_ns`, or `origin_time_of_day_ns`), every key a SIGNED integer number of nanoseconds relative
to it (`elapsed_ns`), explicit time basis. The existing frontend formatter (`wwTpFmtAbsoluteParts`: `total = origin_frac_ns + elapsedNs`, `carry =
Math.floor(total / 1e9)`) is reproduced here in exact integer arithmetic to prove that what the backend sends reconstructs the canonical key without
a single float and without loss -- the frontend itself is not touched in S5a-1.
"""

from __future__ import annotations

import ast
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.table_data_service import MAX_EXACT_NS
from app.services.table_sync_eligibility import TRANSPORT_MARGIN_NS
from table_s5_oracle import canonical
from table_s5_oracle.production_bridge import make_active

WS = "ws-transport"
BASE = 1_772_791_500 * 10**9 + 123_456_000
MS = 10**6
SAFE = MAX_EXACT_NS


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as c:
        yield c


def add(client, source_id, keys, **kw):
    client.app.state.workspace_registry.add(make_active(source_id, keys, workspace_id=WS, **kw))


def group_url(group, op):
    return f"/api/v1/workspaces/{WS}/table-groups/{group}/{op}"


def body(*ids, **extra):
    return {"participants": [{"source_id": i, "channels": [{"kind": "analog", "name": "VA"}]} for i in ids], **extra}


def formatter_parts(origin_epoch_s: int, origin_frac_ns: int, elapsed_ns: int) -> tuple[int, int]:
    """The frontend arithmetic, as exact integers: Math.floor of the quotient is floor division."""
    total = origin_frac_ns + elapsed_ns
    carry = total // 1_000_000_000
    return origin_epoch_s + carry, total - carry * 1_000_000_000


def window(client, group, ids, **kw):
    payload = {"participant_ids": list(ids), "columns": [], "limit": 2000, **kw}
    return client.post(group_url(group, "window"), json=payload).json()


class TestSignedRelativeKeys:
    def test_a_recording_whose_samples_precede_the_group_origin_has_negative_relative_keys(self, client):
        add(client, "A", [BASE + i * MS for i in range(10)])
        # B's recorded start is 3 ms after A's, but its samples begin 5 ms before its own start (pre-trigger): its keys are earlier than the origin
        add(client, "B", [BASE + 3 * MS + (i - 5) * MS for i in range(10)], origin_key=BASE + 3 * MS)
        out = window(client, "A", ["A", "B"])
        assert out["elapsed_ns"][0] == -2 * MS and out["time"]["elapsed_ns_min"] == -2 * MS and out["elapsed_ns"] == sorted(out["elapsed_ns"])
        assert all(isinstance(k, int) for k in out["elapsed_ns"]) and min(out["elapsed_ns"]) < 0 < max(out["elapsed_ns"])

    def test_every_transported_key_reconstructs_the_canonical_key_exactly_with_the_frontend_arithmetic(self, client):
        keys_a = [BASE + i * 833_333 for i in range(50)]
        keys_b = [BASE - 1_900_000 + i * 1_000_000 for i in range(30)]
        add(client, "A", keys_a)
        add(client, "B", keys_b, origin_key=BASE + 1_000_000)
        out = window(client, "A", ["A", "B"], include_row_ids=True)
        union = sorted(set(keys_a) | set(keys_b))
        time = out["time"]
        for rel, canonical_key, row_id in zip(out["elapsed_ns"], union, out["row_ids"]):
            epoch_s, ns = formatter_parts(time["origin_epoch_s"], time["origin_frac_ns"], rel)
            assert (epoch_s, ns) == canonical.split_absolute(canonical_key), rel
            assert row_id == f"a:{epoch_s}:{ns:09d}"
            assert abs(rel) <= SAFE and abs(time["origin_frac_ns"] + rel) <= SAFE                      # a JavaScript number holds each exactly

    def test_crossing_midnight_utc_carries_into_the_next_day_exactly(self, client):
        midnight = (1_772_841_600) * 10**9                                                           # 2026-03-07T00:00:00Z
        add(client, "A", [midnight - 5 * MS + i * MS for i in range(10)])
        add(client, "B", [midnight - 3 * MS + i * MS for i in range(10)])
        out = window(client, "A", ["A", "B"])
        parts = [formatter_parts(out["time"]["origin_epoch_s"], out["time"]["origin_frac_ns"], rel) for rel in out["elapsed_ns"]]
        assert parts[0] == (1_772_841_599, 995_000_000) and parts[5] == (1_772_841_600, 0) and parts[-1] == (1_772_841_600, 6_000_000)
        assert [p[0] for p in parts] == sorted(p[0] for p in parts)

    def test_changing_the_group_origin_changes_every_relative_key_by_one_constant_and_no_row_identity(self, client):
        add(client, "A", [BASE + i * MS for i in range(10)])
        add(client, "B", [BASE + 4 * MS + i * MS for i in range(10)])
        before = window(client, "A", ["A", "B"], include_row_ids=True)
        add(client, "E", [BASE - 3 * MS + i * MS for i in range(6)])                                 # earlier and overlapping: E becomes the origin
        after = window(client, "E", ["A", "B"], include_row_ids=True)
        assert {b - a for a, b in zip(before["elapsed_ns"], after["elapsed_ns"])} == {3 * MS}
        assert before["row_ids"] == after["row_ids"] and before["total_row_count"] == after["total_row_count"]
        assert (before["time"]["origin_epoch_s"], before["time"]["origin_frac_ns"]) == divmod(BASE, 10**9)
        assert (after["time"]["origin_epoch_s"], after["time"]["origin_frac_ns"]) == divmod(BASE - 3 * MS, 10**9)

    def test_a_far_off_year_bound_is_resolved_in_integers_and_not_echoed_as_a_lossy_number(self, client):
        add(client, "A", [BASE + i * MS for i in range(10)])
        add(client, "B", [BASE + 4 * MS + i * MS for i in range(10)])
        spec = {"kind": "absolute", "epoch_s": 253_402_300_799, "frac_ns": 999_999_999}
        out = client.post(group_url("A", "range"), json={"participant_ids": ["A", "B"], "start": spec, "end": spec}).json()
        assert out["row_count"] == 0 and out["from_elapsed_ns"] is None                                # beyond the exact range: resolved, not echoed
        low = {"kind": "absolute", "epoch_s": -62_135_596_800, "frac_ns": 0}
        out = client.post(group_url("A", "range"), json={"participant_ids": ["A", "B"], "start": low, "end": spec}).json()
        assert out["row_count"] == out["total_row_count"] == 14


class TestTheTransportLimitIsEnforcedWithoutShiftingAnything:
    LIMIT = SAFE - TRANSPORT_MARGIN_NS["absolute"]                  # the safe-integer bound minus the origin's sub-second part the formatter adds
    LIMIT_US = LIMIT // 1000 * 1000                                 # an origin has microsecond resolution

    def group(self, client, workspace, b_first_offset, b_rows):
        """A at the origin, B starting `b_first_offset` ns later with the given rows (offsets from B's first sample), and an inactive bridge that overlaps both
        so that they form ONE authoritative group however far apart they are."""
        registry = client.app.state.workspace_registry
        b_start = BASE + b_first_offset
        registry.add(make_active("A", [BASE, BASE + MS], workspace_id=workspace))
        registry.add(make_active("B", [b_start + o for o in b_rows], workspace_id=workspace))
        registry.add(make_active("BR", [BASE + 1000, b_start + 10_000], workspace_id=workspace))
        out = client.post(f"/api/v1/workspaces/{workspace}/table-groups/A/eligibility", json=body("A", "B"))
        assert out.status_code == 200, out.text
        return out.json()

    def refusals(self, out):
        return {(r["code"], r["source_id"]) for r in out["refusals"]}

    def test_a_group_at_the_limit_is_synchronised_and_one_nanosecond_beyond_is_refused(self, client):
        # B's LAST key sits exactly at the limit relative to the origin (accepted), then one nanosecond further (refused)
        accepted = self.group(client, "at-limit", self.LIMIT_US, [0, self.LIMIT - self.LIMIT_US])
        assert accepted["status"] == "eligible" and accepted["timeline"]["key_max_ns"] == self.LIMIT
        refused = self.group(client, "past-limit", self.LIMIT_US, [0, self.LIMIT - self.LIMIT_US + 1])
        assert refused["status"] == "refused" and ("group_span_exceeds_transport", "B") in self.refusals(refused)

    def test_the_bound_is_symmetric_a_negative_relative_key_beyond_it_is_refused_too(self, client):
        """Keys BEFORE the group origin (a recording whose samples precede its own start) are bounded by the same absolute value. A millisecond margin is used on
        either side because a float64 time axis cannot carry a single nanosecond at about 9e15 ns."""
        def negative_group(workspace, depth_ns):
            registry = client.app.state.workspace_registry
            registry.add(make_active("A", [BASE, BASE + MS], workspace_id=workspace))
            registry.add(make_active("B", [BASE - depth_ns, BASE + MS], workspace_id=workspace, origin_key=BASE + 1000))
            out = client.post(f"/api/v1/workspaces/{workspace}/table-groups/A/eligibility", json=body("A", "B"))
            assert out.status_code == 200, out.text
            return out.json()
        inside = negative_group("neg-in", self.LIMIT - MS)
        assert inside["status"] == "eligible" and inside["timeline"]["key_min_ns"] < 0 and abs(inside["timeline"]["key_min_ns"]) <= self.LIMIT
        outside = negative_group("neg-out", self.LIMIT + MS)
        assert outside["status"] == "refused" and ("group_span_exceeds_transport", "B") in self.refusals(outside)

    def test_the_limit_leaves_room_for_the_origin_part_the_frontend_formatter_adds(self, client):
        accepted = self.group(client, "exact", self.LIMIT_US, [0])
        key = accepted["timeline"]["key_max_ns"]
        assert abs(accepted["time"]["origin_frac_ns"] + key) <= SAFE                       # the formatter's own sum stays a safe integer
        assert SAFE + accepted["time"]["origin_frac_ns"] > SAFE                            # ...which the bare safe-integer bound would not guarantee

    def test_an_offset_beyond_the_limit_is_refused_even_when_the_recording_itself_is_short(self, client):
        out = self.group(client, "far", 120 * 86_400 * 10**9, [0, 1])
        assert out["status"] == "refused" and ("group_span_exceeds_transport", "B") in self.refusals(out)

    def test_no_timestamp_is_truncated_or_shifted_when_a_group_is_refused(self, client):
        refused = self.group(client, WS, 120 * 86_400 * 10**9, [0, 1])
        assert refused["status"] == "refused"
        independent = client.post(f"/api/v1/workspaces/{WS}/sources/B/table-window", json={"channels": [], "limit": 5}).json()
        assert independent["time"]["origin_frac_ns"] == (BASE + 120 * 86_400 * 10**9) // 1000 * 1000 % 10**9 and independent["elapsed_ns"] == [0, 1]
        assert independent["total_row_count"] == 2                                          # every native sample, at its own native timestamp

    def test_a_time_of_day_group_keeps_a_larger_margin_for_the_clock_part(self):
        assert TRANSPORT_MARGIN_NS["time_of_day"] == 86_400 * 10**9 - 1 and TRANSPORT_MARGIN_NS["absolute"] == 10**9 - 1


class TestTimeOfDayMetadata:
    def test_a_time_of_day_group_declares_a_date_neutral_basis_for_the_frontend(self, client):
        add(client, "A", [3600 * 10**9 + i * MS for i in range(10)], kind="time_of_day")
        add(client, "B", [3600 * 10**9 + 4 * MS + i * MS for i in range(10)], kind="time_of_day")
        out = client.post(group_url("A", "eligibility"), json=body("A", "B")).json()
        assert out["status"] == "eligible" and out["group"]["kind"] == "time_of_day" and out["group"]["calendar_dates_verified"] is False
        assert out["time"]["kind"] == "time_of_day" and out["time"]["origin_time_of_day_ns"] == 3600 * 10**9
        assert out["time"]["origin_epoch_s"] is None and out["time"]["origin_frac_ns"] is None
        rows = window(client, "A", ["A", "B"], include_row_ids=True)
        assert rows["row_ids"][0] == f"t:{3600 * 10**9}" and all(k >= 0 for k in rows["elapsed_ns"])


def test_the_key_arithmetic_modules_contain_no_floating_point_conversion_of_a_key():
    """Static guard: the union engine and the eligibility logic never call float() or use a float literal on a key -- keys are Python / int64 integers only."""
    root = Path(__file__).resolve().parents[1] / "app" / "services"
    for name in ("table_sync_union.py", "table_sync_eligibility.py"):
        tree = ast.parse((root / name).read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            assert not (isinstance(node, ast.Call) and getattr(node.func, "id", "") == "float"), f"{name}:{node.lineno} float() call"
            assert not (isinstance(node, ast.Constant) and isinstance(node.value, float)), f"{name}:{node.lineno} float literal"
            assert not (isinstance(node, ast.Attribute) and node.attr in ("float64", "float32")), f"{name}:{node.lineno} float dtype"
