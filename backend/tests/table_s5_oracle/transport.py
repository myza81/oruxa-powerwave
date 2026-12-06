"""Reference model of the RECOMMENDED synchronised-axis wire contract (test support; no `app` import).

Three representations, kept apart (S5a-0 section 17):

* `split`     (epoch_s, ns_in_second) -- the existing S3 / S4 origin transport; both parts are safe JavaScript integers for any epoch that fits a
              `datetime`; exact for every key; a key is never one Number.
* `relative`  integer nanoseconds from the GROUP ORIGIN KEY (signed). Exact in a JavaScript Number only while |offset| <= 2**53 - 1 ns
              (about 104.25 days); `to_relative` REFUSES a value outside that range instead of rounding it.
* `key`       the full absolute nanosecond key as a Python `int` (backend-internal only; > 2**53 for any realistic date, and > 2**63 - 1 beyond
              the year 2262, so even a numpy int64 cannot hold it for every `datetime`).

JavaScript safety is checked with the only property that matters: the integer survives `float(x) == x` (IEEE double round trip).
"""

from __future__ import annotations

from . import canonical

SAFE_INTEGER = 2**53 - 1
INT64_MAX = 2**63 - 1


class NotTransportable(ValueError):
    pass


def js_safe(value: int) -> bool:
    return abs(value) <= SAFE_INTEGER and float(value) == value


def to_split(key: int) -> tuple[int, int]:
    epoch_s, ns = canonical.split_absolute(key)
    if not (js_safe(epoch_s) and 0 <= ns < canonical.NS_PER_SECOND):
        raise NotTransportable(key)
    return epoch_s, ns


def from_split(epoch_s: int, ns: int) -> int:
    return canonical.join_absolute(epoch_s, ns)


def to_relative(key: int, origin_key: int) -> int:
    offset = key - origin_key
    if not js_safe(offset):
        raise NotTransportable(f"offset {offset} ns exceeds the exactly representable range")
    return offset


def from_relative(offset: int, origin_key: int) -> int:
    return origin_key + offset


def fits_int64(key: int) -> bool:
    return -INT64_MAX - 1 <= key <= INT64_MAX
