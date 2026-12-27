"""Static regression checks for the RMS Calculated Channel UI (Phase 5B,
DEC-048). Same source-text substring-assertion pattern as
test_frontend_calculated_channel_time_mode.py -- this repo has no
browser/DOM test runner for the single-file frontend.
"""

from __future__ import annotations

import re
from pathlib import Path


FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


def _source() -> str:
    return FRONTEND.read_text(encoding="utf-8")


def _function_body(source: str, signature: str, next_signature: str) -> str:
    start = source.index(signature)
    end = source.index(next_signature, start)
    return source[start:end]


def test_source_inventory_caches_nominal_frequency_with_no_new_network_call():
    source = _source()
    body = _function_body(source, "ww.sourceChannelInventory.set(sourceId, {", "wwRememberSourceTimingFromChannelsData(data);")
    assert "nominalFrequency: data.source.nominal_frequency" in body


def test_nominal_frequency_authority_resolver_covers_source_and_calculated_inputs():
    source = _source()
    # NF-3E: the grounding-recording rule moved into one helper the resolver calls (a source is itself; a calculated channel is grounded
    # by its reference source).
    grounding = _function_body(source, "function wwCcGroundingSourceId(inputCandidate)", "const wwCcEffectiveFrequency")
    assert 'inputCandidate.kind === "source"' in grounding
    assert "calc.reference_source_id" in grounding
    body = _function_body(
        source, "function wwCcResolveNominalFrequencyAuthority(inputCandidate)", "function wwInfoTipHtml(ariaLabel, text)"
    )
    assert "wwCcGroundingSourceId(inputCandidate)" in body
    assert '"metadata"' in body
    assert '"user"' in body
    # Section 19: never inferred from engineering_type.
    assert "engineering_type" not in body and "engineering_type" not in grounding


def test_info_tip_trigger_is_keyboard_and_screen_reader_accessible():
    source = _source()
    body = _function_body(source, "function wwInfoTipHtml(ariaLabel, text)", "function wwInfoTipShow(trigger)")
    assert "<button" in body  # a real, tabbable control -- not a bare <span> or <div>
    assert "aria-label=" in body
    assert 'aria-describedby="wwInfoTipPortal"' in body
    assert "data-tooltip-text=" in body


def test_info_tip_portal_markup_exists_at_body_level():
    # Phase 5B UAT Fix: the tooltip BODY is a single shared node placed
    # near the end of <body> (not nested inside any scrolling ancestor),
    # so it can never be clipped by a page-specific overflow container.
    source = _source()
    assert 'id="wwInfoTipPortal"' in source
    assert 'role="tooltip"' in source
    portal_markup = source[source.index('id="wwInfoTipPortal"') - 60 : source.index('id="wwInfoTipPortal"') + 60]
    assert "hidden" in portal_markup
    # Must not be nested inside the Calculated Channels page's own
    # scrolling container -- the exact root cause this fix addresses.
    assert source.index('id="wwInfoTipPortal"') > source.index('id="pageCalculatedChannels"')
    assert source.index('id="wwInfoTipPortal"') < source.index('vendor/plotly/plotly-cartesian.min.js')


def test_info_tip_portal_css_is_fixed_positioned_and_theme_token_based():
    source = _source()
    css = source[source.index(".ww-info-tip-portal {") : source.index(".ww-info-tip-portal[hidden]") + 60]
    assert "position: fixed" in css
    # Theme-token-based, not hardcoded colors -- correct in Light and Dark
    # automatically, same convention as every other themed surface here.
    assert "var(--panel)" in css
    assert "var(--text)" in css
    assert "var(--panel-border)" in css
    # A considered value on the app's own existing z-index scale (see the
    # code comment for why 50, not an arbitrary huge number).
    assert "z-index: 50" in css


def test_info_tip_no_longer_relies_on_inline_sibling_bubble():
    # Regression test for the actual root cause: an inline `position:
    # absolute` bubble next to each trigger was silently clipped by
    # #pageCalculatedChannels's own `overflow: auto` -- confirmed via
    # direct browser measurement, not assumed. The fix must not
    # reintroduce that structure.
    source = _source()
    assert ".ww-info-tip-bubble" not in source
    assert "ww-info-tip-trigger:hover +" not in source


def test_info_tip_show_hide_use_fixed_positioning_computed_from_trigger():
    source = _source()
    body = _function_body(source, "function wwInfoTipShow(trigger)", "function wwInfoTipHide()")
    assert "getBoundingClientRect()" in body
    assert "portal.style.top" in body
    assert "portal.style.left" in body
    assert "portal.hidden = false;" in body


def test_readonly_fields_get_distinct_visual_treatment_not_just_dimmer_text():
    # Section 15/16: an automatic field must look different BEFORE
    # interaction, not merely have a slightly dimmer font color.
    source = _source()
    rule = source[source.index('.ww-cc-field input[readonly] {') : source.index("}", source.index('.ww-cc-field input[readonly] {'))]
    assert "background" in rule


