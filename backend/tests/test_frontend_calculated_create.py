"""Slice 2F: static guards for Create and Save from the redesigned editor.

The differential, lifecycle and browser specs prove behaviour; these pin the architecture the owner approved:

* creation goes through the SAME Create (`create_calculated_channel`, `create_line_to_line_voltage_channels`) behind a gate that re-validates, checks the
  reviewed digests and derives every acknowledgement flag from acknowledged findings: no second evaluator, no registry write of its own, no client flags;
* the legacy routes and the legacy builder's behaviour are unchanged (the suggested-name rule is shared, not forked);
* the creation presenter never calculates, validates or classifies and posts only to the two reviewed-create routes; the name and the display preference are
  presentation (never part of the preview key);
* the footer, stylesheet and script are wired exactly once (Dockerfile packaging is guarded by test_frontend_packaging.py).
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
APP = ROOT / "backend" / "app"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def strip_js_comments(source: str) -> str:
    return re.sub(r"^\s*//.*$", "", source, flags=re.MULTILINE)


def strip_py_comments(source: str) -> str:
    source = re.sub(r'"""[\s\S]*?"""', "", source)
    return re.sub(r"^\s*#.*$", "", source, flags=re.MULTILINE)


PRESENTER = strip_js_comments(read(FRONTEND / "calculated-channels-editor-create.js"))
PREVIEW = strip_js_comments(read(FRONTEND / "calculated-channels-editor-preview.js"))
INPUTS = strip_js_comments(read(FRONTEND / "calculated-channels-editor-inputs.js"))
OWNER = read(FRONTEND / "calculated-channels-editor.js")
NAVIGATOR = read(FRONTEND / "calculated-channels-navigator.js")
INDEX = read(FRONTEND / "index.html")
SERVICE = strip_py_comments(read(APP / "services" / "calculated_creation_service.py"))
SCHEMA = read(APP / "schemas" / "calculated_channel_creation.py")
API = read(APP / "api" / "v1" / "calculated_channels.py")
PREVIEW_SERVICE = strip_py_comments(read(APP / "services" / "calculated_preview_service.py"))


# ---- backend: one authority ----------------------------------------------------------------------------------------------------------
def test_the_gate_calls_the_existing_creates_and_owns_no_evaluation_or_registration():
    assert "create_calculated_channel(" in SERVICE and "create_line_to_line_voltage_channels(" in SERVICE
    for forbidden in (".add(", ".remove(", "per_unit_registry.set", "evaluate_", "build_calculated_channel", "build_line_to_line_voltage_channels", "np.", "numpy",
                      "open(", "pickle", "cache", "lru_cache", "override=True", "voltage_reference_confirmed=True", "phase_pairing_confirmed=True"):
        assert forbidden not in SERVICE, forbidden


def test_every_acknowledgement_flag_comes_from_an_acknowledged_finding_through_the_shared_gate():
    assert "from app.services.calculated_preview_service import acknowledged_flags, require_ready" in SERVICE
    assert "acknowledged_flags(validated)" in SERVICE and "require_ready(validated, CreationNotReadyError" in SERVICE
    assert "def acknowledged_flags" in PREVIEW_SERVICE and "def require_ready" in PREVIEW_SERVICE
    # the preflight is asked WITHOUT a name (create_calculated_channel owns every naming rule) and always at the samples depth
    assert "name=None" in SERVICE and "DEPTH_SAMPLES" in SERVICE
    # both digests must match the reviewed ones; a mismatch is a typed refusal that creates nothing
    assert "expected_configuration_digest != validated.configuration_digest" in SERVICE and "CreationConfigurationChangedError" in SERVICE


def test_creation_is_serialised_per_workspace_so_one_name_cannot_be_created_twice():
    # Four `with _workspace_lock(workspace_id)` sites: the two reviewed Create helpers (generic, Line-to-Line) each take the lock, and
    # the H1 identity-aware replay helpers (`replay_or_create_reviewed`, `replay_or_create_reviewed_line_to_line`) take the same lock
    # BEFORE the identity check, so a stored attempt is seen by every subsequent request before it decides to create.
    assert "_workspace_lock(workspace_id)" in SERVICE and SERVICE.count("with _workspace_lock(workspace_id)") == 4


def test_the_request_schemas_accept_no_acknowledgement_booleans_and_require_the_reviewed_digests():
    assert SCHEMA.count('model_config = ConfigDict(extra="forbid")') == 2
    request = SCHEMA[SCHEMA.index("class CalculatedChannelCreateReviewedRequest"):SCHEMA.index("class LineToLineCreateReviewedRequest")]
    for forbidden in ("override", "voltage_reference_confirmed", "phase_pairing_confirmed"):
        assert forbidden not in strip_py_comments(request), forbidden
    assert "expected_configuration_digest: str\n" in request and "expected_evidence_digest: str\n" in request and "name: str\n" in request


def test_the_two_new_routes_are_wired_and_the_legacy_create_routes_are_unchanged():
    assert '@router.post("/create-reviewed"' in API and '@router.post("/line-to-line-voltage/create-reviewed"' in API
    legacy = API[API.index('@router.post("", status_code=status.HTTP_201_CREATED'):API.index('@router.get("/line-to-line-voltage/readiness"')]
    assert "create_calculated_channel(" in legacy and "override=body.override" in legacy and "reviewed" not in legacy
    assert '"creation_not_ready": status.HTTP_400_BAD_REQUEST' in API and '"creation_configuration_changed": status.HTTP_409_CONFLICT' in API
    for route in ("create_reviewed_channel", "create_reviewed_line_to_line_channels"):
        body = API[API.index("def " + route):]
        body = body[:body.index("@router.post(", 10)] if "@router.post(" in body[10:] else body
        for forbidden in ("evaluate_", "calc_registry.add", "extract_calculated_waveform_range"):
            assert forbidden not in body, (route, forbidden)


def test_acknowledgement_provenance_is_the_existing_schema_only():
    """Three-phase confirmations are persisted by Create in `parameters`; RMS/ROCOF overrides are not stored anywhere and this slice adds no field for them
    (a bounded proposal is recorded instead of an unapproved schema change)."""
    service = read(APP / "services" / "calculated_channel_service.py")
    assert '"voltage_reference_confirmed": voltage_reference_confirmed' in service and '"phase_pairing_confirmed": phase_pairing_confirmed' in service
    domain = read(APP / "domain" / "calculated_channel.py")
    # H1: `creation_request_identity` is the single authorised request-fingerprint field on `CalculatedChannel`; no other
    # `creation_request_*` field is defined (pin the name exactly rather than forbidding the whole prefix).
    import re
    other_request_fields = [m for m in re.findall(r"\bcreation_request_[A-Za-z_]+", domain) if m != "creation_request_identity"]
    assert other_request_fields == [], other_request_fields
    assert "acknowledg" not in domain.lower().split("class calculatedchannel")[1].split("def evaluate_reverse_polarity")[0]


# ---- frontend: the creation presenter ------------------------------------------------------------------------------------------------
def test_the_presenter_posts_only_to_the_reviewed_create_routes_and_never_calculates_or_validates():
    assert "'/api/v1/workspaces/'" in PRESENTER and "'/calculated-channels' + spec.createPath" in PRESENTER
    assert "createPath: '/create-reviewed'" in OWNER and "createPath: '/line-to-line-voltage/create-reviewed'" in OWNER
    for forbidden in ("DELETE", "PUT", "PATCH", "/preflight", "/preview", "/waveform", "override", "voltage_reference_confirmed", "phase_pairing_confirmed", "interpolat",
                      "resample", "decimat", "normali", "classify", "Plotly", "wwFetchWaveformRange", "wwAddSelectedChannels", "wwCcPlotCalculatedChannels", "ww.panels",
                      "ww.displayed", "localStorage", "sessionStorage"):
        assert forbidden not in PRESENTER, forbidden
    assert "wwCalculatedChannelsUpsert(channels)" in PRESENTER         # the shared mirror is the only place a created channel is registered


def test_creation_requires_the_current_preview_and_the_name_and_display_preference_are_not_part_of_the_key():
    assert "preview.state === 'ready' && preview.current?.key === spec.key" in PRESENTER
    describe = strip_js_comments(OWNER[OWNER.index("function describePreview"):OWNER.index("function suggestedName")]) if "function suggestedName" in OWNER else ""
    assert describe, "describePreview not found before the creation block"
    for presentation in ("suggested", "Name", "nameEdited", "showPreference", "wwCcEditorCreate"):
        assert presentation not in describe, presentation
    assert "creator.busy" in OWNER and "inflight" in PRESENTER


def test_an_unknown_outcome_is_reconciled_against_the_authoritative_list_never_blindly_retried():
    # 2G: the request's own result is recognised by its creation-attempt identity, never by a name another request could also have created
    assert "listChannels(" in PRESENTER and "c.creation_attempt_id === attempt.id" in PRESENTER
    assert "attempt.names.includes(c.name)" not in PRESENTER and "attempt.before" not in PRESENTER
    assert "state = 'unknown'" in PRESENTER and "'Check again'" in PRESENTER
    assert "get locked()" in PRESENTER and "!creator.locked" in OWNER                  # the draft cannot change while the outcome is unknown


def test_a_display_failure_is_reported_separately_and_never_repeats_creation():
    finish = OWNER[OWNER.index("async function finishCreated"):OWNER.index("creator = wwCcCreateCreator")]
    assert "wwCcPlotCalculatedChannels(channels)" in finish and "could not be added to the Waveform" in finish
    assert "fetch(" not in finish and "create-reviewed" not in finish and "creator.start" not in finish


def test_the_navigator_exposes_one_narrow_selection_command():
    assert "select(id) { if (typeof id === 'string' && ww.calculatedChannels.has(id)) select(id); }" in NAVIGATOR


def test_the_footer_stylesheet_and_script_are_wired_exactly_once():
    assert INDEX.count('<link rel="stylesheet" href="calculated-channels-editor-create.css">') == 1
    assert INDEX.count('<script src="calculated-channels-editor-create.js"></script>') == 1
    assert INDEX.index("calculated-channels-editor-preview.js") < INDEX.index("calculated-channels-editor-create.js") < INDEX.index('<script src="calculated-channels-editor.js">')
    for id_ in ("wwCcEditorCreate", "wwCcEditorCreateNames", "wwCcEditorCreateShow", "wwCcEditorFooterNote", "wwCcEditorCreateRun", "wwCcFoundationNotice"):
        assert INDEX.count('id="%s"' % id_) == 1, id_
    assert "Create is not available yet" not in INDEX


def test_the_suggested_name_rule_is_one_shared_pure_helper():
    assert INDEX.count("function wwCcSuggestedNameFor(") == 1
    start = INDEX.index("function wwCcSuggestedNameFor(")
    helper = INDEX[start:INDEX.index("\n        function ", start + 10)]
    assert "wwCcBuilder" not in helper                                     # a pure function: no global builder state
    assert "OWNER" not in helper and "suggestedName(session)" in OWNER and "wwCcSuggestedNameFor(session.operationId" in OWNER


# ---- frontend: the linked navigation and the display span ---------------------------------------------------------------------------
def test_linked_navigation_is_one_owner_coordinator_and_neither_presenter_calls_the_other():
    assert "inputWaveforms.onViewChange(" in OWNER and "preview.onViewChange(" in OWNER
    assert "preview.groupKey !== null && preview.groupKey === groupKey" in OWNER
    assert "wwCcCreatePreview" not in INPUTS and "wwCcCreateInputWaveforms" not in PREVIEW
    assert "inputWaveforms" not in PREVIEW.replace("Input Waveforms", "") and "wwCcDraftWorkspace" not in PREVIEW and "wwCcDraftWorkspace" not in INPUTS
    # a linked change is applied but never reported back, so nothing bounces
    set_view = PREVIEW[PREVIEW.index("function setView(range)"):PREVIEW.index("const sizer = new ResizeObserver")]
    assert "viewListener" not in set_view
    inputs_set = INPUTS[INPUTS.index("function setView(groupKey, range)"):INPUTS.index("function teardownPane")]
    assert "viewListener" not in inputs_set


def test_the_minimum_visual_span_is_display_only_and_always_contains_the_data():
    assert PREVIEW.count("const MIN_VISUAL_SPAN = Object.freeze(") == 1
    rule = PREVIEW[PREVIEW.index("function displayRange(low, high)"):PREVIEW.index("window.wwCcCreatePreview = (")]
    assert "Math.min(mid - minimum / 2, low)" in rule and "Math.max(mid + minimum / 2, high)" in rule
    for forbidden in ("Math.round", "toFixed", "toPrecision", ".map(", ".filter(", "wf.values", "waveform.values ="):
        assert forbidden not in rule, forbidden
    # plotted y is the response's own array
    assert "y: wf.values" in PREVIEW
