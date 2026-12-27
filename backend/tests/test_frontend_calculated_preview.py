"""Slice 2E: static guards for the Calculated Waveform Preview (backend authority and frontend presenter).

The differential and browser specs prove behaviour; these pin the architecture the owner approved:

* Preview calculates with the SAME function Create calls (`build_calculated_channel` / `build_line_to_line_voltage_channels`); there is no second
  evaluator, no registry write, no per-unit seeding and no id for a preview result;
* the frontend presenter never calculates, validates, acknowledges, writes the draft or touches the main Waveform workspace, and posts only to the
  two preview routes (never a create, save, delete or saved-channel waveform route);
* eligibility and the binding key live in the one draft owner; the presenter only reads them;
* the card, its stylesheet and its script are wired exactly once and its ids do not collide with the legacy builder's.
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


PRESENTER = strip_js_comments(read(FRONTEND / "calculated-channels-editor-preview.js"))
CSS = read(FRONTEND / "calculated-channels-editor-preview.css")
OWNER = read(FRONTEND / "calculated-channels-editor.js")
INDEX = read(FRONTEND / "index.html")
SERVICE = strip_py_comments(read(APP / "services" / "calculated_preview_service.py"))
CHANNEL_SERVICE = read(APP / "services" / "calculated_channel_service.py")
LL_SERVICE = read(APP / "services" / "line_to_line_voltage_service.py")
API = read(APP / "api" / "v1" / "calculated_channels.py")
SCHEMA = read(APP / "schemas" / "calculated_channel_preview.py")


# ---- backend: one authority ----------------------------------------------------------------------------------------------------------
def test_create_and_preview_share_one_builder_per_family():
    create = CHANNEL_SERVICE.split("def create_calculated_channel(")[1].split("\ndef delete_calculated_channel")[0]
    assert "build_calculated_channel(validation)" in create and "run_validation_checks(validation)" in create
    assert "calc_registry.add_unique(channel)" in create and "per_unit_registry" in create   # atomic registration and seeding stay in Create only
    builder = strip_py_comments(CHANNEL_SERVICE.split("def build_calculated_channel(")[1].split("\ndef create_calculated_channel(")[0])
    for forbidden in ("calc_registry.add", "per_unit_registry", ".remove("):
        assert forbidden not in builder, forbidden
    ll_create = LL_SERVICE.split("def create_line_to_line_voltage_channels(")[1]
    assert "build_line_to_line_voltage_channels(" in ll_create and "calc_registry.add_batch_unique(channels)" in ll_create
    ll_build = strip_py_comments(LL_SERVICE.split("def build_line_to_line_voltage_channels(")[1].split("\ndef create_line_to_line_voltage_channels(")[0])
    assert "calc_registry.add" not in ll_build and "per_unit_registry" not in ll_build


def test_the_preview_service_has_no_evaluator_registry_write_or_persistence_of_its_own():
    assert "build_calculated_channel(" in SERVICE and "build_line_to_line_voltage_channels(" in SERVICE
    for forbidden in (".add(", ".remove(", "per_unit", "set_auto_assignment", "evaluate_", "np.", "numpy", "open(", "pickle", "cache", "lru_cache", "global "):
        assert forbidden not in SERVICE, forbidden
    # Acknowledgement flags come from the preflight's acknowledged findings via the check table, never from the request.
    assert "check.acknowledgement[1]" in SERVICE and 'state == "acknowledged"' in SERVICE
    assert "voltage_reference_confirmed=" not in SERVICE and "phase_pairing_confirmed=" not in SERVICE and "override=" not in SERVICE
    assert "frequency_access=frequency_access" in SERVICE     # the central nominal-frequency authority reaches the validation (NF-3E)


def test_the_only_difference_from_create_is_the_unchecked_name_and_it_is_documented():
    assert "check_name=False" in SERVICE and "check_names=False" in SERVICE
    assert "never named, saved or found by name" in read(APP / "services" / "calculated_preview_service.py")
    assert "check_names: bool = True" in LL_SERVICE                                          # Create keeps checking names by default


def test_preview_routes_register_nothing_and_return_no_calculated_channel_id():
    for route in ("def preview_channel(", "def preview_line_to_line_channels("):
        body = API.split(route)[1].split("\n\n\n")[0]
        for forbidden in ("calc_registry.add", "create_calculated_channel", "per_unit_registry", "CalculatedChannelOut"):
            assert forbidden not in body, (route, forbidden)
    assert "calculated_channel_id" not in SCHEMA                                              # no id exists for a preview
    assert '"/preview"' in API and '"/line-to-line-voltage/preview"' in API


# ---- frontend: a presenter, not an engine ---------------------------------------------------------------------------------------------
def test_the_presenter_posts_only_to_the_preview_routes_and_never_to_a_save_or_a_saved_waveform_route():
    assert PRESENTER.count("fetch(") == 1 and "spec.path" in PRESENTER
    for forbidden in ("wwFetchWaveformRange", "wwFetchChannelRange", "/waveform", "DELETE", "PUT", "PATCH", "calculated_channel_id", "wwFetchCalculatedChannels", "ww.calculatedChannels"):
        assert forbidden not in PRESENTER, forbidden
    paths = set(re.findall(r"path: '(/[^']*)'", OWNER))
    assert paths == {"/line-to-line-voltage/preview", "/preview"}


def test_the_presenter_never_touches_the_main_waveform_workspace_or_its_display_transforms():
    for forbidden in ("wwRepr", "ww.unitMode", "ww.panels", "ww.displayed", "ww.digitalDisplayed", "ww.viewport", "ww.layoutMode", "ww.channelPresentationOverrides",
                      "wwApplyUnitMode", "wwRebuildLayout", "wwLoadChannelRange", "wwPuReference", "wwDisplayedReference", "localStorage", "sessionStorage", "indexedDB"):
        assert forbidden not in PRESENTER, forbidden
    assert set(re.findall(r"\bww\.(\w+)", PRESENTER)) <= {"epoch", "timeMode"}


def test_the_presenter_cannot_calculate_validate_acknowledge_or_write_the_draft():
    for forbidden in ("commit(", "commitSettings", "assignSelected", "removeOccurrence", "moveOccurrence", "interpolat", "resample", "decimat", "normali", "classify",
                      "detector", "preflight", "acknowledg", "Math.sqrt", "Math.sin", "reduce((", ".map(Math."):
        assert forbidden not in PRESENTER, forbidden
    assert "getSession" in PRESENTER and not re.search(r"\bsession\.\w+(\.\w+)*\s*=[^=]", PRESENTER)
    # The only values it reads from a result are the backend's own arrays; the one display-scaling rule (a flat result) never edits them.
    assert "waveform.values" in PRESENTER and "waveform.values =" not in PRESENTER and ".values.map(" not in PRESENTER
    # Slice 2F (owner-approved refinement, replaces the 2E one-part-in-10^9 rule): the display scaling is ONE named minimum visual span; the range it
    # returns always contains the data, it is arithmetic on [low, high] only and it never edits a value (pinned in test_frontend_calculated_create.py).
    assert "const MIN_VISUAL_SPAN = Object.freeze({ relative: 1e-3, absolute: 1e-9 })" in PRESENTER and "high - low < 1e-9 * magnitude" not in PRESENTER


def test_no_second_waveform_engine_traces_layout_time_axis_and_colour_come_from_the_shared_helpers():
    for helper in ("wwAnalogLineTrace(", "wwAnalogPanelLayout(", "wwTimeAxisRelayout(", "wwTimeAxisTickFormat(", "wwTimeAxisTitle(", "wwElapsedToPlotlyX(",
                   "wwPointBudgetForPlotWidth(", "wwViewportTimeToSourceElapsed(", "wwSourceElapsedToViewportTime(", "wwAlignmentOffsetForDisplaySourceId(",
                   "wwLineToLinePairHtml(", "wwRichLabelHtml("):
        assert helper in PRESENTER, helper
    assert "Plotly.newPlot" not in PRESENTER and "Plotly.react(" in PRESENTER and "Plotly.purge(" in PRESENTER
    assert "plotly_relayout" in PRESENTER and "plotly_doubleclick" in PRESENTER


def test_the_binding_key_and_eligibility_are_owned_by_the_draft_owner_and_the_presenter_only_reads_them():
    assert "describe(" in PRESENTER and "describe: describePreview" in OWNER
    block = OWNER.split("function describePreview(")[1].split("const preview = wwCcCreatePreview(")[0]
    # Eligibility is the Layout B status the engineer sees; nothing pending but the calculation's own condition, nothing blocked or unconfirmed.
    assert "wwCcValidationPresentation(snapshot, session)" in block and "calculation_required" in block and "deferred_checks" in block
    assert "model.state === 'blocked'" in block and "model.state === 'confirm'" in block
    # The key carries the ordered inputs, parameters, acknowledgement digests and both backend evidence digests, and nothing presentational.
    for part in ("request.body", "acknowledgements", "configuration_digest", "evidence_digest", "evidenceOf(session)", "timingOf("):
        assert part in block, part
    for presentation in ("theme", "Theme", "clientWidth", "scroll", "search", "viewport"):
        assert presentation not in block, presentation
    # Line-to-Line previews only current, non-historical applied inputs and sends exactly those references.
    assert "projection.readinessAvailable" in block and "applied_inputs: roles" in block


def test_the_owner_exposes_a_read_only_projection_and_disposes_the_presenter_with_the_editor():
    assert "preview: Object.freeze({ get state()" in OWNER and "preview.close();" in OWNER and "preview.start();" in OWNER
    assert OWNER.count("preview.refresh();") >= 2
    projection = OWNER.split("preview: Object.freeze({")[1].split("}),")[0]
    assert "stats: preview.stats" in projection and "describe: () => describePreview(current())" in projection


# ---- wiring ---------------------------------------------------------------------------------------------------------------------------
def test_the_card_script_and_stylesheet_are_wired_exactly_once_and_ids_are_unique():
    assert INDEX.count('<script src="calculated-channels-editor-preview.js"></script>') == 1
    assert INDEX.count('<link rel="stylesheet" href="calculated-channels-editor-preview.css">') == 1
    scripts = re.findall(r'<script src="(calculated-channels-editor[a-z-]*\.js)"', INDEX)
    assert scripts.index("calculated-channels-editor-preview.js") < scripts.index("calculated-channels-editor.js")
    for element in ("wwCcEditorPreview", "wwCcEditorPreviewRun", "wwCcEditorPreviewStatus", "wwCcEditorPreviewPanes"):
        assert len(re.findall(r'\bid="' + element + '"', INDEX)) == 1, element
    assert len(re.findall(r'\bid="wwCcPreviewStatus"', INDEX)) == 0                         # the retired legacy preview's id is gone
    for element in re.findall(r"getElementById\('([^']+)'\)", PRESENTER):
        assert len(re.findall(r'\bid="' + element + '"', INDEX)) == 1, element
    assert "Preview and Create are not available yet" not in INDEX and "Draft waveform preview is not available" not in INDEX


def test_the_card_keeps_its_accepted_structure_and_reuses_the_input_waveform_card_styles():
    card = INDEX.split('id="wwCcEditorPreviewCard"')[1].split("</section>")[0]
    assert 'id="wwCcEditorPreviewHeading">Calculated Waveform Preview</h2>' in card and 'class="ww-cc-iw ww-cc-pv"' in card
    assert "wwCcEditorWaveformResize" in INDEX and card.count("<button") == 1                # one explicit action, no decorative controls
    assert "ww-cc-iw-pane" in PRESENTER and "ww-cc-iw-legend" in PRESENTER
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgb\(", CSS)                                  # colours come from the shared theme tokens, never literals
