"""Oracle B -- canonical synchronisation truth (no `app` import).

Input: for each AUTHORITATIVE member of a Time Group, its canonical integer-nanosecond keys in native row order (`canonical.py`), whether
it is active (has at least one active column) and whether its timestamp anchor is authoritative (`eligibility.py`). Output: the expected
synchronised union, or a refusal -- written for CLARITY, not speed (dictionaries and sorting; no cleverness shared with any future engine).

Approved policies it encodes (owner, S5a-0):
* exact equality of canonical keys, no tolerance, no interpolation / substitution / snapping (P-1B);
* duplicate keys inside a participating recording, or a non-monotonic participating axis, REFUSE the group's synchronisation; every native
  sample stays available in the independent tables (P-1A, Policy C); other groups are unaffected;
* group membership is the authoritative Time Group's; an INACTIVE member keeps its place in the group (it may be the bridge) but
  contributes no rows and no values (section 3);
* a member whose timestamp ANCHOR is not authoritative (importer fallback, unsupported reconstruction) does not qualify (P-1C / P-1D).

`anchor_policy` is the one point still awaiting an owner decision (unresolved decision U-1): `"all_members"` (recommended: an anchor that
establishes a group relationship must be authoritative whether or not its recording shows a channel) or `"participants_only"`.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from . import canonical

REFUSAL_DUPLICATE_KEYS = "duplicate_timestamp_keys"
REFUSAL_NON_MONOTONIC = "non_monotonic_timestamp_axis"
REFUSAL_ANCHOR = "timestamp_anchor_not_authoritative"
REFUSAL_MIXED_BASES = "mixed_time_bases"
REFUSAL_UNSUPPORTED_AXIS = "unsupported_time_axis"

STATUS_SYNCHRONISED = "synchronised"
STATUS_REFUSED = "refused"
STATUS_SINGLE_PARTICIPANT = "single_participant"      # fewer than two members with an active column: an ordinary table, nothing to merge

ANCHOR_ALL_MEMBERS = "all_members"
ANCHOR_PARTICIPANTS_ONLY = "participants_only"


@dataclass(frozen=True)
class Member:
    member_id: str
    keys: tuple[int, ...]                  # canonical key per native row, in native order
    active: bool = True                    # at least one active column
    columns: tuple[str, ...] = ("c",)      # active columns, activation order (column order only; never affects rows)
    kind: str = "absolute"                 # "absolute" | "time_of_day"
    anchor_ok: bool = True
    anchor_reason: str | None = None
    axis_supported: bool = True            # finite and inside the exactly representable range (|elapsed| <= 2**53 - 1 ns)


@dataclass(frozen=True)
class Refusal:
    code: str
    member_id: str | None
    detail: str = ""


@dataclass(frozen=True)
class UnionRow:
    key: int
    cells: tuple[int | None, ...]          # per participant (column order): the NATIVE row index, or None where it has no sample (missing)


@dataclass(frozen=True)
class SyncResult:
    status: str
    refusals: tuple[Refusal, ...]
    participants: tuple[str, ...]          # member ids with rows in the union, in column order
    rows: tuple[UnionRow, ...]
    native_rows: dict[str, int]            # every member's native row count -- preserved whatever the status

    @property
    def eligible(self) -> bool:
        return self.status == STATUS_SYNCHRONISED

    # ---- identity -------------------------------------------------------------------------------------------------------------------
    @staticmethod
    def row_id(key: int, kind: str = "absolute") -> str:
        """Deterministic, window-independent identity of a union row: the canonical key, split the way it travels."""
        if kind == "absolute":
            epoch_s, ns = canonical.split_absolute(key)
            return f"a:{epoch_s}:{ns:09d}"
        return f"t:{key}"

    # ---- windows --------------------------------------------------------------------------------------------------------------------
    def window(self, offset: int, limit: int) -> tuple[UnionRow, ...]:
        if offset < 0 or limit < 0:
            raise ValueError("offset and limit must be non-negative")
        return self.rows[offset: offset + limit]

    def by_key(self) -> dict[int, dict[str, int | None]]:
        """Order-free view: key -> {member_id: native index or None}. Equal for any input ordering of the same members."""
        return {row.key: dict(zip(self.participants, row.cells)) for row in self.rows}

    # ---- inclusive range (S4 semantics on the union axis) ----------------------------------------------------------------------------
    def range_rows(self, lower: int, upper: int) -> tuple[int, int]:
        """Half-open union-row interval [start, end) of the rows with lower <= key <= upper. Linear scan on purpose."""
        if lower > upper:
            raise ValueError("From is later than To")
        hits = [i for i, row in enumerate(self.rows) if lower <= row.key <= upper]
        if not hits:
            insertion = sum(1 for row in self.rows if row.key < lower)
            return insertion, insertion
        return hits[0], hits[-1] + 1

    # ---- nearest-row navigation (S4 semantics on the union axis) ---------------------------------------------------------------------
    def nearest(self, target: int, row_start: int = 0, row_end: int | None = None) -> dict:
        end = len(self.rows) if row_end is None else row_end
        rows = self.rows[row_start:end]
        if not rows:
            return {"status": "no_rows", "row": None}
        if target < rows[0].key or target > rows[-1].key:
            return {"status": "outside_range", "row": None}
        best = min(range(len(rows)), key=lambda i: (abs(rows[i].key - target), rows[i].key))      # equally near: the EARLIER sample
        return {"status": "found", "row": row_start + best, "key": rows[best].key}


def _eligibility_refusals(members: list[Member], anchor_policy: str) -> list[Refusal]:
    refusals: list[Refusal] = []
    for member in members:
        if anchor_policy == ANCHOR_PARTICIPANTS_ONLY and not member.active:
            continue
        if not member.anchor_ok:
            where = "participating" if member.active else "inactive (it still establishes the group's relationships)"
            refusals.append(Refusal(REFUSAL_ANCHOR, member.member_id, f"{where}: {member.anchor_reason or 'anchor not authoritative'}"))
    return refusals


def _integrity_refusals(participants: list[Member]) -> list[Refusal]:
    refusals: list[Refusal] = []
    for member in participants:
        if not member.axis_supported:
            refusals.append(Refusal(REFUSAL_UNSUPPORTED_AXIS, member.member_id))
            continue
        seen: set[int] = set()
        duplicated = False
        for key in member.keys:
            if key in seen:
                duplicated = True
                break
            seen.add(key)
        if duplicated:
            refusals.append(Refusal(REFUSAL_DUPLICATE_KEYS, member.member_id))
        if any(later < earlier for earlier, later in zip(member.keys, member.keys[1:])):
            refusals.append(Refusal(REFUSAL_NON_MONOTONIC, member.member_id))
    return refusals


def synchronise(members: list[Member], *, anchor_policy: str = ANCHOR_ALL_MEMBERS) -> SyncResult:
    """The expected synchronised union of one authoritative Time Group's members (in the given column order)."""
    native_rows = {m.member_id: len(m.keys) for m in members}
    participants = [m for m in members if m.active]
    if len(participants) < 2:      # an ordinary single table: there is nothing to merge, so nothing to refuse
        return SyncResult(STATUS_SINGLE_PARTICIPANT, (), tuple(m.member_id for m in participants), (), native_rows)
    refusals = _eligibility_refusals(members, anchor_policy)
    if len({m.kind for m in members}) > 1:
        refusals.append(Refusal(REFUSAL_MIXED_BASES, None, "absolute and time-of-day members never share a group"))
    refusals.extend(_integrity_refusals(participants))
    if refusals:
        return SyncResult(STATUS_REFUSED, tuple(refusals), (), (), native_rows)
    index_of = [{key: native for native, key in enumerate(m.keys)} for m in participants]
    all_keys = sorted(set().union(*(set(index) for index in index_of)))
    rows = tuple(UnionRow(key, tuple(index.get(key) for index in index_of)) for key in all_keys)
    return SyncResult(STATUS_SYNCHRONISED, (), tuple(m.member_id for m in participants), rows, native_rows)
