"""Additive inspection identity, independent of existing engineering eligibility."""
from __future__ import annotations

from dataclasses import asdict

import pytest

from app.domain.calculated_channel import ChannelRef
from app.schemas.calculated_channel import LineToLineContextReadinessOut, LineToLineRoleReadinessOut
from app.services.line_to_line_voltage_service import LineToLineContextReadiness, PhaseRoleReadiness
from tests.ll_readiness_projection_support import SCENARIOS, capture_all


@pytest.fixture(scope='module')
def api_cases(tmp_path_factory):
    return capture_all(tmp_path_factory.mktemp('ll-projection'))


def test_optional_field_default_is_backward_compatible():
    old_fields = dict(role_key='Va', status='missing', message='Missing', channel_label=None, unit=None)
    result = LineToLineRoleReadinessOut(**old_fields)
    assert result.model_dump() == {**old_fields, 'channel_ref': None}
    schema = LineToLineRoleReadinessOut.model_json_schema()
    assert 'channel_ref' not in schema['required']
    assert {'type': 'null'} in schema['properties']['channel_ref']['anyOf']


@pytest.mark.parametrize('status,has_ref', [
    ('ready', True), ('unsupported_representation', True), ('needs_configuration', True),
    ('missing', False), ('ambiguous', False), ('phase_identity_missing', False),
])
def test_domain_only_projection_does_not_reinterpret_status(status, has_ref):
    # Explicit DTO-only fixture: tests projection, not engineering resolution.
    ref = ChannelRef(kind='source', source_id='exact-source', channel_name='Untouched source name') if has_ref else None
    role = PhaseRoleReadiness('Va', status, 'Exact domain reason', ref, 'Display name', 'kV')
    context = LineToLineContextReadiness('exact-context', 'Context', 'incomplete',
        'Exact summary', None, roles={'Va': role})
    output = LineToLineContextReadinessOut.from_domain(context).model_dump()['roles']['Va']
    assert output == dict(role_key='Va', status=status, message='Exact domain reason',
        channel_label='Display name', unit='kV', channel_ref=asdict(ref) if ref else None)
    assert role.channel_ref is ref and role.status == status


@pytest.mark.parametrize('scenario', SCENARIOS)
def test_real_api_projects_same_evaluated_domain_reference(api_cases, scenario):
    case = api_cases[scenario]
    assert case['before'] == case['after']
    for context in case['response']:
        domain = case['domain'][context['engineering_context_id']]
        for key, role in context['roles'].items():
            assert role['channel_ref'] == domain[key]['channel_ref']
            assert (role['status'], role['message']) == (domain[key]['status'], domain[key]['message'])
    count = len(case['response'])
    assert case['counts']['readiness'] == count
    assert case['counts']['phasor_preflight'] == count
    assert case['counts']['role_resolution'] == 3 * count


def test_actual_original_refs_and_partial_output_readiness(api_cases):
    contexts = {c['display_name']: c for c in api_cases['multibay']['response']}
    ready = contexts['KPDN1']
    refs = [ready['roles'][key]['channel_ref'] for key in ('Va', 'Vb', 'Vc')]
    assert [r['channel_name'] for r in refs] == ['KPDN1_VR', 'KPDN1_VY', 'KPDN1_VB']
    assert len({r['source_id'] for r in refs}) == 1
    assert all(r['kind'] == 'source' and r['calculated_channel_id'] is None for r in refs)
    assert ready['phase_display']['convention'] == 'RYB'
    partial = contexts['KPDN2']
    assert partial['roles']['Vc']['channel_ref'] is None
    assert partial['outputs']['AB']['available'] is True
    assert partial['outputs']['all_three']['available'] is False
    unsupported = contexts['MCRS']
    assert unsupported['status'] == 'unsupported_representation'
    assert all(r['channel_ref'] is not None for r in unsupported['roles'].values())


def test_actual_calculated_ready_unready_and_withheld_stale_identity(api_cases):
    ready = api_cases['calculated']['response'][0]['roles']['Va']
    assert ready['status'] == 'ready'
    assert ready['channel_ref']['kind'] == 'calculated'
    assert ready['channel_ref']['calculated_channel_id'].startswith('calc-')
    assert ready['channel_ref']['source_id'] is None and ready['channel_ref']['channel_name'] is None
    rms = api_cases['calculated-rms']['response'][0]['roles']['Va']
    assert rms['status'] == 'unsupported_representation'
    assert rms['channel_ref']['kind'] == 'calculated'
    assert rms['channel_ref']['calculated_channel_id'] != ready['channel_ref']['calculated_channel_id']
    stale = api_cases['calculated-stale']['response'][0]['roles']['Va']
    assert stale['status'] == 'needs_configuration'
    assert stale['channel_ref'] is None
    conflict = api_cases['frequency-conflict']['response'][0]
    assert all(r['status'] == 'needs_configuration' and r['channel_ref'] is not None for r in conflict['roles'].values())
    assert all(not output['available'] for output in conflict['outputs'].values())


def test_duplicate_names_never_replace_exact_recording_identity(api_cases):
    matches = [c['roles']['Va'] for c in api_cases['duplicate-recordings']['response'] if c['display_name'] == 'KPDN1']
    assert len(matches) == 2
    assert len({r['channel_label'] for r in matches}) == 1
    assert len({r['channel_ref']['source_id'] for r in matches}) == 2
    assert {r['channel_ref']['channel_name'] for r in matches} == {'KPDN1_VR'}
    assert api_cases['foreign-workspace']['response'] == []
    # Exact refs for every context were already compared to that workspace's
    # evaluated domain objects, not to names or a global reference lookup.


def test_ambiguity_and_unknown_phase_do_not_pick_candidate_refs(api_cases):
    ambiguous = next(c for c in api_cases['ambiguous']['response'] if c['status'] == 'ambiguous')
    assert ambiguous['roles']['Va']['status'] == 'ambiguous'
    assert ambiguous['roles']['Va']['channel_ref'] is None
    unknown = next(c for c in api_cases['unknown-phase']['response'] if c['roles']['Va']['status'] == 'phase_identity_missing')
    assert unknown['roles']['Va']['channel_ref'] is None
    empty = next(c for c in api_cases['empty-context']['response'] if c['display_name'] == 'Empty fixture context')
    assert all(r['status'] == 'missing' and r['channel_ref'] is None for r in empty['roles'].values())
