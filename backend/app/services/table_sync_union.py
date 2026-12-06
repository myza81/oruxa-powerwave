"""Synchronised tables (Table Page Redesign S5a-1): the O3 union index -- an IMPLICIT union of the participating recordings' timestamps with a
coincidence index (owner decision U-4; evaluated against a dense and a sparse alternative in S5a-0).

The question it answers: given the canonical integer-nanosecond keys of M participating recordings, each strictly increasing, what is the
sorted union of the DISTINCT keys, and which native row of each recording sits at a given union row? The union is never materialised:

* every recording's own sorted key array is the only large structure (8 bytes per native row, retained);
* the COINCIDENCE index is the sorted array of keys that two or more recordings share, with their multiplicity and a running total of the
  surplus. That is 18 bytes per SHARED key and nothing for a key one recording owns alone.

The rank of a key k -- how many distinct union keys are smaller than k -- is then `sum_m count_m(< k) - surplus(k)`, where `surplus(k)` is
the number of surplus occurrences of shared keys below k. A union row's key is found by binary search over the key space on that rank, and a
window of union rows by merging the next `n` keys of every recording (the first `n` distinct union keys from a start key lie within every
recording's next `n` keys, so nothing longer is ever read). No interpolation, no tolerance, no nearest-sample substitution: two rows share a
union row exactly when their canonical keys are equal integers.

The module knows nothing about recordings, Time Groups or the HTTP layer: it works on int64 arrays. Preconditions (guaranteed by the
eligibility service's Gate 2, and asserted here): every array is one-dimensional int64 and strictly increasing, and every key lies within
+-(2**53 - 1) so that no sum, difference or `+ 1` below can overflow int64.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

#: Every key must be exactly representable as a JavaScript number (the group-relative transport contract) -- which also keeps every int64
#: operation in this module far from overflow.
KEY_LIMIT = 2**53 - 1


@dataclass(frozen=True, slots=True)
class WindowRows:
    """`keys[i]` is the key of union row `start + i`; `native[m][i]` is the native row of recording `m` there, or -1 when recording `m` has
    no sample at that key (a missing cell)."""

    keys: np.ndarray
    native: list[np.ndarray]


class UnionIndex:
    """The O3 index of one set of participating recordings (in participant order)."""

    __slots__ = ("keys", "shared", "multiplicity", "surplus", "rows", "key_min", "key_max", "native_rows", "coincident_keys", "nbytes")

    def __init__(self, keys: list[np.ndarray]) -> None:
        if not keys:
            raise ValueError("A union index needs at least one recording.")
        for array in keys:
            if array.ndim != 1 or array.dtype != np.int64 or array.size == 0:
                raise ValueError("Every recording's key array must be a non-empty one-dimensional int64 array.")
        self.keys = keys
        self.native_rows = tuple(int(k.shape[0]) for k in keys)
        self.key_min = min(int(k[0]) for k in keys)
        self.key_max = max(int(k[-1]) for k in keys)
        if self.key_min < -KEY_LIMIT or self.key_max > KEY_LIMIT:
            raise ValueError("A key lies outside the exactly transportable range.")
        self._build_coincidence()

    # ---- construction -------------------------------------------------------------------------------------------------------------------

    def _build_coincidence(self) -> None:
        """Sort every key once, find the runs of equal keys (a key shared by m recordings is a run of length m: the arrays are strictly
        increasing, so one recording contributes at most once) and keep only those."""
        for array in self.keys:
            if array.shape[0] > 1 and not bool((array[1:] > array[:-1]).all()):
                raise ValueError("Every recording's key array must be strictly increasing.")
        total = sum(self.native_rows)
        if len(self.keys) == 1:
            shared = np.empty(0, dtype=np.int64)
            surplus_counts = np.empty(0, dtype=np.int64)
        else:
            merged = np.concatenate(self.keys)
            merged.sort()
            equal = merged[1:] == merged[:-1]
            positions = np.flatnonzero(equal)
            if positions.size:
                repeated = merged[positions]                   # a key shared by m recordings appears m - 1 times here
                shared, surplus_counts = np.unique(repeated, return_counts=True)
                surplus_counts = surplus_counts.astype(np.int64)
            else:
                shared = np.empty(0, dtype=np.int64)
                surplus_counts = np.empty(0, dtype=np.int64)
            del merged, equal, positions
        self.shared = shared
        self.multiplicity = (surplus_counts + 1).astype(np.int32)
        self.surplus = np.concatenate([[0], np.cumsum(surplus_counts, dtype=np.int64)]).astype(np.int64)
        self.coincident_keys = int(shared.shape[0])
        self.rows = int(total - int(self.surplus[-1]))
        self.nbytes = int(sum(k.nbytes for k in self.keys) + self.shared.nbytes + self.multiplicity.nbytes + self.surplus.nbytes)

    # ---- rank and selection -----------------------------------------------------------------------------------------------------------

    def rank(self, key: int) -> int:
        """The number of distinct union keys that are smaller than `key` (any Python integer: a key outside the union's extent is clamped)."""
        if key <= self.key_min:
            return 0
        if key > self.key_max:
            return self.rows
        below = 0
        for array in self.keys:
            below += int(np.searchsorted(array, key, side="left"))
        return below - int(self.surplus[int(np.searchsorted(self.shared, key, side="left"))])

    def key_at(self, row: int) -> int:
        """The key of union row `row` (0 <= row < rows): the smallest key whose successor has a rank above `row`."""
        if row < 0 or row >= self.rows:
            raise IndexError(row)
        low, high = self.key_min, self.key_max
        while low < high:
            middle = (low + high) // 2
            if self.rank(middle + 1) > row:
                high = middle
            else:
                low = middle + 1
        return low

    # ---- windows ----------------------------------------------------------------------------------------------------------------------

    def window(self, start: int, count: int) -> WindowRows:
        """Union rows [start, start + count), clipped to the union's end. Vectorised: O(M * count) work whatever `start` is."""
        if start < 0 or count < 0:
            raise ValueError("start and count must not be negative.")
        count = min(count, max(0, self.rows - start))
        members = len(self.keys)
        if count == 0:
            return WindowRows(np.empty(0, dtype=np.int64), [np.empty(0, dtype=np.int64) for _ in range(members)])
        first = self.key_at(start)
        firsts = [int(np.searchsorted(array, first, side="left")) for array in self.keys]
        slices = [array[p:p + count] for array, p in zip(self.keys, firsts)]
        merged = np.concatenate(slices)
        merged.sort()
        window_keys = np.unique(merged)[:count]
        native: list[np.ndarray] = []
        for piece, base in zip(slices, firsts):
            if piece.shape[0] == 0:
                native.append(np.full(window_keys.shape[0], -1, dtype=np.int64))
                continue
            position = np.searchsorted(piece, window_keys, side="left")
            clipped = np.minimum(position, piece.shape[0] - 1)
            present = (position < piece.shape[0]) & (piece[clipped] == window_keys)
            native.append(np.where(present, base + position, -1).astype(np.int64))
        return WindowRows(window_keys, native)

    # ---- inclusive ranges and nearest rows --------------------------------------------------------------------------------------------

    def range_rows(self, lower: int, upper: int) -> tuple[int, int]:
        """The half-open union-row interval [start, end) of the rows with lower <= key <= upper (empty when no union key lies inside)."""
        if lower > upper:
            raise ValueError("lower must not exceed upper.")
        start = self.rank(lower)
        return start, max(start, self.rank(upper + 1))

    def nearest_row(self, target: int, row_start: int, row_end: int) -> tuple[str, int | None, int | None]:
        """-> (status, row, key) within the union rows [row_start, row_end): `found`, `outside_range` (the target lies before the first or after
        the last row's key) or `no_rows`. An equally near pair resolves to the EARLIER row; exact keys are unique, so there is no tie among
        equal keys."""
        if row_end <= row_start:
            return "no_rows", None, None
        first_key = self.key_at(row_start)
        last_key = self.key_at(row_end - 1)
        if target < first_key or target > last_key:
            return "outside_range", None, None
        after = max(row_start, min(self.rank(target), row_end - 1))      # the first row at or after the target (it exists: target <= last_key)
        after_key = self.key_at(after)
        if after_key == target or after == row_start:
            return "found", after, after_key
        before = after - 1
        before_key = self.key_at(before)
        if target - before_key <= after_key - target:
            return "found", before, before_key
        return "found", after, after_key
