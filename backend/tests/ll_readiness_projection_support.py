"""Real TestClient fixtures for the bounded L-L readiness projection checkpoint.

Imported COMTRADE data and supported context/calculation/NF APIs only. Stable UUIDs
make separate baseline/candidate executions comparable without replacing responses.
All mutations belong to isolated disposable TestClient applications, never owner data.
"""
from __future__ import annotations

from contextlib import ExitStack
from dataclasses import asdict
from hashlib import sha256
from itertools import count
import json
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

import numpy as np
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import line_to_line_voltage_service as ll
from app.services import phasor_analysis_service as phasor

FIXTURES = Path(__file__).parent / 'fixtures' / 'comtrade'
SCENARIOS = ('multibay', 'abc', 'duplicate-recordings', 'unknown-phase',
             'ambiguous', 'calculated', 'calculated-rms', 'calculated-stale',
             'frequency-conflict', 'empty-context', 'foreign-workspace')


def _json_default(value):
    if isinstance(value, np.ndarray):
        return value.tolist()
    if hasattr(value, 'isoformat'):
        return value.isoformat()
    raise TypeError(type(value).__name__)


def _fingerprint(app, ws):
    sources = {active.metadata.source_id: sha256(
        active.record.waveform_data.to_numpy().tobytes()).hexdigest()
        for active in app.state.workspace_registry.list_for_workspace(ws)}
    definitions = [asdict(c) for c in app.state.calculated_channel_registry.list_for_workspace(ws)]
    contexts = [asdict(c) for c in app.state.engineering_context_registry.list_for_workspace(ws)]
    return {'source_samples': sources,
            'saved_definitions': sha256(json.dumps(definitions, default=_json_default,
                sort_keys=True).encode()).hexdigest(),
            'context_membership': sha256(json.dumps(contexts, default=_json_default,
                sort_keys=True).encode()).hexdigest()}


def _upload(client, ws, stem):
    result = client.post(f'/api/v1/workspaces/{ws}/sources', files={
        'cfg_file': (stem + '.cfg', (FIXTURES / (stem + '.cfg')).read_bytes()),
        'dat_file': (stem + '.dat', (FIXTURES / (stem + '.dat')).read_bytes()),
    })
    assert result.status_code == 201, result.text
    return result.json()['source_id']


def _contexts(client, ws):
    result = client.get(f'/api/v1/workspaces/{ws}/engineering-contexts')
    assert result.status_code == 200
    return result.json()


def _context_for(client, ws, name, source):
    return next(c for c in _contexts(client, ws) if c['display_name'] == name
                and any(m['channel_ref']['source_id'] == source for m in c['members']))


def _phase(client, ws, context, channel, phase):
    member = next(m for m in context['members'] if m['channel_ref']['channel_name'] == channel)
    result = client.patch(f"/api/v1/workspaces/{ws}/engineering-contexts/{context['id']}/member-phase",
        json={'channel_ref': member['channel_ref'], 'phase': phase})
    assert result.status_code == 200, result.text


def _calculate(client, ws, source, operation):
    result = client.post(f'/api/v1/workspaces/{ws}/calculated-channels', json={
        'name': 'Projection ' + operation, 'operation': operation,
        'inputs': [{'kind': 'source', 'source_id': source, 'channel_name': 'ALPHA1_VA'}],
        'parameters': {'nominal_frequency_hz': 50, 'nominal_frequency_basis': 'recording'}
            if operation == 'rms' else {},
    })
    assert result.status_code == 201, result.text
    return result.json()['id']


def _replace_a(client, ws, context_id, calc):
    context = next(c for c in _contexts(client, ws) if c['id'] == context_id)
    for member in context['members']:
        if member['phase'] == 'A' and (member['channel_ref']['kind'] == 'calculated'
                or member['channel_ref']['channel_name'] == 'ALPHA1_VA'):
            member['channel_ref'] = {'kind': 'calculated', 'calculated_channel_id': calc}
    result = client.patch(f'/api/v1/workspaces/{ws}/engineering-contexts/{context_id}',
        json={'members': context['members']})
    assert result.status_code == 200, result.text


def capture_all(storage: Path):
    """Actual API response + same-evaluation domain identity and call counts.

    No response mocking, no second readiness evaluation to recover references.
    UUID stabilization is test infrastructure; samples and resolution are real.
    """
    storage.mkdir(parents=True, exist_ok=True)
    settings = Settings(environment='development', storage_type='local',
        storage_path=str(storage), cors_origins=('http://localhost:8101',),
        database_url=None, max_event_upload_size_mb=100, git_sha='local',
        version='local', nominal_frequency_manual_override_enabled=True)
    ids = count(1)
    next_uuid = lambda: UUID(int=next(ids), version=4)
    captured = {}
    with ExitStack() as stack:
        for target in ['app.services.import_service.uuid.uuid4',
                       'app.services.engineering_context_service.uuid4',
                       'app.services.calculated_channel_service.uuid4']:
            stack.enter_context(patch(target, side_effect=next_uuid))
        app = create_app(settings)
        client = stack.enter_context(TestClient(app))

        def record(name, ws):
            evaluated = []
            original = ll.check_line_to_line_readiness

            def observe(**kwargs):
                value = original(**kwargs)
                evaluated.append(value)
                return value

            before = _fingerprint(app, ws)
            with patch.object(ll, 'check_line_to_line_readiness', side_effect=observe) as readiness, \
                 patch.object(ll, 'check_phasor_diagram_readiness', wraps=ll.check_phasor_diagram_readiness) as preflight, \
                 patch.object(phasor, 'resolve_analysis_inputs', wraps=phasor.resolve_analysis_inputs) as resolution, \
                 patch.object(phasor, '_fetch_role_candidate', wraps=phasor._fetch_role_candidate) as fetch:
                response = client.get(f'/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage/readiness')
            assert response.status_code == 200, response.text
            after = _fingerprint(app, ws)
            assert before == after, 'Readiness must not mutate samples/definitions/membership'
            captured[name] = {'workspace': ws, 'response': response.json(),
                'wire_bytes': len(response.content), 'counts': {
                    'readiness': readiness.call_count, 'phasor_preflight': preflight.call_count,
                    'role_resolution': resolution.call_count, 'candidate_fetch': fetch.call_count},
                'domain': {c.engineering_context_id: {key: {
                    'status': role.status, 'message': role.message,
                    'channel_ref': asdict(role.channel_ref) if role.channel_ref is not None else None}
                    for key, role in c.roles.items()} for c in evaluated},
                'before': before, 'after': after}

        main, abc, mixed = 'projection-main', 'projection-abc', 'projection-mixed'
        source = _upload(client, main, 'line_to_line_multibay')
        record('multibay', main)
        abc_source = _upload(client, abc, 'phasor_smoke_three_phase')
        abc_context = _context_for(client, abc, 'ALPHA1', abc_source)
        record('abc', abc)
        _upload(client, main, 'line_to_line_multibay')
        record('duplicate-recordings', main)
        partial = _context_for(client, main, 'KPDN2', source)
        _phase(client, main, partial, 'KPDN2_VR', 'unknown')
        record('unknown-phase', main)
        complete = _context_for(client, main, 'KPDN1', source)
        _phase(client, main, complete, 'KPDN1_VY', 'A')
        record('ambiguous', main)
        reverse = _calculate(client, abc, abc_source, 'reverse_polarity')
        _replace_a(client, abc, abc_context['id'], reverse)
        record('calculated', abc)
        rms = _calculate(client, abc, abc_source, 'rms')
        _replace_a(client, abc, abc_context['id'], rms)
        record('calculated-rms', abc)
        result = client.put(f'/api/v1/workspaces/{abc}/sources/{abc_source}/nominal-frequency',
            json={'mode': 'manual', 'value_hz': 60})
        assert result.status_code == 200, result.text
        record('calculated-stale', abc)

        a = _upload(client, mixed, 'phasor_smoke_three_phase')
        b = _upload(client, mixed, 'phasor_smoke_three_phase')
        for context in _contexts(client, mixed):
            assert client.delete(f"/api/v1/workspaces/{mixed}/engineering-contexts/{context['id']}").status_code == 204
        result = client.post(f'/api/v1/workspaces/{mixed}/engineering-contexts', json={
            'display_name': 'Mixed frequency', 'members': [
                {'channel_ref': {'kind': 'source', 'source_id': sid, 'channel_name': name}, 'phase': phase}
                for sid, name, phase in [(a, 'ALPHA1_VA', 'A'), (b, 'ALPHA1_VB', 'B'), (b, 'ALPHA1_VC', 'C')]]})
        assert result.status_code == 201, result.text
        assert client.put(f'/api/v1/workspaces/{mixed}/sources/{b}/nominal-frequency',
            json={'mode': 'manual', 'value_hz': 60}).status_code == 200
        record('frequency-conflict', mixed)
        assert client.post(f'/api/v1/workspaces/{abc}/engineering-contexts',
            json={'display_name': 'Empty fixture context', 'members': []}).status_code == 201
        record('empty-context', abc)
        record('foreign-workspace', 'projection-unrelated')
        openapi = client.get('/openapi.json')
        assert openapi.status_code == 200
        captured['openapi'] = openapi.json()
    assert set(captured) == set(SCENARIOS) | {'openapi'}
    return captured
