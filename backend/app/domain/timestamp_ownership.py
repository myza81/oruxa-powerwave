"""Ownership and write-protection of the sample-instant (timestamp) arrays that two identity caches rely on (Table S9-1, DEC-015, DEC-221 Amendment 35).

Two caches decide from the IDENTITY of a recording's (or a calculated result's) sample-instant array instead of its content: the S3 axis-profile cache
(`table_data_service`) and the S8 timing-proof cache (`calculated_timing_service`). That is only sound while the array cannot change in place. This module is
the single place that states the ownership facts and the two operations built on them.

Ownership facts (verified against pandas 3.0.2 / NumPy 2.4.6, S9-1 record):
  * `frame["time"].to_numpy()` is a fresh READ-ONLY VIEW on every call; the stable object is the OWNING ndarray at the end of the `.base` chain -- a 2-D block
    that holds every same-dtype column of the frame, so `time` and the float analog channels share one owner.
  * Freezing a view does not freeze its owner. Freezing the OWNER (`owner.flags.writeable = False`, zero copy) makes every view created afterwards read-only,
    and makes `df.loc` / `df.iloc` / `df.at` / `df.iat` writes raise `ValueError`.
  * A view created BEFORE the freeze keeps its own writable flag and still writes through to the frozen owner. Nothing here can detect or disable such an
    alias; no application code creates one (the three providers build frames with dict constructors, which copy; the static guard in
    `test_timestamp_array_immutability_s9` pins that). It is the residual limitation of the approach.
  * Several public pandas operations (`df["time"] = ...`, `sort_values(inplace=True)`, `replace(inplace=True)`, `update`) and the private
    `_consolidate_inplace` of an unconsolidated frame install a NEW, writable owner under the SAME frame object. The old owner is untouched; the frame now
    reads from an owner this module has not frozen.

What the caches may therefore trust: an array whose live owner is the very object they anchored AND is read-only. `anchor()` returns None otherwise
(writable, replaced-but-not-frozen, or no ndarray owner), and a cache that cannot anchor an array neither stores nor serves a result for it -- the
authoritative computation runs instead (fail closed for reuse, never for data).
"""

from __future__ import annotations

import numpy as np


def owning_array(array) -> np.ndarray | None:
    """The ndarray that owns the memory `array` views, or None when the `.base` chain does not end in an ndarray (such an array cannot be anchored)."""
    root = array
    while isinstance(root, np.ndarray) and root.base is not None:
        root = root.base
    return root if isinstance(root, np.ndarray) else None


def freeze_owner(array) -> bool:
    """Make the array that owns `array`'s memory read-only (idempotent, zero copy). True when the owner is read-only afterwards, False when there is no
    ndarray owner to freeze. Never touches any other array."""
    root = owning_array(array)
    if root is None:
        return False
    if root.flags.writeable:
        root.flags.writeable = False
    return not root.flags.writeable


def freeze_frame_time(frame) -> bool:
    """Freeze the owner of a recording frame's `time` column (and so, because they share the block, the float channels beside it). A frame without a
    `time` column, or anything that is not a frame (a test double), has nothing to freeze and nothing a cache could anchor: False."""
    try:
        if "time" not in frame:
            return False
        view = frame["time"].to_numpy()
    except (TypeError, KeyError, AttributeError):
        return False
    return freeze_owner(view)


def anchor(array) -> tuple[np.ndarray, tuple] | None:
    """`(owner, token)` of a one-dimensional sample-instant array that a cache may anchor on, or None.

    The token is the owner's identity plus the view's address, shape, strides and dtype. It is None -- the array is NOT cacheable -- when there is no ndarray
    owner, when the array is not one-dimensional, or when the owner is WRITABLE (a writable owner can change under an unchanged token; a read-only one cannot
    change through any view created after it was frozen)."""
    root = owning_array(array)
    if root is None or array.ndim != 1 or root.flags.writeable:
        return None
    return root, (id(root), array.__array_interface__["data"][0], array.shape, array.strides, array.dtype.str)
