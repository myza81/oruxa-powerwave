"""Integration of D3-S1 (timing capability) with the Calculated Channels redesign (2G): one validation authority.

D3-S1 refuses RMS and ROCOF on a recording whose coordinates have no physical time scale (a sample-index axis). Before the integration that gate
was an inline line of the old `create_calculated_channel`; the redesign moved Create to the ordered `VALIDATION_CHECKS` that the read-only preflight,
Preview and Create-reviewed all drive, so the gate is now the check `timing_capability`. These tests pin that the SAME refusal (code, wording,
no override) reaches every one of them, that it keeps its precedence (right after the inputs resolve, before the alignment checks), and that what
D3-S1 deliberately did not gate (sample-wise arithmetic, a seconds recording) is unchanged.
"""

from __future__ import annotations

import numpy as np
import pytest

from app.domain import timing_capability as tcap
from app.domain.calculated_channel import OP_ABSOLUTE_VALUE, OP_RMS, OP_ROCOF, ChannelRef
from app.services.calculated_channel_preflight import (
    SEVERITY_BLOCKER,
    VERDICT_BLOCKED,
    PreflightAcknowledgement,
    PreflightInput,
    run_preflight,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import VALIDATION_CHECKS, create_calculated_channel
from app.services.calculated_creation_service import create_reviewed_calculated_channel
from app.services.calculated_preview_service import PreviewWindow, preview_calculated_channel
from app.services.errors import CreationNotReadyError, PreviewNotReadyError, TimingCapabilityRefusedError
from app.services.workspace_registry import WorkspaceRegistry
from tests.d3_timing_support import WS, index_source, seconds_source, sine
from tests.nf3c_access_support import access_for

INDEX = np.arange(2000, dtype=float)
RMS_PARAMS = {"nominal_frequency_hz": 50.0}


def ref(source_id: str, channel: str = "IA") -> ChannelRef:
    return ChannelRef(kind="source", source_id=source_id, channel_name=channel)


@pytest.fixture
def world():
    sources, calcs = WorkspaceRegistry(), CalculatedChannelRegistry()
    sources.add(index_source("idx", INDEX, {"IA": 10.0 * np.sin(2 * np.pi * INDEX / 40.0)}))
    t = np.arange(5000) / 5000.0
    sources.add(seconds_source("sec", t, {"IA": sine(t)}))
    return sources, calcs, access_for(sources)


def request(operation, source_id, parameters=None, **kw):
    return PreflightInput(operation=operation, inputs=(ref(source_id),), parameters=parameters, **kw)


def preflight(world, operation, source_id, parameters=None, **kw):
    sources, calcs, access = world
    return run_preflight(request(operation, source_id, parameters, **kw), workspace_id=WS, source_registry=sources, calc_registry=calcs, frequency_access=access)


CASES = [(OP_RMS, RMS_PARAMS, tcap.OP_RMS, "RMS needs a time scale, which this recording doesn't have."),
         (OP_ROCOF, {}, tcap.OP_FREQUENCY_ROCOF, "Rate of change of frequency needs a time scale, which this recording doesn't have.")]


@pytest.mark.parametrize("operation,parameters,tcap_op,message", CASES)
class TestOneRefusalEverywhere:
    def test_the_preflight_blocks_with_the_typed_code_and_offers_no_acknowledgement(self, world, operation, parameters, tcap_op, message):
        result = preflight(world, operation, "idx", parameters)
        blockers = [f for f in result.findings if f.check_id == "timing_capability"]
        assert result.verdict == VERDICT_BLOCKED
        assert len(blockers) == 1
        assert (blockers[0].code, blockers[0].severity, blockers[0].message) == (tcap.REASON_NO_PHYSICAL_TIME_SCALE, SEVERITY_BLOCKER, message)
        assert blockers[0].acknowledgement is None                      # nothing to confirm: the refusal has no override
        # An unrelated confirmation (ROCOF's input quantity, for a channel not identified as a frequency) may still be asked for, but confirming
        # everything that can be confirmed never lifts the time-scale refusal.
        confirmations = tuple(PreflightAcknowledgement(f.acknowledgement.id, f.acknowledgement.digest) for f in result.findings if f.acknowledgement)
        confirmed = preflight(world, operation, "idx", parameters, acknowledgements=confirmations)
        assert confirmed.verdict == VERDICT_BLOCKED
        assert [f.code for f in confirmed.findings if f.check_id == "timing_capability"] == [tcap.REASON_NO_PHYSICAL_TIME_SCALE]

    def test_preview_is_refused_on_the_same_authority(self, world, operation, parameters, tcap_op, message):
        sources, calcs, access = world
        with pytest.raises(PreviewNotReadyError):
            preview_calculated_channel(request(operation, "idx", parameters), workspace_id=WS, source_registry=sources, calc_registry=calcs,
                                       frequency_access=access, window=PreviewWindow())

    def test_create_reviewed_is_refused_on_the_same_authority_and_registers_nothing(self, world, operation, parameters, tcap_op, message):
        sources, calcs, access = world
        validated = preflight(world, operation, "idx", parameters)
        with pytest.raises(CreationNotReadyError):
            create_reviewed_calculated_channel(
                request(operation, "idx", parameters), name="blocked", workspace_id=WS, source_registry=sources, calc_registry=calcs,
                per_unit_registry=None, frequency_access=access,
                expected_configuration_digest=validated.configuration_digest, expected_evidence_digest=validated.evidence_digest)
        assert calcs.list_for_workspace(WS) == []

    def test_create_itself_keeps_the_typed_error_its_code_and_the_resolver_wording(self, world, operation, parameters, tcap_op, message):
        sources, calcs, access = world
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            create_calculated_channel(
                workspace_id=WS, name="direct", operation=operation, inputs=[ref("idx")], parameters=parameters,
                source_registry=sources, calc_registry=calcs, frequency_access=access)
        assert (raised.value.code, raised.value.operation, raised.value.message) == (tcap.REASON_NO_PHYSICAL_TIME_SCALE, tcap_op, message)
        assert calcs.list_for_workspace(WS) == []

    def test_a_calculated_input_derived_from_an_index_recording_is_refused_through_its_lineage(self, world, operation, parameters, tcap_op, message):
        sources, calcs, access = world
        derived = create_calculated_channel(
            workspace_id=WS, name="abs-idx", operation=OP_ABSOLUTE_VALUE, inputs=[ref("idx")], parameters={},
            source_registry=sources, calc_registry=calcs, frequency_access=access)
        refusal = run_preflight(
            PreflightInput(operation=operation, inputs=(ChannelRef(kind="calculated", calculated_channel_id=derived.id),), parameters=parameters),
            workspace_id=WS, source_registry=sources, calc_registry=calcs, frequency_access=access)
        assert [f.code for f in refusal.findings if f.check_id == "timing_capability"] == [tcap.REASON_NO_PHYSICAL_TIME_SCALE]

    def test_a_seconds_recording_does_not_meet_the_check(self, world, operation, parameters, tcap_op, message):
        result = preflight(world, operation, "sec", parameters)
        assert not any(f.check_id == "timing_capability" for f in result.findings)
        assert next(c for c in result.checks if c.id == "timing_capability").status == "passed"


def test_sample_wise_arithmetic_on_an_index_recording_is_not_gated(world):
    result = preflight(world, OP_ABSOLUTE_VALUE, "idx")
    assert not any(c.id == "timing_capability" for c in result.checks)        # does not apply to an operation D3-S1 did not gate
    assert not any(f.code == tcap.REASON_NO_PHYSICAL_TIME_SCALE for f in result.findings)


def test_the_check_keeps_its_precedence_right_after_the_inputs_resolve_and_before_alignment():
    ids = [check.id for check in VALIDATION_CHECKS]
    assert ids.index("resolve_inputs") < ids.index("timing_capability") < ids.index("alignment_screen") < ids.index("alignment_samples")
    check = next(c for c in VALIDATION_CHECKS if c.id == "timing_capability")
    assert (check.stage, check.needs, check.reads_samples is not None) == ("B", ("resolve_inputs",), True)
    assert check.acknowledgement is None and not check.calculation_only
