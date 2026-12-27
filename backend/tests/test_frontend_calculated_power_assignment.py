"""C2-A engineering/API boundaries; actual state/race/geometry checks are browser tests."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
POWER = (ROOT / "frontend/calculated-channels-editor-power.js").read_text(encoding="utf-8")
OWNER = (ROOT / "frontend/calculated-channels-editor.js").read_text(encoding="utf-8")
CSS = (ROOT / "frontend/calculated-channels-editor-power.css").read_text(encoding="utf-8")
HTML = (ROOT / "frontend/index.html").read_text(encoding="utf-8")


def test_only_existing_read_only_discovery_is_requested():
    assert len(re.findall(r"\bfetch\s*\(", POWER)) == 1
    assert "'/vi-pairs'" in POWER
    for source in (POWER, OWNER):
        for prohibited in ("wwCcBuilder", "wwCcPairing.", "wwCalculatedChannelsUpsert(", "Plotly", "parse_engineering_unit", "timebases_aligned", "resolve_phase_display_convention"):
            assert prohibited not in source
        assert not re.search(r"method\s*:\s*['\"](?:POST|PUT|DELETE|PATCH)", source)
        assert not re.search(r"override\s*[:=]\s*true", source)


def test_power_scope_uses_existing_registry_without_context_commands():
    # C2-C adds context support to the common owner; the power presenter remains
    # limited to its own existing power arities and never owns L-L commands.
    assert "WW_CC_OPERATIONS[operationId]?.arity === 'three_phase_power'" in POWER
    assert "['unary', 'multi', 'power', 'three_phase_power', 'context']" in OWNER
    assert "line_to_line_voltage" not in POWER
    assert "const WW_CC_OPERATIONS" not in POWER


def test_power_css_is_scoped_and_preserves_shared_type_and_card_policy():
    for selector in re.findall(r"([^{}]+)\{", CSS):
        selector = re.sub(r"/\*.*?\*/", "", selector, flags=re.S).strip()
        assert selector.startswith((".ww-cc-power", ".ww-cc-operand-editor.ww-cc-power-editor")), selector
    for forbidden in ("font-size:", "font-family:", "min-height:", "--ww-cc-editor-wave-min", "200px", "260px", "400px", "500px"):
        assert forbidden not in CSS


def test_candidate_choices_do_not_duplicate_the_applied_draft_or_legacy_inputs():
    assert "pair.status === 'automatic'" in POWER
    assert "pair.voltage_refs.length === 1 ? '0' : ''" in POWER
    assert "pair.current_refs.length === 1 ? '0' : ''" in POWER
    assert 'Confirm pair' in POWER
    assert "applyPair(s.sessionId, refs, association)" in POWER
    assert "const occurrence = Object.freeze" in OWNER
    assert "return ordered.every(Boolean) ? Object.freeze(ordered.map" in OWNER


def test_dependency_is_loaded_before_owner_and_has_no_new_persisted_gate():
    script = '<script src="calculated-channels-editor-power.js"></script>'
    assert HTML.count(script) == 1
    assert HTML.index(script) < HTML.index('<script src="calculated-channels-editor.js"></script>')
    assert "localStorage" not in POWER and "sessionStorage" not in POWER
    assert "AbortController" in POWER and "request !== generation" in POWER


def test_role_guard_is_one_projection_of_backend_contract_and_not_a_detector():
    operands = (ROOT / "frontend/calculated-channels-editor-operands.js").read_text(encoding="utf-8")
    navigator = (ROOT / "frontend/calculated-channels-editor-navigator.js").read_text(encoding="utf-8")
    service = (ROOT / "backend/app/services/calculated_channel_service.py").read_text(encoding="utf-8")
    assert "v_res.engineering_type not in (VOLTAGE, UNDEFINED)" in service
    assert "i_res.engineering_type not in (CURRENT, UNDEFINED)" in service
    assert "ANALOG_GROUP_ORDER.includes(quantity)" in POWER
    assert "signal?.engineeringType" in POWER
    assert "quantity !== 'Undefined'" in POWER
    assert "engineeringType: d.engineering_type" in operands
    assert "wwCcPowerRoleRestriction(signal, descriptor?.kind)" in operands
    assert "roleRestriction(signal, role, replacingAll) || blocker(signal)" in operands
    assert "operands.candidate(role)" in OWNER
    assert "operands.assignmentReason(signal, roles[index].id, true)" in OWNER
    assert "inputs.assignmentReason(signal, roles()[index].id, true)" in POWER
    assert "inputs.assignmentReason(inputs.resolve(o.channelRef), o.role)" in POWER
    assert "channelSelectionReason(projection.find" in navigator
    assert "operands.resolve(operands.refFor(signal))" in OWNER
    assert "selection.hidden = isPower && (!!session.pairing || power.pickerOpen);" in operands
    assert "classify_channel" not in POWER and "parse_unit" not in POWER


def test_three_phase_owner_checks_exact_set_currency_and_distinct_canonical_refs():
    operands = (ROOT / "frontend/calculated-channels-editor-operands.js").read_text(encoding="utf-8")
    assert "!power.applicationCurrent(sessionId, refs, association)" in OWNER
    assert "association.evidence === evidence(pair)" in POWER
    assert "sourceIds === sourceSignature()" in POWER
    assert "operands.duplicateReason(o.channelRef, o.role, proposed)" in OWNER
    assert "wwCcPowerRefKey(o.channelRef) === wwCcPowerRefKey(ref)" in operands
    assert "pairId: null, status: 'retired'" in POWER
    assert "association.status === 'retired') return" in POWER
    for forbidden in ("voltage_reference_confirmed", "phase_pairing_confirmed", "phase_display", "set_id:"):
        # phase_display may be mentioned as a prohibited synthesis in comments.
        if forbidden == "phase_display":
            assert not re.search(r"phase_display\s*[:=]", POWER)
        else:
            assert forbidden not in OWNER and forbidden not in POWER
