"""2G default activation and legacy retirement: static guards.

The redesigned editor is the one creation workflow on the ordinary URL. The former `?ccEditor=foundation` query parameter is accepted and
ignored (nothing reads it), and none of the retired legacy builder surface or code may come back unnoticed.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
INDEX = (FRONTEND / "index.html").read_text(encoding="utf-8")
EDITOR = (FRONTEND / "calculated-channels-editor.js").read_text(encoding="utf-8")

RETIRED_IDS = ("wwCcLegacyTools", "wwCcDrawer", "wwCcDrawerBackdrop", "wwCcEditorLegacy", "wwCcLegacyOpenBtn", "wwCcNewChannelBtn", "wwCcOperationCards",
               "wwCcBuilderFields", "wwCcBuilderPanel", "wwCcCreateBtn", "wwCcListBody", "wwCcPreviewPanels", "wwCcLlResult", "wwCcNameInput")
RETIRED_CODE = ("wwCcBuilder", "wwCcBridge", "wwCcSelectOperation", "wwSetCcDrawerOpen", "wwCcCreateChannel", "wwRenderCalculatedChannelManagerList",
                "wwCcRenderWaveformPreview", "wwRenderCalculatedChannelsPage", "wwCcResetBuilder")


def test_no_query_parameter_gates_the_editor():
    code = re.sub(r"//[^\n]*", "", EDITOR)
    assert "ccEditor" not in code and "URLSearchParams" not in code
    assert "accepted and ignored" in EDITOR


def test_the_legacy_surface_is_gone_from_the_page():
    for element in RETIRED_IDS:
        assert f'id="{element}"' not in INDEX, element
    assert 'calculated-channels-shell.js' not in INDEX and not (FRONTEND / "calculated-channels-shell.js").exists()


def test_the_legacy_builder_code_is_gone():
    code = "\n".join(line for line in INDEX.splitlines() if not line.lstrip().startswith(("//", "*", "/*", "<!--")))   # historical comments may still name them
    for name in RETIRED_CODE:
        assert re.search(r"\b" + name + r"\b", code) is None, name
    for path in FRONTEND.glob("calculated-channels-*.js"):
        text = path.read_text(encoding="utf-8")
        for name in ("wwCcBridge", "wwCcSelectOperation", "wwSetCcDrawerOpen"):
            assert name not in text, (path.name, name)


def test_shared_calculated_channel_infrastructure_is_still_present():
    for name in ("wwFetchCalculatedChannels", "wwCalculatedChannelsUpsert", "wwCalculatedChannelsRemove", "wwSignalCatalogueSubscribe",
                 "wwRenderCalculatedChannelsSidebarSection", "wwCcPlotCalculatedChannels", "wwCcDeleteChannel", "wwCcLoadEffectiveFrequency",
                 "wwCcSuggestedNameFor", "WW_CC_NULL_POLICIES", "wwCalculatedChannelMeta"):
        assert re.search(r"\b" + name + r"\b", INDEX), name


def test_saved_channels_keep_the_actions_only_the_legacy_list_offered():
    assert 'id="wwCcSavedDelete"' in INDEX and 'id="wwCcSavedPlotAll"' in INDEX
    assert '<script src="calculated-channels-saved-actions.js"></script>' in INDEX
