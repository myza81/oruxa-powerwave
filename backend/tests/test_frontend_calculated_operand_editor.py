"""C1 boundary contracts; behavioral editing/lifecycle tests live in the browser."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
OWNER = (ROOT / "frontend/calculated-channels-editor.js").read_text(encoding="utf-8")
PRESENTATION = (ROOT / "frontend/calculated-channels-editor-operands.js").read_text(encoding="utf-8")
CSS = (ROOT / "frontend/calculated-channels-editor-operands.css").read_text(encoding="utf-8")
HTML = (ROOT / "frontend/index.html").read_text(encoding="utf-8")


def test_isolated_editing_never_requests_or_registers_results():
    for source in (OWNER, PRESENTATION):
        assert not re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(", source)
        assert "wwCcBuilder" not in source
        assert "wwCalculatedChannelsUpsert" not in source
        assert "Plotly" not in source
        assert not re.search(r"override\s*[:=]\s*true", source)


def test_navigation_decision_precedes_visibility_mutation():
    start = HTML.index("function shellSetCurrentPage(page)")
    hook = HTML.index("wwCcDraftWorkspace?.requestNavigation?", start)
    assert hook < HTML.index("shell.currentPage = page", start)
    assert hook < HTML.index('document.getElementById("pageCalculatedChannels").hidden', start)


def test_presentation_uses_catalogue_and_shared_label_authorities():
    assert "wwSignalCatalogueGet(key)" in PRESENTATION
    # The selected name now uses the shared name helper directly; the action
    # verb is plain accessibility text rather than composed visible rich text.
    assert "wwRichLabelHtml(" in HTML
    assert "wwChannelDisplayNameHtml(" in PRESENTATION
    assert "wwCalculatedChannelNameHtml(" in PRESENTATION
    assert "wwCcCandidateFromKey(" not in PRESENTATION
    assert not re.search(r"\.split\([^\n]*(?:raw:|calculated:)", PRESENTATION)


def test_known_blockers_use_actual_dto_enums_without_a_verified_only_policy():
    for token in ("'stale'", "'incompatible'", "'blocked_invalid'", "'blocked_structural'", "calibration_status === 'invalid'"):
        assert token in PRESENTATION
    assert not re.search(r"(?:!==|!=)\s*['\"](?:verified|all_verified)['\"]", PRESENTATION)
    assert "per_unit" not in PRESENTATION
    assert "timebases_aligned" not in PRESENTATION
    assert "parse_engineering_unit" not in PRESENTATION


def test_operand_styles_cannot_modify_shared_typography_or_sizing_policy():
    for selector in re.findall(r"([^{}]+)\{", CSS):
        selector = re.sub(r"/\*.*?\*/", "", selector, flags=re.S).strip()
        assert selector.startswith(".ww-cc-operand") or selector == '.ww-cc-editor-grid[data-stacked="true"] .ww-cc-operand-list', selector
    assert "font-size:" not in CSS
    assert "font-family:" not in CSS
    assert "400px" not in CSS and "260px" not in CSS and "200px" not in CSS


def test_no_formula_parameter_or_waveform_surface_in_operand_markup():
    # C2-C is a separate context presenter, not part of the operand surface.
    block = HTML.split('id="wwCcOperandEditor"', 1)[1].split('id="wwCcContextEditor"', 1)[0]
    assert "<input" not in block and "<select" not in block and "<canvas" not in block
    assert "wwCcOperandAssign" in block
    assert 'class="ww-rd-info-card' not in block


def test_script_dependency_is_explicit_and_single():
    dependency = '<script src="calculated-channels-editor-operands.js"></script>'
    assert HTML.count(dependency) == 1
    assert HTML.index(dependency) < HTML.index('<script src="calculated-channels-editor.js"></script>')
