"""C3 + 2C Stage 2: static guards for the redesigned editor's Settings, Result, centralized findings and preflight client.

The browser specs prove behaviour; these pin the architecture the owner approved:

* the presenters own no draft and make no request; only the preflight client talks to the backend, and it never retries;
* no engineering policy is duplicated in JavaScript (the waveform-form policy, eligibility and acknowledgement rules are the backend's);
* the parameter wire values are the existing backend contracts (nothing is invented);
* RMS Waveform Display (a view) is never read, so it cannot change eligibility;
* the acknowledgement wording is keyed by the backend's own acknowledgement ids;
* new globals cannot collide with an element id (a named-element global silently shadows `window.<id>`).
"""

from __future__ import annotations

import re
from pathlib import Path

from app.domain.calculated_channel import ALL_NULL_POLICIES, ROCOF_ALL_METHODS, ROCOF_WINDOWS_MS
from app.domain.missing_data_estimation import ALL_ESTIMATION_METHODS
from app.services.calculated_channel_service import VALIDATION_CHECKS

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
NEW_JS = ["settings", "result", "findings", "validation"]


def read(name: str) -> str:
    return (FRONTEND / name).read_text(encoding="utf-8").replace("\r\n", "\n")


SOURCES = {n: read(f"calculated-channels-editor-{n}.js") for n in NEW_JS}
OWNER = read("calculated-channels-editor.js")
CSS = read("calculated-channels-editor-validation.css")
INDEX = read("index.html")
ALL_NEW = "\n".join(SOURCES.values())


def test_only_the_preflight_client_talks_to_the_backend():
    assert "fetch(" in SOURCES["validation"] and "/calculated-channels/preflight" in SOURCES["validation"]
    for name in ("settings", "result", "findings"):
        assert "fetch(" not in SOURCES[name] and "XMLHttpRequest" not in SOURCES[name], name
    assert "fetch(" not in OWNER.split("// ---- C3 + 2C Stage 2")[1].split("configure.addEventListener")[0]


def test_the_preflight_client_protects_against_stale_replies_and_never_retries():
    source = SOURCES["validation"]
    for token in ("AbortController", "request_generation", "workspace_epoch", "edit_version", "session_id", "discarded"):
        assert token in source, token
    assert "setInterval" not in source and "localStorage" not in source
    # One send site (inside the staged trigger), no retry on failure.
    assert source.count("send(session.sessionId, request, depth)") == 1
    failure = source.split("// No automatic retry")[1].split("return;")[0]
    assert "send(" not in failure and "trigger(" not in failure
    # D-5: samples depth only follows a metadata reply that has deferred checks and nothing left to fix, once per key.
    assert "depth === 'metadata' && !blockers && !incomplete && payload.deferred_checks.length" in source


def test_presentation_only_events_never_reach_the_preflight():
    # Catalogue events re-ask only through the evidence fingerprint; the fingerprint excludes aliases and every presentation field.
    block = OWNER.split("function evidenceOf(session)")[1].split("const validation =")[0]
    for allowed in ("signal.unit", "engineeringType", "calibration_status", "calibration_provenance_status", "frequency_staleness", "timing_status"):
        assert allowed in block, allowed
    for forbidden in ("alias", "displayName", "search", "filter", "theme", "width", "height", "selected", "focus"):
        assert forbidden not in block, forbidden


def test_no_engineering_policy_is_duplicated_in_the_frontend():
    for forbidden in ("waveform_form", "form_requires_detector", "classify_input_form", "likely_instantaneous", "invalid_power_input_waveform_form",
                      "RMS_OR_MAGNITUDE", "input_form_looks_rms"):
        assert forbidden not in ALL_NEW and forbidden not in OWNER, forbidden
    # The only eligibility-looking decision is the backend's own classification being honoured (DEC-190 follow-up).
    assert "detail?.status === 'not_frequency'" in SOURCES["findings"]


def test_displaying_a_channel_as_rms_is_never_read_by_the_editor():
    for source in list(SOURCES.values()) + [OWNER]:
        assert not re.search(r"value_representation|rmsDisplay|wwRmsDisplay|rms_display|displayMode", source)


def test_acknowledgement_wording_is_keyed_by_the_backends_own_acknowledgement_ids():
    backend_ids = {check.acknowledgement[0] for check in VALIDATION_CHECKS if check.acknowledgement is not None}
    block = SOURCES["findings"].split("const ACKNOWLEDGEMENTS = {")[1].split("};")[0]
    frontend_ids = set(re.findall(r"^\s+(\w+): \{ title:", block, flags=re.M))
    assert frontend_ids == backend_ids
    locations = SOURCES["findings"].split("const PARAMETER_LOCATIONS = {")[1].split("};")[0]
    check_ids = {check.id for check in VALIDATION_CHECKS}
    assert set(re.findall(r"(\w+): '", locations)) <= check_ids


def test_user_facing_text_has_no_reason_codes_or_api_flag_names():
    for forbidden in ("phase_pairing_confirmed", "voltage_reference_confirmed", "Pass ", "=True", "invalid_", "_required'"):
        text = "\n".join(re.findall(r"'([^'\n]{12,})'", SOURCES["findings"]))
        assert forbidden not in text, forbidden
    assert "&nbsp;" not in ALL_NEW


def test_parameter_wire_values_are_the_existing_backend_contracts():
    def keys(constant: str) -> set[str]:
        block = INDEX.split(f"const {constant} = {{")[1].split("};")[0]
        return set(re.findall(r"^\s+(\w+): \{", block, flags=re.M))
    assert keys("WW_CC_NULL_POLICIES") == set(ALL_NULL_POLICIES)
    assert keys("WW_CC_ROCOF_METHODS") == set(ROCOF_ALL_METHODS)
    # The backend also accepts a "pchip" estimation method that neither the legacy builder nor the Stage 1 inventory offers: the
    # editor offers exactly the four approved methods, never one that is merely accepted (nothing is invented).
    assert keys("WW_CC_ESTIMATION_METHODS") == set(ALL_ESTIMATION_METHODS) - {"pchip"}
    windows = re.search(r"const WW_CC_ROCOF_WINDOWS_MS = \[([^\]]*)\]", INDEX).group(1)
    assert [int(x) for x in windows.split(",")] == list(ROCOF_WINDOWS_MS)
    settings = SOURCES["settings"]
    assert "alignment: 'centered'" in settings and "max_gap_unit = 'samples'" in settings and "nominal_frequency_basis" in settings
    # No parameter is defaulted beyond the legacy builder's: the multiplication constant has none, RMS frequency has none when unusable.
    assert "constant: ''" in settings and "needsChoice: true" in settings


def test_new_globals_cannot_collide_with_an_element_id():
    ids = set(re.findall(r'\bid="([^"]+)"', INDEX))
    for path in FRONTEND.glob("calculated-channels-*.js"):
        for name in re.findall(r"window\.(\w+)\s*=", path.read_text(encoding="utf-8")):
            assert name not in ids, f"{path.name}: window.{name} is shadowed by an element id"


def test_scripts_load_before_the_draft_owner_and_the_stylesheet_is_linked():
    order = re.findall(r'<script src="(calculated-channels-editor[^"]*)"', INDEX)
    owner = order.index("calculated-channels-editor.js")
    for n in NEW_JS:
        assert order.index(f"calculated-channels-editor-{n}.js") < owner, n
    assert '<link rel="stylesheet" href="calculated-channels-editor-validation.css">' in INDEX


def test_layout_b_markup_has_one_status_and_a_single_findings_area():
    assert INDEX.count('id="wwCcValidationChip"') == 1 and INDEX.count('id="wwCcFindings"') == 1
    # No inline validation boxes beside individual inputs: findings render only into the one list.
    for source in (read("calculated-channels-editor-operands.js"), read("calculated-channels-editor-power.js")):
        assert "wwCcFindings" not in source and "wwCcValidationChip" not in source
    order = [INDEX.index(i) for i in ('id="wwCcOperandEditor"', 'id="wwCcSettings"', 'id="wwCcResult"', 'id="wwCcFindings"')]
    assert order == sorted(order)                                 # Inputs, Settings, Result, Findings
    assert "Engineering validation pending" not in read("calculated-channels-editor-operands.js")


def test_stylesheet_uses_theme_tokens_and_no_component_subscript_rules():
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b", CSS)
    assert not re.search(r"(^|[\s,>])sub\b", CSS) and "ww-electrical" not in CSS
    for token in ("--panel-border", "--error", "--warn", "--ok", "--text-dim"):
        assert f"var({token}" in CSS


def test_formulas_use_the_shared_rich_label_unit_and_operation_text_spacing():
    source = SOURCES["result"]
    assert "wwRichLabelHtml(" in source and "role=" not in source
    assert not re.search(r"\b(RMS|df/dt|Re|Im)\(", source)       # readable operation text keeps a space before "(" (AGENTS rule 2)
    assert not re.search(r"\b[VI]_[A-Z0-9]+\b", ALL_NEW)           # no literal underscore notation
