"""Validate retained results against the requesting session's shared source timebase.

Definitions and eager arrays stay immutable. No result/authorization cache is shared
between requests: all original inputs, including calculated parents, are checked
before returning arrays. Compatible timing can restore the same retained result.

The one exception is opt-in and narrow (Table S8, DEC-221 Amendment 32): `calculated_timing_metadata(..., proof_cache=...)` may reuse the OUTCOME of the
element-by-element comparison for a state it proved before (see `calculated_timing_proof_cache`); nothing else is shared and no array is retained.
"""
from __future__ import annotations

import hashlib
import json



from app.domain.calculated_channel import TIME_ALIGNMENT_TOLERANCE_SECONDS, timebases_aligned
from app.domain.timestamp_ownership import anchor
from app.domain.time_reference import source_start_epoch, source_timestamp_utc, effective_timing_reference
from app.services.calculated_timing_proof_cache import TimingProof, TimingProofCache
from app.services.errors import IncompatibleTimeBaseError, ImportServiceError


def _inspect(channel, *, workspace_id, source_registry, calc_registry, time_arrays=None):
    """The element-by-element timing check. `time_arrays` (sid -> the sample-instant array) is given only for a check run on a CAPTURED state (see
    `_CapturedState`): the arrays the proof key describes are then the arrays compared, never a re-read of a frame that may have been replaced meanwhile."""
    sources, checked, visiting = {}, {}, set()

    def source(sid):
        if sid not in sources:
            active = source_registry.get(workspace_id, sid)
            if active is None:
                raise IncompatibleTimeBaseError("A recording required by this calculated channel is no longer available.")
            sources[sid] = active
        active = sources[sid]
        instants = time_arrays[sid] if time_arrays is not None else active.record.waveform_data["time"].to_numpy()
        return sid, instants, source_start_epoch(active.metadata)

    def visit(node):
        if node.id in checked:
            return checked[node.id]
        if node.id in visiting:
            raise IncompatibleTimeBaseError("This calculated channel has a cyclic dependency.")
        visiting.add(node.id)
        operands = []
        for ref in node.inputs:
            if ref.kind == "source":
                operands.append(source(ref.source_id))
            else:
                parent = calc_registry.get(workspace_id, ref.calculated_channel_id)
                if parent is None:
                    raise IncompatibleTimeBaseError("A calculated input required by this channel is no longer available.")
                operands.append(visit(parent))
        if not operands or any(not timebases_aligned(*operands[0], *other) for other in operands[1:]):
            raise IncompatibleTimeBaseError(
                "This calculated result is unavailable because its input recordings do not have compatible "
                "sample times in this session. Restore compatible time interpretations to use it again."
            )
        _, _, epoch = source(node.reference_source_id)
        identity = node.reference_source_id, node.time, epoch
        visiting.remove(node.id)
        checked[node.id] = identity
        return identity

    visit(channel)
    return sources


def _array_token(array):
    """(owning array, hashable token) of a sample-instant array, or None when it cannot be anchored (see `app.domain.timestamp_ownership.anchor`: no ndarray
    owner, not one-dimensional, or -- since S9-1 -- a WRITABLE owner, which can change under an unchanged token). None makes `timing_proof_key` return None, so
    the full element-by-element check runs and answers, and nothing is stored. The token is the owner's identity, the view's address, shape, strides and
    dtype, and the first, middle and last instants -- the last three are a diagnostic tripwire against an in-place change, NOT a proof of content; the proof
    that the content cannot change is the read-only owner."""
    anchored = anchor(array)
    if anchored is None:
        return None
    root, token = anchored
    n = array.shape[0]
    edges = (array[0].item(), array[n // 2].item(), array[n - 1].item()) if n else ()
    return root, token + (edges,)


class _CapturedState:
    """The exact recordings, calculated parents and sample-instant arrays a proof key was built from (S9-1, DEC-221 Amendment 35).

    The check that produces a proof must run on THIS state and no other. Re-reading the registries after the key was built lets a state that flips to another
    and back (A, B, A) between the two reads pass the "key unchanged" test while the comparison saw B -- a mixed-state proof stored under A's key. Running the
    comparison on the captured objects makes the proof a pure function of the key, whatever the registries do meanwhile."""

    def __init__(self):
        self.sources, self.nodes, self.time_arrays = {}, {}, {}

    class _View:
        def __init__(self, items):
            self._items = items

        def get(self, _workspace_id, item_id):
            return self._items.get(item_id)

    @property
    def source_view(self):
        return self._View(self.sources)

    @property
    def calc_view(self):
        return self._View(self.nodes)


def capture_timing_state(channel, *, source_registry, calc_registry):
    """`(key, anchors, captured)` of the state the timing check decides from, read cheaply (no sample is compared), or None when the graph cannot be
    described (a missing recording or parent, a cycle, an array that cannot be anchored -- among them any WRITABLE owner) -- the caller then runs the full
    check on the live registries, which gives the existing answer.

    The walk mirrors `_inspect`: every source the graph reads (inputs and reference recordings) with its effective start instant, read live from the session's
    view of the recording, and every calculated node with its stored instants. Two calls return an equal key only if every one of those facts is unchanged and
    every anchor (the arrays that own the sample instants) is the same live object."""
    workspace_id = channel.workspace_id
    items, anchors, seen_sources, seen_nodes = [], [], set(), set()
    captured = _CapturedState()

    def source(sid):
        if sid in seen_sources:
            return True
        active = source_registry.get(workspace_id, sid)
        if active is None:
            return False
        instants = active.record.waveform_data["time"].to_numpy()
        token = _array_token(instants)
        if token is None:
            return False
        seen_sources.add(sid)
        captured.sources[sid] = active
        captured.time_arrays[sid] = instants
        items.append(("s", sid, source_start_epoch(active.metadata), token[1]))
        anchors.append(token[0])
        return True

    def visit(node, visiting):
        if node.id in seen_nodes:
            return True
        if node.id in visiting:
            return False
        visiting.add(node.id)
        refs = []
        for ref in node.inputs:
            if ref.kind == "source":
                if not source(ref.source_id):
                    return False
                refs.append(("s", ref.source_id))
            else:
                parent = calc_registry.get(workspace_id, ref.calculated_channel_id)
                if parent is None or not visit(parent, visiting):
                    return False
                refs.append(("c", parent.id))
        if not source(node.reference_source_id):
            return False
        token = _array_token(node.time)
        if token is None:
            return False
        visiting.discard(node.id)
        seen_nodes.add(node.id)
        captured.nodes[node.id] = node
        items.append(("n", node.id, node.created_at.isoformat(), node.reference_source_id, tuple(refs), token[1]))
        anchors.append(token[0])
        return True

    if not visit(channel, set()):
        return None
    return (workspace_id, channel.id, TIME_ALIGNMENT_TOLERANCE_SECONDS, tuple(items)), tuple(anchors), captured


def timing_proof_key(channel, *, source_registry, calc_registry):
    """`(key, anchors)` of `capture_timing_state`, or None."""
    state = capture_timing_state(channel, source_registry=source_registry, calc_registry=calc_registry)
    return None if state is None else state[:2]


def get_calculated_result(workspace_id, calculated_channel_id, *, source_registry, calc_registry):
    """The common array-access gate; missing root ids retain the existing None contract."""
    channel = calc_registry.get(workspace_id, calculated_channel_id)
    if channel is not None:
        _inspect(channel, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
    return channel


def calculated_timing_metadata(channel, *, source_registry, calc_registry, proof_cache: TimingProofCache | None = None):
    """Live catalogue validity and cache token, never an authorization substitute.

    `proof_cache` (Table S8, DEC-221 Amendment 32; None = the unchanged behaviour of every other caller): when given, the OUTCOME of the element-by-element
    timing check is reused for the same proof key (see `timing_proof_key`) and computed -- and stored -- only on a miss. The fingerprint, the status and
    everything else of the answer are still computed on every call.

    Include every transitive source, not only the reference source or a revision
    counter. Different sessions can have identical revisions with different clocks.
    No arrays or interpretation are written back into the definition.
    """
    source_ids, seen = set(), set()
    def roots(node):
        if node.id in seen:
            return
        seen.add(node.id)
        for ref in node.inputs:
            if ref.kind == "source":
                source_ids.add(ref.source_id)
            else:
                parent = calc_registry.get(channel.workspace_id, ref.calculated_channel_id)
                if parent is not None:
                    roots(parent)
    roots(channel)
    fingerprint = []
    for sid in sorted(source_ids):
        active = source_registry.get(channel.workspace_id, sid)
        if active is None:
            fingerprint.append((sid, None))
            continue
        metadata = active.metadata
        utc = source_timestamp_utc(metadata, "start_time")
        fingerprint.append((sid, utc.isoformat() if utc else None, metadata.time_basis,
                            effective_timing_reference(metadata), metadata.time_reference_revision))
    error = _timing_error(channel, source_registry, calc_registry, proof_cache)
    return {
        "timing_status": "incompatible" if error else "valid", "timing_error": error,
        "timing_source_ids": sorted(source_ids),
        "timing_fingerprint": hashlib.sha256(json.dumps(fingerprint, separators=(",", ":")).encode()).hexdigest(),
    }


def _timing_error(channel, source_registry, calc_registry, proof_cache):
    """The refusal message of the existing check, or None when compatible -- from the cache when it holds the proof of exactly this state."""
    state = capture_timing_state(channel, source_registry=source_registry, calc_registry=calc_registry) if proof_cache is not None else None
    keyed = state[:2] if state is not None else None
    if keyed is not None:
        hit = proof_cache.lookup(*keyed)
        if hit is not None:
            return hit.error
    error = None
    try:
        if state is not None:
            # A proof is computed on the captured state the key describes (see `_CapturedState`), never on a re-read that a flip-and-flip-back could change.
            captured = state[2]
            _inspect(channel, workspace_id=channel.workspace_id, source_registry=captured.source_view, calc_registry=captured.calc_view,
                     time_arrays=captured.time_arrays)
        else:
            _inspect(channel, workspace_id=channel.workspace_id, source_registry=source_registry, calc_registry=calc_registry)
    except ImportServiceError as exc:
        error = exc.message
    if keyed is not None:
        # Store only a proof of a state that did not move while it was computed: the key is read again, and a different key (a recording replaced, a time
        # interpretation changed, a result replaced mid-check) stores nothing -- the answer returned is the existing check's, exactly as without a cache.
        # (The captured-state check above is what makes an A-B-A flip harmless; this re-read keeps the existing, stricter "did not move" rule.)
        again = timing_proof_key(channel, source_registry=source_registry, calc_registry=calc_registry)
        if again is not None and again[0] == keyed[0] and len(again[1]) == len(keyed[1]) and all(a is b for a, b in zip(again[1], keyed[1])):
            proof_cache.store(keyed[0], keyed[1], TimingProof(error))
    return error
