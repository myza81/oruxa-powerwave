"""C2-C architectural boundaries; actual behavior/geometry exercised in Chromium."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
SOURCE = (ROOT / 'frontend/calculated-channels-editor-context.js').read_text(encoding='utf-8')
OWNER = (ROOT / 'frontend/calculated-channels-editor.js').read_text(encoding='utf-8')
CSS = (ROOT / 'frontend/calculated-channels-editor-context.css').read_text(encoding='utf-8')


def test_context_transport_is_one_readiness_get_without_engineering_or_mutation_routes():
    assert SOURCE.count('await fetch(') == 1
    assert '/calculated-channels/line-to-line-voltage/readiness' in SOURCE
    for forbidden in ('/vi-pairs', '/input-resolution', 'wwAnalysisBootstrap', 'method:',
                      'Plotly', 'XMLHttpRequest', 'wwCalculatedChannelsUpsert', 'setInterval('):
        assert forbidden not in SOURCE


def test_context_uses_shared_identity_output_notation_and_provenance_authorities():
    for authority in ('wwCcPowerRefKey', 'WW_CC_LL_OUTPUTS', 'WW_CC_LL_PAIR_ROLES',
                      'wwRoleLabelHtml', 'wwRoleLabelText', 'wwLineToLinePairText',
                      'inputs.resolve', 'inputs.describe', 'wwCcNavigator.provenance'):
        assert authority in SOURCE
    assert 'wwCcCandidateFromKey' not in SOURCE
    assert not re.search(r'parse(?:Phase|Unit)|Math\.(?:sin|cos|sqrt)', SOURCE)


def test_context_preserves_one_owner_and_dedicated_intent_contract():
    assert 'serializeContextIntent' in OWNER and 'inspectContextInputs' in OWNER
    assert "if (isContext(active)) return null" in OWNER
    assert 'engineering_context_id: active.context.engineeringContextId' in OWNER
    assert 'editVersion: draft.editVersion + (edited ? 1 : 0)' in OWNER
    assert 'context.offer' in OWNER and 'evidenceGeneration' in OWNER
    assert 'Object.freeze' in OWNER and 'Object.freeze' in SOURCE


def test_context_styles_do_not_change_shared_type_or_accepted_geometry():
    for selector in re.findall(r'([^{}]+)\{', CSS):
        selector = re.sub(r'/\*.*?\*/', '', selector, flags=re.S).strip()
        assert selector.startswith('.ww-cc-'), selector
    for forbidden in ('font-size:', 'font-family:', 'font-weight:', 'min-height:',
                      '260px', '200px', '400px', '.ww-rd-sort {'):
        assert forbidden not in CSS


def test_context_subscriptions_are_fixed_and_requests_are_guarded():
    assert SOURCE.count('wwAnalysisRegisterContextConsumer(') == 1
    assert 'wwSignalCatalogueSubscribe(' not in SOURCE
    for guard in ('AbortController', 'proof.generation === generation', 'proof.sessionId === s.sessionId',
                  'proof.workspaceId === currentWorkspaceId()', 'proof.epoch === ww.epoch',
                  'proof.timing === wwTimingCatalogueGeneration', 'queueMicrotask'):
        assert guard in SOURCE
    assert SOURCE.count('if (!valid(proof)) return') >= 2
