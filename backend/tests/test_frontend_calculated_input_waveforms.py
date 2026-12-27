"""Slice 2D: static guards for the Input Waveforms presenter.

The browser specs prove behaviour; these pin the architecture the owner approved:

* retrieval goes through the one shared fetch core (DEC-127), once, in engineering units, with no display representation;
* the presenter never reads or writes the main Waveform workspace or its display transforms (RMS display, per-unit mode);
* it never writes the draft, validates, calculates, resamples or substitutes samples, and keeps no state in browser storage;
* it owns no second waveform engine: traces, layout, time-axis and colour all come from the shared helpers;
* every distinct canonical reference has its own request owner, so references cannot cancel each other;
* it is disposed with the editor and the card and its stylesheet are wired exactly once.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"


def read(name: str) -> str:
    return (FRONTEND / name).read_text(encoding="utf-8").replace("\r\n", "\n")


SOURCE = read("calculated-channels-editor-inputs.js")
CODE = re.sub(r"^\s*//.*$", "", SOURCE, flags=re.MULTILINE)  # comments may name what the module must NOT touch
CSS = read("calculated-channels-editor-inputs.css")
OWNER = read("calculated-channels-editor.js")
INDEX = read("index.html")


def test_retrieval_uses_the_shared_fetch_core_once_in_engineering_units_without_a_display_representation():
    assert CODE.count("wwFetchWaveformRange(") == 1
    assert "wwFetchChannelRange" not in CODE  # that wrapper injects the main Waveform's RMS display toggle and per-unit mode
    request = CODE.split("wwFetchWaveformRange({")[1].split("});")[0]
    assert "unitMode: 'engineering'" in request and "valueRepresentation: null" in request
    assert "timeOffsetS: offset" in request and "wwAlignmentOffsetForDisplaySourceId" in CODE
    assert "fetch(" not in CODE.replace("wwFetchWaveformRange(", "")  # no private request path


def test_the_main_waveform_workspace_and_its_display_transforms_are_never_touched():
    for forbidden in ("wwRepr", "ww.unitMode", "ww.panels", "ww.displayed", "ww.digitalDisplayed", "ww.viewport", "ww.layoutMode", "ww.channelPresentationOverrides",
                      "wwApplyUnitMode", "wwRebuildLayout", "wwLoadChannelRange", "wwPuReference", "wwDisplayedReference"):
        assert forbidden not in CODE, forbidden
    # Reads of shared state are limited to the timing/identity authorities.
    assert set(re.findall(r"\bww\.(\w+)", CODE)) <= {"epoch", "timeMode"}


def test_the_presenter_cannot_write_the_draft_or_decide_engineering_questions():
    for forbidden in ("commit(", "commitSettings", "assignSelected", "removeOccurrence", "moveOccurrence", "editVersion", "localStorage", "sessionStorage", "indexedDB",
                      "interpolat", "resample", "decimat", "normali", "classify", "detector", "preflight", "acknowledg"):
        assert forbidden not in CODE, forbidden
    assert "getSession" in CODE and "session.occurrences" in CODE
    # The session is only read; the owner exposes it frozen and nothing here assigns into it.
    assert not re.search(r"\bsession\.\w+(\.\w+)*\s*=[^=]", CODE)


def test_no_second_waveform_engine_traces_layout_time_axis_and_colour_come_from_the_shared_helpers():
    for helper in ("wwAnalogLineTrace(", "wwAnalogPanelLayout(", "wwTimeAxisRelayout(", "wwTimeAxisTickFormat(", "wwTimeAxisTitle(", "wwElapsedToPlotlyX(",
                   "wwPlotlyXToElapsed(", "wwColorForChannel(", "wwThemeColors(", "wwPointBudgetForPlotWidth(", "wwTimeGroupIdForDisplaySourceId(", "wwTraceCustomData("):
        assert helper in CODE, helper
    assert "scattergl" not in CODE and "type: 'scatter" not in CODE  # trace type lives in the shared trace builder


def test_each_canonical_reference_owns_its_request_state_so_references_cannot_cancel_each_other():
    assert "state: prior?.state || {}" in CODE  # a fresh owner per reference, reused for that reference only
    assert "cache.get(entry.key) === slot" in CODE and "slot.token === token" in CODE  # a stale reply is discarded
    assert "version === generation" in CODE and "workspace === currentWorkspaceId()" in CODE and "epoch === ww.epoch" in CODE
    assert "abortController?.abort()" in CODE
    assert "wwCcPowerRefKey" in CODE  # the one canonical identity projection


def test_theme_and_resize_never_request_and_a_zoom_requests_only_through_the_view():
    resize = CODE.split("const sizer = new ResizeObserver(")[1].split("sizer.observe(holder)")[0]
    assert "retrieve(" not in resize and "wwFetchWaveformRange" not in resize
    theme = CODE.split("'powerwave:theme-change'")[1].split("});")[0]
    assert "retrieve(" not in theme
    assert CODE.count("retrieve(") == 2  # its definition and the single call from render()


def test_the_editor_owner_wires_the_presenter_and_releases_it_with_the_session():
    assert OWNER.count("wwCcCreateInputWaveforms(") == 1
    assert "inputWaveforms.close()" in OWNER.split("function dispose")[1].split("function current")[0]
    assert "inputWaveforms.start()" in OWNER and "inputWaveforms.catalogue(event)" in OWNER
    # The owner hands over read-only projections only (a getter for the plan, counters), never a draft writer.
    projection = OWNER.split("inputWaveforms: Object.freeze(")[1].split("}),")[0]
    assert "commit" not in projection and "schedule" not in projection


def test_the_card_stylesheet_and_script_are_wired_once_before_the_draft_owner():
    assert INDEX.count('<link rel="stylesheet" href="calculated-channels-editor-inputs.css">') == 1
    order = re.findall(r'<script src="(calculated-channels-editor[^"]*)"', INDEX)
    assert order.count("calculated-channels-editor-inputs.js") == 1
    assert order.index("calculated-channels-editor-inputs.js") < order.index("calculated-channels-editor.js")
    assert "Selected input waveforms are not available in this foundation." not in INDEX
    for element in ("wwCcInputWaveforms", "wwCcInputWaveformStatus", "wwCcInputWaveformNote", "wwCcInputWaveformPanes"):
        assert INDEX.count(f'id="{element}"') == 1, element
    # The accepted four-card structure and its resizer are unchanged.
    for card in ("wwCcEditorChannelsCard", "wwCcEditorConfigurationCard", "wwCcEditorInputCard", "wwCcEditorPreviewCard", "wwCcEditorWaveformResize"):
        assert INDEX.count(f'id="{card}"') == 1, card


def test_globals_do_not_collide_with_element_ids_and_styles_use_shared_tokens_only():
    ids = set(re.findall(r'\bid="([^"]+)"', INDEX))
    for name in re.findall(r"window\.(\w+)\s*=", SOURCE):
        assert name not in ids, name
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b", CSS) and "rgb(" not in CSS  # colours come from theme tokens or the plot layout
    assert "<sub" not in CSS and "sub " not in CSS  # notation stays in the shared formatter's two rules


def test_labels_compose_through_the_shared_rich_label_helper_and_roles_use_the_context_phase_display():
    assert "wwRichLabelHtml(" in CODE
    assert "wwRoleLabelHtml(role, phase)" in CODE and "applied?.phase_display" in CODE  # never derived from channel names
    assert "VA" not in CODE and "'A'" not in CODE  # no hard-coded phase identity
