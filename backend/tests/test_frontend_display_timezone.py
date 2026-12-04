"""DEC-122 static guards: engineering timestamps are displayed in ONE
display timezone through one shared helper, never per format and never
by manual offset arithmetic. Behaviour is verified in the browser by
browser-tests/display-timezone.spec.js."""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


def _source() -> str:
    return FRONTEND.read_text(encoding="utf-8")


def _body(source: str, signature: str) -> str:
    start = source.index(signature)
    end = source.index("\n        function ", start + len(signature))
    return source[start:end]


def test_default_display_timezone_is_an_iana_zone_with_config_override():
    body = _body(_source(), "function wwDisplayTimezone()")
    assert '"Asia/Kuala_Lumpur"' in body
    assert "POWERWAVE_CONFIG" in body and "displayTimezone" in body


def test_conversion_uses_intl_time_zone_not_offset_arithmetic():
    source = _source()
    formatter = _body(source, "function wwDisplayWallClockFormatter()")
    assert "Intl.DateTimeFormat" in formatter and "timeZone: zone" in formatter
    convert = _body(source, "function wwDisplayWallClockIso(canonicalIso)")
    assert "formatToParts" in convert
    assert "getTimezoneOffset" not in convert  # never the browser's own zone
    assert not re.search(r"\b8\s*\*\s*(60|3600)", convert)  # never a hard-coded +08:00


def test_no_format_specific_display_branch():
    source = _source()
    for name in ("wwDisplayWallClockIso", "wwFormatEngineeringTimestamp", "wwRecordingDisplayStartTime"):
        body = _body(source, f"function {name}(")
        assert "BEN" not in body and "COMTRADE" not in body and "provider_type" not in body


def test_recording_and_trigger_times_use_the_canonical_instant():
    source = _source()
    identity = _body(source, "function wwFormatRecordingTimeIdentity(source, opts)")
    assert 'wwFormatSourceTimestamp(source, "start_time", opts)' in identity
    assert 'wwFormatSourceTimestamp(source, "trigger_time")' in source
    shared = _body(source, "function wwFormatSourceTimestamp(source, field, opts)")
    assert 'source.time_basis === "unknown"' in shared
    assert 'timezone unverified' in shared
    assert 'wwFormatEngineeringTimestamp(source[field + "_utc"])' in shared
    assert shared.index('source.time_basis === "unknown"') < shared.index('wwFormatEngineeringTimestamp')


def test_user_assigned_basis_displays_the_effective_instant_not_the_raw_digits():
    """DEC-220 Amendment 1: only an UNINTERPRETED unknown basis shows raw digits; an assigned interpretation goes through the same
    `<field>_utc` -> display timezone path as every established basis. No second conversion authority exists in the formatter."""
    shared = _body(_source(), "function wwFormatSourceTimestamp(source, field, opts)")
    raw_label = shared.index("(timezone unverified)")
    effective = shared.index('wwFormatEngineeringTimestamp(source[field + "_utc"])')
    assert raw_label < effective                      # the raw branch is the uninterpreted one, decided first
    assert "if (source.time_basis === \"unknown\" && !interpretation) return" in shared
    # no offset arithmetic or Date construction in the formatter: the backend's effective instant is the only authority
    assert "offset_minutes * 60" not in shared and "Date.UTC" not in shared and "new Date" not in shared
    # the interpreted label is only a fallback when the backend sent no effective instant
    assert "if (interpretation && !effective)" in shared
    # the tooltip names the display timezone for an effective value and the recorder clock for a raw one
    hint = _body(_source(), "function wwTimestampZoneHint(source)")
    assert "timezone unverified" in hint and "wwDisplayTimezone()" in hint


def test_absolute_anchor_uses_the_display_wall_clock_everywhere():
    source = _source()
    assert source.count('data-recording-start-time="\' + escapeHtml(wwRecordingDisplayStartTime(timebase)') == 2
    assert "const recordingStartTime = wwRecordingDisplayStartTime(timebase);" in source
    assert "timebase.start_time || null;\n            ww.sourceTiming" not in source
