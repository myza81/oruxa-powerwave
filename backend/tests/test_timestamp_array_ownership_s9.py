"""Table S9-1: the sample-instant arrays that two identity caches trust are write-protected at registration, and the caches refuse any array they cannot
trust (DEC-015, DEC-221 Amendment 35).

Background (S9-0 record, section C). The S3 axis-profile cache and the S8 timing-proof cache decide from the IDENTITY of an array that owns a recording's
sample instants. A pandas column is handed out as a read-only VIEW of a shared 2-D block, but the block (the owner) was writable, so `df.loc` / `df.iloc` /
`df.at` could change an interior sample in place with every identity fact (owner, address, shape, strides, first / middle / last instant) unchanged. No
application code does that; the weakness was latent, and is closed here two ways:
  * the registries freeze the owner of the `time` column (`WorkspaceRegistry.add`, `CalculatedChannelRegistry.add`);
  * both caches anchor only on a READ-ONLY owner that is the very object they cached; anything else is computed afresh and never stored.
A refused cache is never a refused answer: every test below also asserts the authoritative result.

Residual limitation (tested as such, `TestResidualLimitation`): a view created BEFORE registration keeps its own writable flag and writes through to the
frozen owner; nothing can detect it. No production path creates one (providers build frames with dict constructors, which copy -- pinned here).
Synthetic recordings only (DEC-222).
"""

from __future__ import annotations

import gc
import hashlib
import re
from dataclasses import replace
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd
import pytest

from app.domain.calculated_channel import ChannelRef
from app.domain.source_timezone import TimeBasis
from app.domain.timestamp_ownership import anchor, freeze_frame_time, freeze_owner, owning_array
from app.services import calculated_timing_service as timing
from app.services import table_data_service as tds
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.workspace_session import page_session_id
from app.services.calculated_timing_proof_cache import DEFAULT_TIMING_PROOF_CACHE, TimingProofCache
from app.services.workspace_registry import WorkspaceRegistry
from tests.table_s5_oracle.production_bridge import make_active
from tests.test_calculated_timing_proof_cache_s8 import N, WS as PROOF_WS, World, _calc_channel, _keys, _source, _src
from test_table_calculated_export_s8 import A_KEYS, add_calculated, calc_cols  # noqa: F401
from test_table_export_service import (  # noqa: F401  (pytest fixtures and helpers of the S6 export bench)
    BASE, H, MS, SESSION, WS, add, client, download, independent, pair, read_csv, run_export, runtime, synchronised, wait_for,
)

APP = Path(__file__).resolve().parents[1] / "app"


def _owner(array: np.ndarray) -> np.ndarray:
    root = owning_array(array)
    assert root is not None
    return root


def _time_owner(active) -> np.ndarray:
    return _owner(active.record.waveform_data["time"].to_numpy())


def _digest(array: np.ndarray) -> str:
    return hashlib.sha256(np.ascontiguousarray(array).tobytes()).hexdigest()


def _old_style_token(array: np.ndarray):
    """The S8 token as it was before S9-1 (no writability test): owner identity, address, shape, strides, dtype, first / middle / last instants."""
    root = _owner(array)
    n = array.shape[0]
    edges = (array[0].item(), array[n // 2].item(), array[n - 1].item())
    return id(root), array.__array_interface__["data"][0], array.shape, array.strides, array.dtype.str, edges


def _interior_index(n: int) -> int:
    """A sample that none of the tripwire positions (first, middle, last) covers."""
    index = n // 4
    assert index not in (0, n // 2, n - 1)
    return index


def _registered(source_id: str, shift_ns: int = 0, *, unconsolidated: bool = False):
    active = _source(source_id, shift_ns) if not unconsolidated else make_active(source_id, _keys(shift_ns), workspace_id=PROOF_WS,
                                                                                 analog={"VA": np.arange(N, dtype=np.float64)})
    if unconsolidated:
        active.record.waveform_data["VB"] = np.arange(N, dtype=np.float64)           # a second float block: pandas has not consolidated the frame
        assert not active.record.waveform_data._mgr.is_consolidated()
    return active


def _thaw(owner: np.ndarray) -> None:
    """Test-only: the deliberate re-enabling of writes that production code never does (the static guard pins that)."""
    owner.flags.writeable = True


# ======================================================================================================================================================
# Registration boundary
# ======================================================================================================================================================


class TestRegistrationFreezesTheTimeOwner:
    def test_a_registered_recordings_time_owner_is_read_only_and_was_not_copied(self):
        registry, active = WorkspaceRegistry(), _source("A")
        before = active.record.waveform_data["time"].to_numpy()
        owner_before = _owner(before)
        assert owner_before.flags.writeable                                              # the importer's frame is writable until registration
        registry.add(active)
        after = active.record.waveform_data["time"].to_numpy()
        assert not _owner(after).flags.writeable and _owner(after) is owner_before       # the SAME array, now read-only: zero copy
        assert np.shares_memory(before, after) and before.__array_interface__["data"][0] == after.__array_interface__["data"][0]

    @pytest.mark.parametrize("write", [
        lambda df: df.loc.__setitem__((7, "time"), 99.0),
        lambda df: df.iloc.__setitem__((7, 0), 99.0),
        lambda df: df.at.__setitem__((7, "time"), 99.0),
        lambda df: df.iat.__setitem__((7, 0), 99.0),
        lambda df: df.loc.__setitem__((7, "VA"), 99.0),                                  # the float channel shares the time column's block
    ], ids=["loc", "iloc", "at", "iat", "loc-channel-in-the-same-block"])
    def test_the_demonstrated_pandas_mutation_paths_raise_after_registration(self, write):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame, digest = active.record.waveform_data, _digest(_time_owner(active))
        with pytest.raises(ValueError, match="read-only"):
            write(frame)
        assert _digest(_time_owner(active)) == digest

    def test_only_the_owner_of_the_time_column_is_frozen_an_integer_block_is_not(self):
        registry = WorkspaceRegistry()
        active = make_active("D", _keys(), workspace_id=PROOF_WS, analog={"VA": np.arange(N, dtype=np.float64)}, digital={"D1": np.arange(N) % 2})
        registry.add(active)
        frame = active.record.waveform_data
        assert not _owner(frame["time"].to_numpy()).flags.writeable
        assert not _owner(frame["VA"].to_numpy()).flags.writeable                         # a consequence of sharing the float block (no copy is made to avoid it)
        assert _owner(frame["D1"].to_numpy()) is not _owner(frame["time"].to_numpy())
        assert _owner(frame["D1"].to_numpy()).flags.writeable                             # the unrelated digital block is untouched

    def test_every_view_obtained_after_registration_is_read_only_including_public_pandas_accessors(self):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame = active.record.waveform_data
        for view in (frame["time"].to_numpy(), frame["time"].values, np.asarray(frame["time"].array), frame["time"]._values, np.asarray(frame)):
            assert not view.flags.writeable
        with pytest.raises(ValueError, match="read-only"):
            frame["time"].array[3] = 5.0

    def test_registering_a_replacement_freezes_the_new_arrays_and_leaves_the_old_ones_unchanged(self):
        registry, first, second = WorkspaceRegistry(), _source("A"), _source("A", 1_000_000)
        registry.add(first)
        old_owner, digest = _time_owner(first), _digest(_time_owner(first))
        registry.add(second)
        assert registry.get(PROOF_WS, "A").record is second.record
        assert not _time_owner(second).flags.writeable and _time_owner(second) is not old_owner
        assert not old_owner.flags.writeable and _digest(old_owner) == digest

    def test_a_calculated_result_that_shares_the_recordings_axis_is_not_copied_and_its_values_stay_writable(self):
        sources, calcs = WorkspaceRegistry(), CalculatedChannelRegistry()
        a = _source("A")
        sources.add(a)
        channel = _calc_channel("c1", a, [_src("A")])
        calcs.add(channel)
        assert channel.time is not None and _owner(channel.time) is _time_owner(a)       # the reference axis is still the recording's own memory
        assert not _owner(channel.time).flags.writeable
        assert channel.values.flags.writeable                                            # only `time` is protected, never the result's values

    def test_a_calculated_result_that_owns_its_axis_is_frozen_at_registration(self):
        calcs, a = CalculatedChannelRegistry(), _source("A")
        channel = _calc_channel("c1", a, [_src("A")])
        own = np.array(channel.time, copy=True)                                          # a result that owns its instants
        assert own.flags.writeable
        channel = replace(channel, time=own)
        calcs.add(channel)
        assert not channel.time.flags.writeable and not _owner(channel.time).flags.writeable

    def test_freezing_is_idempotent_and_fails_safe_for_anything_that_is_not_an_owned_array(self):
        frame = pd.DataFrame({"time": np.arange(5.0)})
        assert freeze_frame_time(frame) is True and freeze_frame_time(frame) is True
        assert freeze_frame_time(pd.DataFrame({"VA": np.arange(5.0)})) is False          # no time column
        assert freeze_frame_time(None) is False and freeze_frame_time(object()) is False and freeze_frame_time(mock.Mock()) is False
        borrowed = np.frombuffer(bytes(8 * 4), dtype=np.float64)                         # the .base chain ends in bytes, not an ndarray
        assert owning_array(borrowed) is None and freeze_owner(borrowed) is False and anchor(borrowed) is None
        assert freeze_owner(None) is False and freeze_owner([1.0, 2.0]) is False

    def test_a_time_reference_correction_changes_metadata_only_arrays_stay_frozen_and_identical(self, client):
        add(client, "T", [BASE + i * MS for i in range(10)], basis=TimeBasis.UNKNOWN, naive_start=True)
        a = client.app.state.workspace_registry.get(WS, "T")
        owner, digest = _time_owner(a), _digest(_time_owner(a))
        before = tds.build_time_info(a)
        assert client.put(f"/api/v1/workspaces/{WS}/sources/T/time-reference", json={"offset_minutes": 0}, headers=H).status_code == 200
        token = page_session_id.set(SESSION)                                             # the correction is a per-page-session overlay on the recording
        try:
            corrected = client.app.state.workspace_registry.get(WS, "T")
        finally:
            page_session_id.reset(token)
        assert corrected.metadata.time_reference_revision == a.metadata.time_reference_revision + 1
        assert _time_owner(corrected) is owner and not owner.flags.writeable and _digest(owner) == digest
        after = tds.build_time_info(corrected)
        assert replace(after.profile, fraction_digits_exact=0) == replace(before.profile, fraction_digits_exact=0)         # the axis facts are the arrays' own
        assert after.profile.fraction_digits_exact == 6 and before.profile.fraction_digits_exact == 3     # only the written-exactly digits follow the new origin


# ======================================================================================================================================================
# S3 axis-profile cache
# ======================================================================================================================================================


@pytest.fixture
def profile_calls(monkeypatch):
    """Counts the axis-profile computations of `_profile_for`; clears the module cache around the test."""
    calls = []
    real = tds._compute_profile
    monkeypatch.setattr(tds, "_compute_profile", lambda time_seconds, base_ns: calls.append(len(time_seconds)) or real(time_seconds, base_ns))
    with tds._PROFILE_LOCK:
        tds._PROFILE_CACHE.clear()
    yield calls
    with tds._PROFILE_LOCK:
        tds._PROFILE_CACHE.clear()


def _cached_for(frame) -> list:
    with tds._PROFILE_LOCK:
        return [entry for entry in tds._PROFILE_CACHE.values() if entry[0]() is frame]


class TestAxisProfileCache:
    def test_an_unchanged_registered_axis_is_profiled_once_and_reused(self, profile_calls):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        first = tds.build_time_info(active).profile
        assert [tds.build_time_info(active).profile for _ in range(3)] == [first] * 3
        assert profile_calls == [N] and len(_cached_for(active.record.waveform_data)) == 1

    def test_a_writable_owner_is_never_served_from_or_admitted_to_the_cache(self, profile_calls):
        active = _source("A")                                                            # never registered: its owner is writable
        assert _time_owner(active).flags.writeable
        for _ in range(3):
            assert tds.build_time_info(active).profile.row_count == N
        assert profile_calls == [N, N, N] and _cached_for(active.record.waveform_data) == []

    def test_the_original_weakness_an_interior_edit_the_tripwire_cannot_see_no_longer_serves_a_stale_profile(self, profile_calls):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame, owner = active.record.waveform_data, _time_owner(active)
        assert tds.build_time_info(active).profile.monotonic is True
        index = _interior_index(N)
        with pytest.raises(ValueError, match="read-only"):                               # after S9-1 the ordinary mutation path is closed ...
            frame.loc[index, "time"] = -1.0
        token = _old_style_token(frame["time"].to_numpy())
        _thaw(owner)                                                                     # ... so the edit is made the only way left: by re-enabling writes
        frame.loc[index, "time"] = -1.0                                                  # an interior sample: not first, middle or last
        assert _old_style_token(frame["time"].to_numpy()) == token                       # the S8 identity token is blind to it (the demonstrated weakness)
        assert anchor(frame["time"].to_numpy()) is None                                  # S9: a writable owner cannot be anchored
        profile = tds.build_time_info(active).profile
        assert profile.monotonic is False and profile_calls == [N, N]                    # recomputed from the live array, not served from the cache
        _thaw(owner)

    def test_a_replaced_time_column_installs_a_new_owner_and_the_old_profile_is_not_served(self, profile_calls):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame = active.record.waveform_data
        assert tds.build_time_info(active).profile.min_step_ns == 1_000
        frame["time"] = np.arange(N, dtype=np.float64) * 2e-6                             # same frame object, new (writable) owner
        assert _time_owner(active).flags.writeable
        assert tds.build_time_info(active).profile.min_step_ns == 2_000                  # the live axis, not the cached 1_000
        assert profile_calls == [N, N] and [e for e in _cached_for(frame) if e[4]() is _time_owner(active)] == []

    def test_a_replacement_owner_that_is_itself_read_only_is_still_a_different_array_and_misses(self, profile_calls):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame = active.record.waveform_data
        assert tds.build_time_info(active).profile.min_step_ns == 1_000
        frame["time"] = np.arange(N, dtype=np.float64) * 2e-6
        assert freeze_frame_time(frame)                                                   # the new owner is read-only too: only its IDENTITY differs
        assert tds.build_time_info(active).profile.min_step_ns == 2_000                  # so the cached profile of the old owner is not served
        assert tds.build_time_info(active).profile.min_step_ns == 2_000 and profile_calls == [N, N]       # and the new, trusted owner is cached from then on

    def test_a_private_block_replacement_cannot_serve_a_stale_profile(self, profile_calls):
        registry, active = WorkspaceRegistry(), _registered("A", unconsolidated=True)
        registry.add(active)
        frame, frozen = active.record.waveform_data, _time_owner(active)
        tds.build_time_info(active)
        frame._consolidate_inplace()                                                     # pandas replaces the frozen owner with a new, writable block
        assert _time_owner(active) is not frozen and _time_owner(active).flags.writeable
        tds.build_time_info(active)
        assert profile_calls == [N, N]                                                   # the second request recomputed
        assert [e for e in _cached_for(frame) if e[4]() is _time_owner(active)] == []    # and the unfrozen replacement was not admitted

    def test_a_state_that_moves_while_the_profile_is_computed_is_returned_but_not_stored(self, profile_calls):
        registry, active = WorkspaceRegistry(), _source("A")
        registry.add(active)
        frame, real = active.record.waveform_data, tds._compute_profile

        def replace_during(time_seconds, base_ns):
            result = real(time_seconds, base_ns)
            frame["time"] = np.asarray(time_seconds) * 3.0                               # the axis is replaced under the computation
            return result

        with mock.patch.object(tds, "_compute_profile", replace_during):
            assert tds.build_time_info(active).profile.min_step_ns == 1_000              # the answer of the state that was read
        assert _cached_for(frame) == []

    def test_capacity_and_lifecycle_are_unchanged(self, profile_calls):
        registry, held = WorkspaceRegistry(), []
        for i in range(tds._PROFILE_CACHE_MAX + 8):
            active = _source(f"S{i}")
            registry.add(active)
            tds.build_time_info(active)
            held.append(active)
        with tds._PROFILE_LOCK:
            assert len(tds._PROFILE_CACHE) <= tds._PROFILE_CACHE_MAX == 64
        dropped = held.pop(0)
        frame_ref = dropped.record.waveform_data
        del dropped, frame_ref
        registry.remove(PROOF_WS, "S0")
        held[0:0] = []
        gc.collect()
        newcomer = _source("NEW")
        registry.add(newcomer)
        tds.build_time_info(newcomer)
        with tds._PROFILE_LOCK:
            assert all(entry[0]() is not None and entry[4]() is not None for entry in tds._PROFILE_CACHE.values())      # a dead recording's entry is pruned


# ======================================================================================================================================================
# S8 timing-proof cache
# ======================================================================================================================================================


def _counting_comparison():
    return mock.patch.object(timing, "timebases_aligned", wraps=timing.timebases_aligned)


class TestTimingProofCache:
    def test_initial_validation_computes_and_an_unchanged_eligible_state_reuses_the_proof(self):
        world, cache = World(), TimingProofCache()
        with _counting_comparison() as comparison:
            assert world.metadata(world.c2, cache)["timing_status"] == "valid"
            cold = comparison.call_count
            assert cold >= 1 and cache.stats()["stores"] == 1 and cache.stats()["hits"] == 0
            for _ in range(3):
                assert world.metadata(world.c2, cache)["timing_status"] == "valid"
            assert comparison.call_count == cold and cache.stats()["hits"] == 3         # the element comparison was skipped on every hit

    def test_a_writable_owner_is_neither_stored_nor_served_and_the_answer_is_still_exact(self):
        world, cache = World(), TimingProofCache()
        owner = _time_owner(world.sources.get(PROOF_WS, "B"))
        _thaw(owner)
        for _ in range(3):
            assert world.metadata(world.c2, cache)["timing_status"] == "valid"
        stats = cache.stats()
        assert stats["stores"] == 0 and stats["hits"] == 0 and len(cache) == 0
        assert timing.timing_proof_key(world.c2, source_registry=world.sources, calc_registry=world.calcs) is None

    def test_the_original_weakness_an_interior_edit_the_tripwire_cannot_see_no_longer_serves_a_stale_proof(self):
        world, cache = World(), TimingProofCache()
        assert world.metadata(world.c2, cache)["timing_status"] == "valid" and len(cache) == 1
        b = world.sources.get(PROOF_WS, "B")
        frame, owner, index = b.record.waveform_data, _time_owner(b), _interior_index(N)
        with pytest.raises(ValueError, match="read-only"):
            frame.loc[index, "time"] = frame["time"].to_numpy()[index] + 5e-4             # the ordinary mutation path is closed
        token = _old_style_token(frame["time"].to_numpy())
        _thaw(owner)
        frame.loc[index, "time"] = frame["time"].to_numpy()[index] + 5e-4                 # half a millisecond at an interior sample: incompatible with A
        assert _old_style_token(frame["time"].to_numpy()) == token                        # the pre-S9 key would be unchanged ...
        answer = world.metadata(world.c2, cache)
        assert answer["timing_status"] == "incompatible"                                  # ... S9 recomputes from the live arrays: exact, not the stale "valid"
        assert world.metadata(world.c2, None)["timing_status"] == "incompatible"
        assert cache.stats()["hits"] == 0

    def test_a_replaced_owner_invalidates_the_previous_identity(self):
        world, cache = World(), TimingProofCache()
        assert world.metadata(world.c2, cache)["timing_status"] == "valid"
        b = world.sources.get(PROOF_WS, "B")
        b.record.waveform_data["time"] = b.record.waveform_data["time"].to_numpy() + 5e-4  # a new, writable owner under the same frame object
        assert world.metadata(world.c2, cache)["timing_status"] == "incompatible"
        assert cache.stats()["hits"] == 0 and len(cache) == 1                              # only the proof of the OLD state exists; the new one was not admitted

    def test_a_private_block_replacement_cannot_serve_a_stale_proof(self):
        world, cache = World(), TimingProofCache()
        replacement = _registered("B", unconsolidated=True)
        world.sources.add(replacement)
        assert world.metadata(world.c2, cache)["timing_status"] == "valid" and len(cache) == 1
        frame = replacement.record.waveform_data
        frame._consolidate_inplace()                                                       # a new writable owner; nothing about the frame object changed
        assert _time_owner(replacement).flags.writeable
        assert world.metadata(world.c2, cache)["timing_status"] == "valid"
        assert cache.stats()["hits"] == 0 and cache.stats()["stores"] == 1

    def test_an_array_without_an_ndarray_owner_cannot_be_anchored_and_the_full_check_answers(self):
        world, cache = World(), TimingProofCache()
        borrowed = np.frombuffer(np.arange(N, dtype=np.float64).tobytes(), dtype=np.float64)       # read-only, but its owner is a bytes object
        assert not borrowed.flags.writeable and owning_array(borrowed) is None
        channel = _calc_channel("cx", world.sources.get(PROOF_WS, "A"), [_src("A")])
        channel = replace(channel, time=borrowed)
        world.calcs.add(channel)
        assert timing.timing_proof_key(channel, source_registry=world.sources, calc_registry=world.calcs) is None
        assert world.metadata(channel, cache)["timing_status"] == "valid" and len(cache) == 0

    def test_a_state_that_flips_to_another_and_back_during_validation_never_admits_a_mixed_state_proof(self):
        """The ABA case: A -> B -> A between the key read and the re-read. The re-read key equals the first, yet the comparison saw B. The check must run on the
        state the key describes (the S8 baseline stored the refusal of B under A's key -- demonstrated in the S9-1 record)."""
        world, cache = World(), TimingProofCache()
        compatible, incompatible = _source("B"), _source("B", 1_000_000)
        world.sources.add(compatible)
        real = timing._inspect

        def flip_and_back(*args, **kwargs):
            world.sources.add(incompatible)
            try:
                return real(*args, **kwargs)
            finally:
                world.sources.add(compatible)

        with mock.patch.object(timing, "_inspect", flip_and_back):
            assert world.metadata(world.c1, cache)["timing_status"] == "valid"            # the answer for the captured (compatible) state
        for _ in range(2):
            assert world.metadata(world.c1, cache)["timing_status"] == world.metadata(world.c1, None)["timing_status"] == "valid"
        assert cache.stats()["hits"] >= 1

    def test_removal_replacement_and_reset_never_serve_a_previous_proof(self):
        world, cache = World(), TimingProofCache()
        assert world.metadata(world.c2, cache)["timing_status"] == "valid"
        world.sources.remove(PROOF_WS, "B")
        gone = world.metadata(world.c2, cache)
        assert gone["timing_status"] == "incompatible" and "no longer available" in gone["timing_error"] and cache.stats()["hits"] == 0
        world.sources.add(_source("B", 1_000_000))
        assert world.metadata(world.c2, cache)["timing_status"] == "incompatible"
        world.sources.remove_workspace(PROOF_WS)
        assert world.metadata(world.c2, cache)["timing_status"] == "incompatible" and cache.stats()["hits"] == 0

    def test_bounds_are_unchanged(self):
        cache = TimingProofCache(capacity=3, per_workspace=2)
        world = World()
        for i in range(4):
            channel = _calc_channel(f"n{i}", world.sources.get(PROOF_WS, "A"), [_src("A")])
            world.calcs.add(channel)
            world.metadata(channel, cache)
        assert len(cache) <= 2 and cache.stats()["evictions"] >= 1


# ======================================================================================================================================================
# Table integration through the real endpoints
# ======================================================================================================================================================


def _window(client, source_id, columns, *, limit=10):
    response = client.post(f"/api/v1/workspaces/{WS}/sources/{source_id}/table-window",
                           json={"channels": columns, "offset": 0, "limit": limit, "include_timestamps": True}, headers=H)
    assert response.status_code == 200, response.text
    return response.json()


class TestTableIntegration:
    def _two_recordings_and_a_cross_recording_result(self, client):
        keys = [BASE + i * MS for i in range(10)]
        add(client, "C", keys, analog={"VA": np.arange(10, dtype=np.float64)})
        add(client, "D", keys, analog={"VA": np.arange(10, dtype=np.float64) * 2.0})
        add_calculated(client, "calc-CD", "C", np.arange(10, dtype=np.float64) * 3.0, name="C+D",
                       inputs=[ChannelRef(kind="source", source_id="C", channel_name="VA"), ChannelRef(kind="source", source_id="D", channel_name="VA")])
        return keys

    def test_the_real_import_path_registers_frozen_axes_and_the_normal_path_reuses_the_proof(self, client):
        self._two_recordings_and_a_cross_recording_result(client)
        sources, calcs = client.app.state.workspace_registry, client.app.state.calculated_channel_registry
        assert all(not _time_owner(active).flags.writeable for active in sources.list_for_workspace(WS))
        assert all(not _owner(channel.time).flags.writeable for channel in calcs.list_for_workspace(WS))
        columns = [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "C+D", "calculated_channel_id": "calc-CD"}]
        DEFAULT_TIMING_PROOF_CACHE.clear()
        before = DEFAULT_TIMING_PROOF_CACHE.stats()
        for _ in range(3):
            body = _window(client, "C", columns)
            assert [c["availability"] for c in body["columns"]] == ["available", "available"]
            assert body["columns"][1]["values"] == [float(i * 3) for i in range(10)]
        after = DEFAULT_TIMING_PROOF_CACHE.stats()
        assert after["hits"] - before["hits"] >= 2                                       # the S8 benefit is retained on the immutable path

    def test_an_untrusted_array_refuses_reuse_not_data(self, client):
        self._two_recordings_and_a_cross_recording_result(client)
        columns = [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "C+D", "calculated_channel_id": "calc-CD"}]
        expected = _window(client, "C", columns)
        _thaw(_time_owner(client.app.state.workspace_registry.get(WS, "D")))              # D's axis is no longer trustworthy for caching
        DEFAULT_TIMING_PROOF_CACHE.clear()
        before = DEFAULT_TIMING_PROOF_CACHE.stats()
        again = _window(client, "C", columns)
        assert again["columns"] == expected["columns"] and again["rows"] == expected["rows"] if "rows" in expected else again == expected
        after = DEFAULT_TIMING_PROOF_CACHE.stats()
        assert after["hits"] == before["hits"] and after["stores"] == before["stores"]

    def test_an_incompatible_cross_recording_result_is_still_refused_with_the_existing_condition(self, client):
        keys = [BASE + i * MS for i in range(10)]
        add(client, "C", keys, analog={"VA": np.arange(10, dtype=np.float64)})
        add(client, "E", [k + 500_000 for k in keys], analog={"VA": np.arange(10, dtype=np.float64)})              # half a millisecond apart: beyond 300 ns
        add_calculated(client, "calc-CE", "C", np.arange(10, dtype=np.float64), name="C+E",
                       inputs=[ChannelRef(kind="source", source_id="C", channel_name="VA"), ChannelRef(kind="source", source_id="E", channel_name="VA")])
        body = _window(client, "C", [{"kind": "calculated", "name": "C+E", "calculated_channel_id": "calc-CE"}])
        assert body["columns"][0]["availability"] != "available"

    def test_csv_and_xlsx_export_independent_and_synchronised_leave_every_axis_byte_unchanged(self, client, pair):
        a_keys = [BASE + i * MS for i in range(10)]
        add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64) * -3.0, name="negVA")
        owners = {a.metadata.source_id: _time_owner(a) for a in client.app.state.workspace_registry.list_for_workspace(WS)}
        digests = {key: _digest(owner) for key, owner in owners.items()}
        columns = calc_cols(("A", "analog", "VA"), ("A", "calculated", "calc-A", "negVA"))
        job = run_export(client, independent("A", columns))
        assert [r[2] for r in read_csv(download(client, job))[1:]] == [f"{i * -3:g}" for i in range(10)]
        assert run_export(client, independent("A", columns, format="xlsx"))["status"] == "ready"
        sync_columns = calc_cols(("A", "analog", "VA"), ("A", "calculated", "calc-A", "negVA"), ("B", "analog", "VA"))
        assert len(read_csv(download(client, run_export(client, synchronised("A", ["A", "B"], sync_columns))))) == 13
        assert run_export(client, synchronised("A", ["A", "B"], sync_columns, format="xlsx"))["status"] == "ready"
        assert a_keys and {key: _digest(owner) for key, owner in owners.items()} == digests
        assert all(not owner.flags.writeable for owner in owners.values())

    def test_a_workspace_reset_evicts_the_proofs_and_leaves_no_stale_answer(self, client):
        self._two_recordings_and_a_cross_recording_result(client)
        columns = [{"kind": "calculated", "name": "C+D", "calculated_channel_id": "calc-CD"}]
        assert _window(client, "C", columns)["columns"][0]["availability"] == "available"
        assert client.delete(f"/api/v1/workspaces/{WS}", headers=H).status_code in (200, 204)
        assert client.app.state.workspace_registry.count() == 0
        keys = [BASE + i * MS for i in range(10)]
        add(client, "C", keys, analog={"VA": np.arange(10, dtype=np.float64)})              # same ids, new arrays, no calculated result
        response = client.post(f"/api/v1/workspaces/{WS}/sources/C/table-window",
                               json={"channels": columns, "offset": 0, "limit": 10, "include_timestamps": True}, headers=H)
        assert response.status_code != 200 or response.json()["columns"][0]["availability"] != "available"


# ======================================================================================================================================================
# What the ownership boundary relies on
# ======================================================================================================================================================


class TestOwnershipAssumptionsAreExplicit:
    def test_a_dict_built_frame_copies_its_inputs_so_no_provider_array_aliases_the_registered_frame(self):
        time, values = np.arange(8, dtype=np.float64), np.arange(8, dtype=np.float64)
        frame = pd.DataFrame({"time": time, "VA": values})
        assert not np.shares_memory(time, frame["time"].to_numpy()) and not np.shares_memory(values, frame["VA"].to_numpy())
        matrix = np.arange(24, dtype=np.float64).reshape(8, 3)
        assert not np.shares_memory(matrix, pd.DataFrame({"time": time, "VA": matrix[:, 0]})["VA"].to_numpy())     # a column slice, as the COMTRADE provider passes
        assert np.shares_memory(matrix, pd.DataFrame(matrix, copy=False)[0].to_numpy())                       # the constructor form production never uses (guarded below)

    def test_freezing_a_view_does_not_freeze_the_owner_but_freezing_the_owner_freezes_later_views(self):
        frame = pd.DataFrame({"time": np.arange(8, dtype=np.float64), "VA": np.arange(8, dtype=np.float64)})
        view = frame["time"].to_numpy()
        assert not view.flags.writeable and _owner(view).flags.writeable                  # the view is read-only, the owner is not
        assert freeze_owner(view) is True
        assert not _owner(frame["VA"].to_numpy()).flags.writeable                          # the shared block: the other float column is frozen with it

    def test_pandas_in_place_operations_install_a_new_writable_owner_which_the_caches_refuse(self):
        frame = pd.DataFrame({"time": np.arange(8, dtype=np.float64) * 1e-3, "VA": np.arange(8, dtype=np.float64)})
        freeze_frame_time(frame)
        frozen = _owner(frame["time"].to_numpy())
        frame.sort_values("time", ascending=False, inplace=True)
        replaced = frame["time"].to_numpy()
        assert _owner(replaced) is not frozen and frozen.flags.writeable is False        # the old owner is untouched ...
        assert anchor(replaced) is None                                                  # ... and the new, writable one cannot be anchored


class TestResidualLimitation:
    def test_a_view_created_before_registration_still_writes_through_to_the_frozen_owner(self):
        """DOCUMENTED, NOT PREVENTED: a writable alias that exists before `add` keeps its own flag. Nothing can detect it from the owner. No production code
        creates one (see the static guard); this test fixes the limitation in the record so a library change that alters it is noticed."""
        registry, active = WorkspaceRegistry(), _source("A")
        alias = _time_owner(active)[0]                                                   # row 0 of the 2-D block is the time column; taken BEFORE registration
        assert alias.flags.writeable
        registry.add(active)
        assert not _time_owner(active).flags.writeable and alias.flags.writeable
        alias[_interior_index(N)] = -1.0
        assert active.record.waveform_data["time"].to_numpy()[_interior_index(N)] == -1.0


# ======================================================================================================================================================
# Static guard: no production path that could create an alias or re-enable writes
# ======================================================================================================================================================

ALIAS_AND_WRITE_PATHS = {
    "private pandas manager access": r"\._mgr\b",
    "private pandas values access": r"\._values\b",
    "private consolidation": r"_consolidate",
    "frame constructor sharing its input": r"DataFrame\([^)]*copy\s*=\s*False",
    "public .array on a waveform column": r"waveform_data\[[^\]]+\]\.array\b",
    "re-enabling writes": r"writeable\s*=\s*True|\.setflags\(",
}


def _code_lines(path: Path):
    inside = False
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        stripped = line.strip()
        quotes = stripped.count('"""') + stripped.count("'''")
        if inside:
            inside = quotes % 2 == 0
            continue
        if quotes % 2 == 1:
            inside = True
            continue
        if stripped.startswith("#") or (quotes and stripped.startswith(('"""', "'''"))):
            continue
        yield number, re.sub(r"\s#.*$", "", line)


class TestStaticGuard:
    def test_no_production_code_creates_a_writable_alias_or_re_enables_writes(self):
        findings = [f"{path.relative_to(APP)}:{number}: {label}: {line.strip()}"
                    for path in sorted(APP.rglob("*.py")) for number, line in _code_lines(path)
                    for label, pattern in ALIAS_AND_WRITE_PATHS.items() if re.search(pattern, line)]
        assert findings == [], "\n".join(findings)

    def test_the_guard_detects_each_pattern(self, tmp_path):
        probe = tmp_path / "probe.py"
        samples = {"private pandas manager access": "x = df._mgr", "private pandas values access": "x = s._values", "private consolidation": "df._consolidate_inplace()",
                   "frame constructor sharing its input": "pd.DataFrame(arr, copy=False)", "public .array on a waveform column": "a = waveform_data['time'].array",
                   "re-enabling writes": "owner.flags.writeable = True"}
        assert set(samples) == set(ALIAS_AND_WRITE_PATHS)
        for label, line in samples.items():
            probe.write_text(line + "\n", encoding="utf-8")
            assert [lab for _, text in _code_lines(probe) for lab, pattern in ALIAS_AND_WRITE_PATHS.items() if re.search(pattern, text)] == [label]

    def test_exactly_the_two_registries_freeze_and_both_do(self):
        users = {str(path.relative_to(APP)).replace("\\", "/") for path in APP.rglob("*.py")
                 if re.search(r"\bfreeze_(owner|frame_time)\(", "\n".join(line for _, line in _code_lines(path))) and path.name != "timestamp_ownership.py"}
        assert users == {"services/workspace_registry.py", "services/calculated_channel_registry.py"}
