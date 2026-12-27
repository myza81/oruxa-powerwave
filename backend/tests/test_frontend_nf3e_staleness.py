"""NF-3E static regression checks for the frontend: the single in-page notification after a nominal-frequency change, the metadata-only refresh,
the stale marker and one advisory (backend-derived, never computed in the page), the O-8 builder preselection and the declared basis.

Same source-text assertion pattern as test_frontend_rms_calculated_channel.py. The rendered behaviour is covered by
`browser-tests/nf3e-calculated-channel-staleness.spec.js`.
"""

from __future__ import annotations

from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


def _source() -> str:
    return FRONTEND.read_text(encoding="utf-8")


def _body(source: str, signature: str, next_signature: str) -> str:
    start = source.index(signature)
    return source[start:source.index(next_signature, start)]


def test_a_successful_manual_or_auto_change_emits_one_notification_with_the_new_state():
    body = _body(_source(), "function wwRdNfEnqueue(bodyObject, done)", "function wwRdNfEffectiveMode()")
    assert body.count('new CustomEvent("nominal-frequency-changed"') == 1
    emit = body[body.index('new CustomEvent("nominal-frequency-changed"'):]
    for field in ("workspaceId", "sourceId", "revision", "effectiveHz", "origin"):
        assert field in emit[:400], field
    # emitted only on success (after `response.ok`), never for a refused change
    assert body.index("if (response.ok)") < body.index('new CustomEvent("nominal-frequency-changed"') < body.index("} else {")


def test_the_notification_refreshes_metadata_only_and_never_recomputes_or_refetches_waveforms():
    source = _source()
    start = source.index('document.addEventListener("nominal-frequency-changed"')
    handler = source[start:source.index("});", start)]
    assert "wwFetchCalculatedChannels()" in handler
    assert "wwCcLoadEffectiveFrequency(" in handler and "wwCcEffectiveFrequency.delete(" in handler
    for forbidden in ("/waveform", "method: \"POST\"", "wwCcCreateChannel", "calculated-channels/"):
        assert forbidden not in handler, forbidden


def test_the_stale_state_is_read_from_the_backend_never_derived_in_the_page():
    source = _source()
    helpers = _body(source, "function wwCcIsFrequencyStale(calc)", "function wwCalcChannelProvenanceBadgeHtml(calc)")
    assert "calc.frequency_staleness" in helpers and 'state === "stale"' in helpers
    assert "nominal_frequency_hz" not in helpers.split("function wwCcFrequencyAdvisoryText")[0]       # no comparison of stored vs effective
    assert "parameters" not in helpers                                                              # the page never looks at the stored parameters here


def test_the_marker_and_advisory_use_the_existing_warning_token_and_no_new_dialog_or_panel():
    source = _source()
    assert ".ww-calc-freq-stale-badge { font-size: 0.75em; margin-left: 0.3em; white-space: nowrap; color: var(--warn); }" in source
    assert ".ww-cc-list-row-advisory { grid-column: 1 / -1; color: var(--warn); font-size: 0.7rem; margin-top: 4px; }" in source
    assert "wwCcFrequencyAdvisoryText(" in source and "role=\"dialog\" id=\"wwCcFrequency" not in source


def test_the_advisory_names_the_reason_and_says_values_are_unchanged():
    body = _body(_source(), "function wwCcFrequencyAdvisoryText(calc)", "function wwCalcChannelFrequencyStaleBadgeHtml(calc)")
    assert "recording_frequency_unusable" in body and "no longer has a usable nominal frequency" in body
    assert "the recording's nominal frequency is now" in body and "Values are unchanged" in body
    assert "cause.own" in body and "Depends on" in body                                              # inherited staleness names its root cause


def test_a_refused_analysis_gets_an_actionable_sentence_through_the_existing_reason_table():
    source = _source()
    table = _body(source, "const WW_PHASOR_REASON_TEXT = {", "function wwPhasorReasonText(code)")
    assert "stale_calculated_input:" in table
    sentence = table[table.index("stale_calculated_input:"):].splitlines()[0]
    assert "stale" in sentence and "Create a new channel" in sentence and "restore the recording" in sentence
