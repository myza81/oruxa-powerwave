"""Final Layer 2 cosmetic and responsive-layout refinements (owner, 2026-12-19): static guards.

The browser spec (calculated-channels-final-cosmetic.spec.js) proves the computed values; these pin the contract that cannot drift silently:

* the stacked 400px minimum is the one stacked policy for all four cards, and the desktop split minimum stays 260px (the layout controller
  reads --ww-cc-editor-wave-min once, so it must never carry the stacked value);
* the validation status is a non-interactive box (no pill radius, no hover/active/pointer styling) and the workflow line never repeats its sentence;
* the shared Recording Details values the owner specified.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"


def read(name: str) -> str:
    return (FRONTEND / name).read_text(encoding="utf-8")


EDITOR_CSS = read("calculated-channels-editor.css")
VALIDATION_CSS = read("calculated-channels-editor-validation.css")
INDEX = read("index.html")


def rule(source: str, selector: str) -> str:
    match = re.search(re.escape(selector) + r"\s*\{([^}]*)\}", source)
    assert match, selector
    return match.group(1)


def test_stacked_cards_share_one_400px_minimum_and_desktop_minimum_is_untouched():
    assert "min-height: 400px" in rule(EDITOR_CSS, '.ww-cc-editor-grid[data-stacked="true"] > .ww-cc-editor-card')
    inspection = rule(EDITOR_CSS, '.ww-cc-editor-grid[data-stacked="true"] > .ww-cc-editor-inspection')
    assert "grid-template-rows: 400px 400px" in inspection and "min-height: 810px" in inspection
    assert "min-height: 400px" in rule(EDITOR_CSS, '.ww-cc-editor-grid[data-stacked="true"] > .ww-cc-editor-inspection > .ww-cc-editor-card')
    # the superseded sub-400px stacked minima are gone, and the desktop split minimum is still 260px everywhere it is read
    assert "min-height: 200px" not in EDITOR_CSS and "wave-min) + var(--ww-cc-editor-wave-min)" not in EDITOR_CSS
    assert "--ww-cc-editor-wave-min: 260px" in EDITOR_CSS
    assert len(re.findall(r"--ww-cc-editor-wave-min\s*:\s*\d", "".join(read(f.name) for f in FRONTEND.glob("calculated-channels*.css")))) == 1


def test_status_box_is_a_flat_non_interactive_rectangle():
    box = rule(VALIDATION_CSS, ".ww-cc-status-box")
    assert "border-radius: 4px" in box and "cursor: default" in box and "999px" not in VALIDATION_CSS
    for pseudo in (":hover", ":active", ":focus"):
        assert ".ww-cc-status" + pseudo not in VALIDATION_CSS and ".ww-cc-validation-chip" not in VALIDATION_CSS
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b", VALIDATION_CSS)
    markup = re.search(r'<div class="ww-cc-status-box"[^>]*>', INDEX).group(0)
    assert 'role="status"' in markup and 'aria-live="polite"' in markup and "tabindex" not in markup
    block = re.search(r'<div class="ww-cc-status-box".*?id="wwCcValidationDetail"[^>]*></span></div>\s*</div>', INDEX, re.S).group(0)
    assert INDEX.count('id="wwCcValidationChip"') == 1 and not re.search(r"<(button|a|input|select)", block)


def test_workflow_line_does_not_repeat_the_status_boxs_sentences():
    guide = read("calculated-channels-editor-guide.js")
    findings = read("calculated-channels-editor-findings.js")
    for sentence in ("Resolve the items to review.", "Confirm the items to review.", "Change the configuration to try again."):
        assert sentence not in guide, sentence
    # the four conditions the box carries leave the workflow line empty (the remaining input sentence is only the box-hidden fallback)
    assert len(re.findall(r"kind: '(?:blocked|confirm|attention|incomplete)', text: ''", guide)) == 4
    assert "wwCcValidationSentence" in findings and "Resolve the items to review." in findings


def test_shared_recording_details_values_requested_by_the_owner():
    assert re.search(r"\.ww-rd-config-table\s*\{[^}]*margin-top:\s*4px;[^}]*margin-bottom:\s*4px;", INDEX)
    assert re.search(r"\.ww-rd-config-table\s*\{[^}]*font-size:\s*0\.7rem;", INDEX)
    assert re.search(r"\.ww-rd-toolbar-row\s*\{[^}]*margin-top:\s*4px;", INDEX)
    assert re.search(r"\.ww-rd-tab\s*\{[^}]*font-size:\s*0\.75rem;", INDEX)
    assert re.search(r'\.ww-rd-tab\[aria-selected="true"\]\s*\{[^}]*font-weight:\s*700;', INDEX)
    assert re.search(r"\.ww-rd-recording-item-name\s*\{[^}]*font-size:\s*0\.7rem;", INDEX)
    assert "align-items: center" in rule(read("calculated-channels-editor-power.css"), ".ww-cc-power-role")


def test_settings_controls_keep_a_responsive_maximum_and_one_missing_samples_label():
    settings = read("calculated-channels-editor-settings.js")
    assert ">Handling<" not in settings and "'Handling'" not in settings
    assert settings.count("Missing samples") == 1
    assert "max-width: min(100%, 18rem)" in VALIDATION_CSS and "max-width: min(100%, 10rem)" in VALIDATION_CSS
    assert ".ww-cc-null[open] .ww-cc-disclosure-value" in VALIDATION_CSS


def test_operation_labels_have_their_own_class_and_channel_assignment_labels_keep_the_shared_size():
    assert "font-size: 0.75rem" in rule(read("calculated-channels-shell.css"), ".ww-cc-category-row .ww-cc-category-name")
    assert "ww-cc-category-name" in read("calculated-channels-operations.js")
    for source in ("calculated-channels-editor-operands.js", "calculated-channels-editor-power.js", "calculated-channels-editor-navigator.js"):
        assert "ww-cc-category-name" not in read(source)


def test_status_icons_come_from_the_icon_registry_with_reported_manifest_gaps():
    import json

    registry = INDEX[INDEX.index("const WW_TOOL_ICONS"):]
    manifest = json.loads((FRONTEND / "assets" / "icons" / "manifest.json").read_text(encoding="utf-8"))
    keys = ["CC_STATUS_WARNING", "CC_STATUS_CONFIRM", "CC_STATUS_VALIDATING", "CC_STATUS_BLOCKED", "CC_STATUS_FURTHER", "CC_STATUS_VALID"]
    for key in keys:
        assert f"{key}: '<svg" in registry, key
        assert manifest[key]["source"] == "inline-fallback" and manifest[key]["file"] is None, key
    findings = read("calculated-channels-editor-findings.js")
    for key in keys:
        assert key in findings, key
    assert "wwSetToolIcon(icon, key)" in findings and "textContent !== glyph" not in findings
    assert "width: 16px; height: 16px" in rule(VALIDATION_CSS, ".ww-icon.ww-cc-status-icon svg")
    assert "prefers-reduced-motion" in VALIDATION_CSS


def test_formula_display_is_0_7rem():
    assert "font-size: 0.7rem" in rule(VALIDATION_CSS, ".ww-cc-formula")


def test_creation_name_input_is_0_75rem():
    assert "font-size: 0.75rem" in rule(read("calculated-channels-editor-create.css"), ".ww-cc-create-name input")
