"""Brute-force reference and property checkers used to test the oracle ITSELF (no `app` import).

`brute_force_union` deliberately shares no technique with `oracle_b.synchronise` (no dictionaries, no sets, no sorting of a set): distinct keys
are found by insertion into a list and each member is scanned linearly. It is for small scenarios only. The checkers state the ten approved
properties (S5a-0 section 16) as functions that raise `AssertionError` naming the property and the scenario.
"""

from __future__ import annotations

import random
from typing import Sequence

from . import oracle_b
from .oracle_b import Member, SyncResult


def brute_force_union(members: Sequence[Member]) -> list[tuple[int, tuple[int | None, ...]]]:
    participants = [m for m in members if m.active]
    distinct: list[int] = []
    for member in participants:
        for key in member.keys:
            lo = 0
            while lo < len(distinct) and distinct[lo] < key:
                lo += 1
            if lo == len(distinct) or distinct[lo] != key:
                distinct.insert(lo, key)
    rows = []
    for key in distinct:
        cells = []
        for member in participants:
            found = None
            for native, candidate in enumerate(member.keys):
                if candidate == key:
                    found = native
                    break
            cells.append(found)
        rows.append((key, tuple(cells)))
    return rows


def _fail(prop: str, scenario: str, detail: str) -> None:
    raise AssertionError(f"[{prop}] {scenario}: {detail}")


def check_all_properties(members: Sequence[Member], result: SyncResult, *, scenario: str, rng: random.Random,
                         values: dict[str, Sequence[float]] | None = None) -> None:
    """Properties 1-9 for a synchronised result (property 10, rejection, is `check_refusal`)."""
    participants = [m for m in members if m.active]
    if result.status != oracle_b.STATUS_SYNCHRONISED:
        _fail("precondition", scenario, f"expected a synchronised result, got {result.status}")
    columns = {m.member_id: i for i, m in enumerate(participants)}

    # 1. sample conservation: every native sample of every participant appears in exactly one row, exactly once
    for member in participants:
        seen = [row.cells[columns[member.member_id]] for row in result.rows if row.cells[columns[member.member_id]] is not None]
        if sorted(seen) != list(range(len(member.keys))):
            _fail("1 sample conservation", scenario, f"{member.member_id}: {len(seen)} cells for {len(member.keys)} native samples")

    # 2. chronological union ordering
    for a, b in zip(result.rows, result.rows[1:]):
        if not a.key < b.key:
            _fail("2 chronological order", scenario, f"{a.key} !< {b.key}")

    # 3. exact canonical key agreement, 4. correct source sample-index correspondence
    for row in result.rows:
        for member in participants:
            native = row.cells[columns[member.member_id]]
            if native is not None and member.keys[native] != row.key:
                _fail("3/4 key agreement", scenario, f"{member.member_id}[{native}] key {member.keys[native]} != row {row.key}")

    # 5. missing only where no native sample exists
    for row in result.rows:
        for member in participants:
            if row.cells[columns[member.member_id]] is None and row.key in set(member.keys):
                _fail("5 missing only where absent", scenario, f"{member.member_id} has key {row.key} but the cell is missing")

    # 6. deterministic, window-independent row identity
    ids = [oracle_b.SyncResult.row_id(row.key) for row in result.rows]
    if len(set(ids)) != len(ids):
        _fail("6 row identity", scenario, "row ids are not unique")
    offset = rng.randrange(0, max(1, len(result.rows)))
    limit = rng.randrange(1, 40)
    windowed = [oracle_b.SyncResult.row_id(row.key) for row in result.window(offset, limit)]
    if windowed != ids[offset: offset + limit]:
        _fail("6 row identity", scenario, "an id depends on the window it was read through")

    # 7. deterministic window retrieval
    for _ in range(5):
        offset = rng.randrange(0, len(result.rows) + 3)
        limit = rng.randrange(0, 60)
        first, second = result.window(offset, limit), result.window(offset, limit)
        if first != second or first != result.rows[offset: offset + limit]:
            _fail("7 window determinism", scenario, f"window({offset},{limit})")

    # 8. input ordering of the members changes only the column order, never the rows or their correspondence
    shuffled = list(members)
    rng.shuffle(shuffled)
    other = oracle_b.synchronise(shuffled)
    if other.status != result.status or sorted(other.by_key().items()) != sorted(result.by_key().items()):
        _fail("8 input-order independence", scenario, "the union depends on the order of the members")

    # 9. no sample value is modified, invented or moved: resolving every cell reproduces the original arrays
    if values is not None:
        for member in participants:
            col = columns[member.member_id]
            resolved = [values[member.member_id][row.cells[col]] for row in result.rows if row.cells[col] is not None]
            if sorted(resolved) != sorted(values[member.member_id]):
                _fail("9 values untouched", scenario, f"{member.member_id}")

    # reference agreement: the independent brute-force union equals the oracle
    brute = brute_force_union(members)
    if [(row.key, row.cells) for row in result.rows] != brute:
        _fail("reference agreement", scenario, "oracle B and the brute-force union differ")


def check_refusal(members: Sequence[Member], result: SyncResult, *, expected_codes: set[str], scenario: str) -> None:
    """Property 10: ineligible axes are refused, with the right reasons, no rows, and every native sample is still preserved."""
    if result.status != oracle_b.STATUS_REFUSED:
        _fail("10 rejection", scenario, f"expected a refusal, got {result.status}")
    codes = {r.code for r in result.refusals}
    if codes != expected_codes:
        _fail("10 rejection", scenario, f"refusal codes {sorted(codes)} != expected {sorted(expected_codes)}")
    if result.rows:
        _fail("10 rejection", scenario, "a refused group produced rows")
    for member in members:
        if result.native_rows[member.member_id] != len(member.keys):
            _fail("10 rejection", scenario, f"{member.member_id}: native samples not preserved")
