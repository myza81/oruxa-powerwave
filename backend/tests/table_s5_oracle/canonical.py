"""The canonical integer-nanosecond key, re-stated independently of the application (no `app` import).

This is the owner-approved canonical timestamp model for S5 (P-1B Option A): the existing S3 / S4 composition. The statement here is made in
Python integers and Python's own `round` (round-half-to-even on the exact binary float), so that a test can compare it with the production
composition (`numpy.rint` on the stored float64, plus the origin pair) and prove they are the same.

    absolute     key = epoch_s * 10**9 + origin_frac_ns + round(elapsed_s * 1e9)
    time_of_day  key = round(anchor_seconds * 1e9) + round(elapsed_s * 1e9)          (not reduced modulo a day: the group frame is unwrapped)

The key is an exact INTEGER. It must never travel to a browser as one JavaScript Number (see `transport`).
"""

from __future__ import annotations

NS_PER_SECOND = 10**9
SAFE_INTEGER = 2**53 - 1


def elapsed_ns(elapsed_seconds: float) -> int:
    """round-half-to-even of the float product, exactly as `numpy.rint(t * 1e9)` does for one element."""
    return round(float(elapsed_seconds) * 1e9)


def absolute_key(origin_epoch_s: int, origin_frac_ns: int, elapsed_seconds: float) -> int:
    return origin_epoch_s * NS_PER_SECOND + origin_frac_ns + elapsed_ns(elapsed_seconds)


def time_of_day_origin_ns(anchor_seconds: float) -> int:
    return round(float(anchor_seconds) * 1e9)


def time_of_day_key(anchor_seconds: float, elapsed_seconds: float) -> int:
    return time_of_day_origin_ns(anchor_seconds) + elapsed_ns(elapsed_seconds)


def split_absolute(key: int) -> tuple[int, int]:
    """(whole epoch seconds, nanoseconds inside the second 0..999_999_999) -- the existing split transport; floor semantics for negatives."""
    return divmod(key, NS_PER_SECOND)


def join_absolute(epoch_s: int, ns_in_second: int) -> int:
    return epoch_s * NS_PER_SECOND + ns_in_second
