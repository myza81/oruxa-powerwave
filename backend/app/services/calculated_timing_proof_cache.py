"""A bounded, in-memory cache of the PROOF that a calculated channel's input recordings are timing-compatible (Table Page Redesign S8, DEC-221 Amendment 32).

What is cached, and nothing else: the OUTCOME of `calculated_timing_service`'s existing `_inspect` -- "compatible", or the refusal message. The expensive part of
that check is the element-by-element comparison of two recordings' sample instants (O(N), every request, every export chunk). The proof is a pure function of
  * the structure of the channel's transitive dependency graph (node ids, creation instants, reference recordings, inputs),
  * the effective start instant (epoch) of every recording in it -- READ LIVE on every request, so a changed time interpretation of any session, a
    different page session or a different clock is a different key,
  * the sample-instant arrays involved, identified by the identity of the LIVE array that owns the memory (a weak reference: never a copy, never a hold on a
    removed recording's memory), its address, shape, strides and dtype, and the first / middle / last instants (a tripwire, not a proof),
  * the tolerance the comparison applies.
The key is built from those facts on every request (O(sources + calculated nodes), no array element is compared), so ANY change to one of them is a miss and
the full existing validation runs again. A hit therefore skips only the element comparison.

What a hit never bypasses (they are separate steps of the Table resolver, run on every request): the existence and ownership of the calculated channel, the
result revision, the axis identity of the result, the calibration provenance, the NF-3E staleness, and the synchronised-table eligibility.

Precondition (DEC-015, enforced since S9-1, DEC-221 Amendment 35): the sample-instant arrays of a recording are never mutated in place. The registries freeze the
array that OWNS each recording's (and each calculated result's) `time` column when it is registered, and this cache anchors ONLY on a read-only owning array
(`app.domain.timestamp_ownership.anchor`): a writable owner, a replaced owner or an array without an ndarray owner is not cacheable -- no proof is stored or
served for it and the full comparison answers. A replaced array is a different owning array and so a different key. The first / middle / last instants in the key
remain a diagnostic tripwire, not a proof. The proof is computed on the exact state its key describes (`_CapturedState`), so a state that flips and flips back
during the check cannot store another state's outcome. Residual: a writable view created BEFORE registration, or a deliberate re-enabling of writes, is not
detectable (see the S9-1 record).

Bounds: `capacity` entries in all, `per_workspace` per workspace (least recently used first out). An entry is a few hundred bytes (a tuple key, a handful of
weak references and one string): the cache never holds an array. Dead entries (an anchor array that was garbage collected -- a removed recording, a workspace
reset) are dropped whenever the cache is written and on any lookup that meets one. Workspace reset also evicts explicitly (`evict_workspace`). No persistence,
no external service, no API.
"""

from __future__ import annotations

import threading
import weakref
from collections import OrderedDict
from dataclasses import dataclass

DEFAULT_CAPACITY = 128
DEFAULT_PER_WORKSPACE = 32


@dataclass(frozen=True, slots=True)
class TimingProof:
    """The cached outcome: None = compatible, else the refusal message the existing check produced."""

    error: str | None


class TimingProofCache:
    def __init__(self, capacity: int = DEFAULT_CAPACITY, per_workspace: int = DEFAULT_PER_WORKSPACE) -> None:
        if capacity < 1 or per_workspace < 1:
            raise ValueError("a cache needs at least one entry")
        self.capacity = capacity
        self.per_workspace = per_workspace
        self._lock = threading.Lock()
        # key -> (weak references to the owning arrays, proof); the OrderedDict order is the recency order (last = most recent)
        self._entries: OrderedDict[tuple, tuple[tuple[weakref.ReferenceType, ...], TimingProof]] = OrderedDict()
        self.hits = 0
        self.misses = 0
        self.stores = 0
        self.evictions = 0

    def lookup(self, key: tuple, anchors: tuple) -> TimingProof | None:
        """The proof for `key` iff every anchor is still the SAME live array that was proved (identity, not equality); anything else is a miss."""
        with self._lock:
            entry = self._entries.get(key)
            if entry is not None:
                refs, proof = entry
                if len(refs) == len(anchors) and all(ref() is anchor for ref, anchor in zip(refs, anchors)):
                    self._entries.move_to_end(key)
                    self.hits += 1
                    return proof
                del self._entries[key]
            self.misses += 1
            return None

    def store(self, key: tuple, anchors: tuple, proof: TimingProof) -> None:
        refs = tuple(weakref.ref(anchor) for anchor in anchors)
        workspace_id = key[0]
        with self._lock:
            self._sweep_dead()
            self._entries[key] = (refs, proof)
            self._entries.move_to_end(key)
            self.stores += 1
            same = [k for k in self._entries if k[0] == workspace_id]
            while len(same) > self.per_workspace:
                del self._entries[same.pop(0)]
                self.evictions += 1
            while len(self._entries) > self.capacity:
                self._entries.popitem(last=False)
                self.evictions += 1

    def evict_workspace(self, workspace_id: str) -> int:
        with self._lock:
            keys = [k for k in self._entries if k[0] == workspace_id]
            for k in keys:
                del self._entries[k]
            return len(keys)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {"entries": len(self._entries), "hits": self.hits, "misses": self.misses, "stores": self.stores, "evictions": self.evictions}

    def _sweep_dead(self) -> None:
        dead = [k for k, (refs, _) in self._entries.items() if any(ref() is None for ref in refs)]
        for k in dead:
            del self._entries[k]
            self.evictions += 1


#: The application's cache (one process, one cache): keys carry the workspace id, and a hit is verified against the live arrays, so sharing it across
#: registries (tests build many) can never serve a proof to the wrong data.
DEFAULT_TIMING_PROOF_CACHE = TimingProofCache()


def evict_workspace(workspace_id: str) -> int:
    """Workspace reset ("Start new workspace"): drop every proof of this workspace (the arrays go with the registries anyway)."""
    return DEFAULT_TIMING_PROOF_CACHE.evict_workspace(workspace_id)
