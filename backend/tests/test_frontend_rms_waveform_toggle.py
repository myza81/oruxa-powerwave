"""RMS Waveform Toggle (R4) static regression checks for the frontend.

These own the frontend rules that the earlier backend slices could only state as "the frontend is untouched": the representation is chosen per
pane, RMS requests are coordinated by one small scheduler inside the approved backend limits, a recorded request is byte-identical to before,
the loader is the existing in-pane loader with real stage text, and no engineering value is computed in the page. The rendered behaviour is
covered by `browser-tests/rms_waveform_toggle.spec.js`.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


def _source() -> str:
    return FRONTEND.read_text(encoding="utf-8")


def _body(source: str, signature: str, next_signature: str) -> str:
    start = source.index(signature)
    return source[start:source.index(next_signature, start)]


def _block() -> str:
    source = _source()
    start = source.index("const WW_RMS_MAX_CONCURRENT")
    return source[start:source.index("RD-1 Slice B (D2 decision)", start)]


def test_the_scheduler_stays_inside_the_approved_backend_limits():
    block = _block()
    # the backend allows two eligibility requests in flight; R4 never asks for more than that and never raises a backend limit
    assert re.search(r"const WW_RMS_MAX_CONCURRENT = 2;", block)
    assert re.search(r"const WW_RMS_RETRY_LIMIT = 3;", block)
    assert re.search(r"const WW_RMS_RETRY_MAX_S = 10;", block)
    assert re.search(r"const WW_RMS_ELIGIBILITY_BATCH = 64;", block)      # the backend batch cap, not more
    assert "Retry-After" in block                                           # a refusal is retried per the server's own hint, bounded
    for forbidden in ("setInterval(", "requestAnimationFrame(", "Math.random("):
        assert forbidden not in block, forbidden


def test_a_recorded_request_is_unchanged_and_the_representation_is_sent_only_when_rms():
    source = _source()
    uses = [line for line in source.splitlines() if "value_representation" in line and not line.lstrip().startswith("//")]
    assert len(uses) == 7                                    # waveform query + callout anchor/create + peak create/batches + cursor batches
    # every use is on the same line as the rms test: the field is never sent for a recorded request
    for line in uses:
        assert '=== "rms"' in line, line
    assert "value_representation: \"native\"" not in source and "\"value_representation\", \"native\"" not in source


def test_the_representation_choice_is_per_pane_and_independent_of_the_unit_mode():
    block = _block()
    header = _body(_source(), "function wwPaneRepresentationHtml", "function wwSyncPaneRepresentationControls")
    assert 'data-pane-repr="native"' in header and 'data-pane-repr="rms"' in header
    assert "ww.unitMode" not in block.split("async function wwApplyPaneRepresentation")[1].split("function wwReprRefreshMeasurements")[0]
    # a rebuild (regrouping, ENG/PU) reconciles the pane representation afterwards (D1)
    source = _source()
    rebuild_start = source.index("function wwRebuildLayout(")
    assert "wwReprReconcileAfterRebuild()" in source[rebuild_start:rebuild_start + 60000]


def test_a_failure_reverts_to_recorded_values_and_never_labels_recorded_values_as_rms():
    block = _block()
    failure = _body(block, "function wwReprOnFailure", "async function wwApplyPaneRepresentation")
    assert "RMS could not be shown. Showing recorded values." in failure
    assert "RMS is unavailable right now (the server is busy). Showing recorded values." in failure
    assert "rms_too_large" in failure                                       # per channel "as recorded", the others stay RMS
    # the chip for an unsupported channel is "As recorded", never "RMS"
    chip = _body(block, "function wwReprChipHtml", "function wwReprHoverSuffix")
    assert "As recorded" in chip and "RMS" in chip


def test_the_loader_is_the_existing_in_pane_loader_with_real_stage_text():
    source = _source()
    block = _block()
    assert 'const WW_RMS_STAGE_CHECK = "Checking RMS eligibility…";' in block
    assert 'const WW_RMS_STAGE_PREPARE = "Preparing RMS waveform…";' in block
    stage = _body(block, "function wwReprSetStage", "function wwPaneRepresentationHtml")
    assert "panel.loadingEl" in stage                                        # reuses the pane loader, no second component
    # the previous waveform stays, dimmed; the pane keeps its size (opacity only, no display/height change)
    css = re.search(r"\.ww-panel\[data-repr-stage\] \.ww-chart \{([^}]*)\}", source)
    assert css and "opacity: 0.45" in css.group(1)
    assert "display" not in css.group(1) and "height" not in css.group(1) and "width" not in css.group(1)
    # no fabricated progress: the stage text is a fixed string, never a computed percentage
    assert "progress" not in stage.lower() and "%" not in stage


def test_both_pane_controls_share_one_square_cornered_pattern_with_one_pressed_style():
    # UAT cosmetic refinements 01/02: ENG/PU and Instantaneous/RMS are one visual pattern (square corners, one height, one pressed style).
    source = _source()
    both = '#viewWaveform .ww-pane-unit-mode button, #viewWaveform .ww-pane-repr button'
    rest = re.search(re.escape(both) + r" \{([^}]*)\}", source)
    assert rest and "border-radius: 0;" in rest.group(1) and "height: 24px" in rest.group(1)
    assert "999px" not in rest.group(1)
    pressed = re.search(re.escape('#viewWaveform .ww-pane-unit-mode button[aria-pressed="true"], #viewWaveform .ww-pane-repr button[aria-pressed="true"]') + r" \{([^}]*)\}", source)
    # UAT cosmetic refinement 02: the selected segment is the tint plus a visible border; no shadow / underline bar on either control
    assert pressed and "box-shadow" not in pressed.group(1) and "inset" not in pressed.group(1)
    assert "var(--hover-tint)" in pressed.group(1) and "border-color: var(--panel-border)" in pressed.group(1)
    # the group containers (clipping `.theme-toggle`) are square too, and no per-control rule re-rounds a button
    container = re.search(r"\.ww-pane-unit-mode \.theme-toggle, #viewWaveform \.ww-pane-repr \.theme-toggle \{([^}]*)\}", source)
    assert container and "border-radius: 0;" in container.group(1)
    for selector in ("#viewWaveform .ww-pane-unit-mode button", "#viewWaveform .ww-pane-repr button"):
        for rule in re.finditer(re.escape(selector) + r"[^{,]*\{([^}]*)\}", source):
            assert "border-radius: 999px" not in rule.group(1), selector


def test_measurements_ask_for_the_representation_that_is_displayed():
    source = _source()
    assert source.count("wwReprMeasurementRepresentation(") >= 8             # cursors (3 paths), peaks (create+recalc), callout anchors (2)
    assert "reprGeneration === wwRepr.generation" in source                   # a new choice makes an in-flight cursor answer obsolete


def test_the_page_never_computes_or_defaults_an_engineering_value_for_rms():
    block = _block()
    for forbidden in ("Math.sqrt", "Math.pow(", "** 2", "wwRdNf"):
        assert forbidden not in block, forbidden
    # the effective frequency is only reported back from the server (label only), never sent or stored as a setting
    assert '"PUT"' not in block and "nominalFrequency" not in block


def test_unrelated_workspace_paths_are_not_touched_by_the_rms_block():
    block = _block()
    for forbidden in ("localStorage", "sessionStorage", "unit_mode:", "ww.unitMode ="):
        assert forbidden not in block, forbidden
    assert "Oruxa" not in block
