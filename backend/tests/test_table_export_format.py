"""S6-1: the text of an exported value, timestamp and header (`app.services.table_export_format`).

Expected values never come from the code under test:
  * numbers and the whole-second wall clock / UTC offset come from `data/table_export_golden_vectors.json`, which `data/gen_table_export_golden.js` produces by
    running the real `frontend/table-format.js` under Node (the browser's own `String(number)` and `Intl`);
  * timestamps are checked against literal expected strings and against an INDEPENDENT parser written here (a regular expression and `calendar.timegm`, no
    `datetime`/`zoneinfo` formatter) that reconstructs the canonical key from the text.
"""

from __future__ import annotations

import calendar
import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

from app.services.table_export_format import (
    ExportPrecisionError,
    NS_PER_DAY,
    NS_PER_SECOND,
    TimestampFormatter,
    clean_label,
    column_header,
    day_span_of,
    neutralise_text,
    number_text,
    number_text_full,
    safe_filename_part,
    timestamp_header,
    unique_headers,
    value_texts,
    xlsx_cell_value,
)

DATA = Path(__file__).parent / "data"
VECTORS = json.loads((DATA / "table_export_golden_vectors.json").read_text(encoding="utf-8"))
ROOT = DATA.parents[2]


def double(bits: str) -> float:
    return struct.unpack(">d", bytes.fromhex(bits))[0]


# ---- numbers ----------------------------------------------------------------------------------------------------------------------


class TestNumberText:
    def test_every_golden_vector_equals_the_browsers_string_of_the_number(self):
        assert len(VECTORS["numbers"]) > 2000
        mismatches = [(v["bits"], v["text"], number_text(double(v["bits"]))) for v in VECTORS["numbers"] if number_text(double(v["bits"])) != v["text"]]
        assert mismatches == []

    def test_the_fast_path_equals_the_full_algorithm_and_every_text_parses_back_to_the_same_double(self):
        for vector in VECTORS["numbers"]:
            value = double(vector["bits"])
            assert number_text(value) == number_text_full(value)
            assert float(number_text(value)) == value                                    # the text parses back to the very same binary64 value (0 and -0 compare equal)

    def test_known_shapes(self):
        assert number_text(1.0) == "1" and number_text(-0.0) == "0" and number_text(0.0) == "0" and number_text(100.0) == "100"
        assert number_text(12.700000000000001) == "12.700000000000001"          # the 17th digit is kept: never rounded for appearance
        assert number_text(1e21) == "1e+21" and number_text(1e-7) == "1e-7" and number_text(1e16) == "10000000000000000"
        assert number_text(-3.25e-7) == "-3.25e-7" and number_text(0.000001) == "0.000001"
        assert number_text(5e-324) == "5e-324" and number_text(1.7976931348623157e308) == "1.7976931348623157e+308"

    def test_the_tokens_are_the_tables(self):
        browser = {t["state"]: t["text"] for t in VECTORS["tokens"]}
        assert browser == {"nan": "NaN", "pos_inf": "Inf", "neg_inf": "-Inf", "invalid": "N/A", "missing": ""}
        texts = value_texts("analog", [1.5, None, None, None, None, 0.0, None], [(1, "nan"), (2, "pos_inf"), (3, "neg_inf"), (4, "invalid"), (6, "missing")])
        assert texts == ["1.5", "NaN", "Inf", "-Inf", "N/A", "0", ""]                  # a valid zero is never a token and a missing sample is never zero

    def test_digital_values_are_integers_and_a_missing_one_is_empty(self):
        assert value_texts("digital", [0, 1, None], [(2, "missing")]) == ["0", "1", ""]

    def test_the_golden_file_matches_the_current_table_format_js(self):
        node = shutil.which("node")
        if node is None:
            pytest.skip("node is not installed")
        done = subprocess.run([node, str(DATA / "gen_table_export_golden.js"), "--check"], capture_output=True, text=True, cwd=ROOT)
        assert done.returncode == 0, done.stderr + "\nRegenerate: node backend/tests/data/gen_table_export_golden.js"


# ---- timestamps -------------------------------------------------------------------------------------------------------------------

ABS_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?([+-])(\d{2}):(\d{2})(?::(\d{2}))?$")


def parse_absolute(text: str) -> int:
    """An independent reader of the export's absolute timestamp -> the canonical epoch nanoseconds. No datetime, no zoneinfo."""
    m = ABS_RE.match(text)
    assert m, text
    year, month, day, hour, minute, second = (int(m.group(i)) for i in range(1, 7))
    fraction = int((m.group(7) or "").ljust(9, "0") or 0)
    offset = (int(m.group(9)) * 3600 + int(m.group(10)) * 60 + int(m.group(11) or 0)) * (1 if m.group(8) == "+" else -1)
    epoch = calendar.timegm((year, month, day, hour, minute, second)) - offset
    return epoch * NS_PER_SECOND + fraction


TOD_RE = re.compile(r"^(?:D(-?\d+) )?(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?$")


def parse_time_of_day(text: str) -> int:
    m = TOD_RE.match(text)
    assert m, text
    day = int(m.group(1) or 0)
    return day * NS_PER_DAY + (int(m.group(2)) * 3600 + int(m.group(3)) * 60 + int(m.group(4))) * NS_PER_SECOND + int((m.group(5) or "").ljust(9, "0") or 0)


def parse_elapsed(text: str) -> int:
    m = re.match(r"^(-?)(\d+)(?:\.(\d{1,9}))?$", text)
    assert m, text
    value = int(m.group(2)) * NS_PER_SECOND + int((m.group(3) or "").ljust(9, "0") or 0)
    return -value if m.group(1) else value


def absolute(epoch_s, frac_ns, zone, digits):
    return TimestampFormatter("absolute", digits, origin_epoch_s=epoch_s, origin_frac_ns=frac_ns, zone=zone)


class TestAbsoluteTimestamp:
    def test_the_documented_example_with_a_non_zero_offset(self):
        f = absolute(1_772_762_700, 123_456_000, "Asia/Kuala_Lumpur", 6)           # 2026-03-06T02:05:00.123456Z
        assert f.text(0) == "2026-03-06T10:05:00.123456+08:00"
        assert f.text(1_000) == "2026-03-06T10:05:00.123457+08:00"
        assert f.text(876_544_000) == "2026-03-06T10:05:01.000000+08:00"

    def test_utc_and_fractional_hour_offsets(self):
        assert absolute(1_772_762_700, 0, "UTC", 0).text(0) == "2026-03-06T02:05:00+00:00"
        assert absolute(1_772_762_700, 0, "Asia/Kolkata", 0).text(0) == "2026-03-06T07:35:00+05:30"
        assert absolute(1_772_762_700, 0, "Asia/Kathmandu", 0).text(0) == "2026-03-06T07:50:00+05:45"

    def test_the_offset_follows_a_clock_change_inside_one_export(self):
        spring = calendar.timegm((2026, 3, 8, 7, 0, 0))                                  # the US clock change: 2026-03-08T07:00:00Z
        f = absolute(spring - 2, 0, "America/New_York", 0)
        before, at, after = (f.text(k * NS_PER_SECOND) for k in (0, 1, 2))
        assert before == "2026-03-08T01:59:58-05:00" and at == "2026-03-08T01:59:59-05:00" and after == "2026-03-08T03:00:00-04:00"
        assert [parse_absolute(t) for t in (before, at, after)] == [(spring - 2 + k) * NS_PER_SECOND for k in range(3)]       # the same instants, each independent
        autumn = calendar.timegm((2026, 11, 1, 6, 0, 0))                                 # 02:00 EDT -> 01:00 EST: the hour 01:00-02:00 occurs twice
        g = absolute(autumn - 1, 0, "America/New_York", 0)
        first, second = g.text(0), g.text(NS_PER_SECOND)
        assert first == "2026-11-01T01:59:59-04:00" and second == "2026-11-01T01:00:00-05:00"           # the repeated wall clock stays unambiguous
        assert parse_absolute(second) - parse_absolute(first) == NS_PER_SECOND

    def test_crossing_midnight_keeps_the_date_in_every_row(self):
        midnight_kl = calendar.timegm((2026, 3, 6, 16, 0, 0))                           # 2026-03-07T00:00:00+08:00
        f = absolute(midnight_kl - 1, 999_000_000, "Asia/Kuala_Lumpur", 3)
        assert [f.text(k) for k in (0, 1_000_000)] == ["2026-03-06T23:59:59.999+08:00", "2026-03-07T00:00:00.000+08:00"]

    def test_keys_that_differ_in_the_last_meaningful_digit_stay_different_and_parse_back_exactly(self):
        f = absolute(1_772_762_700, 123_456_789, "Asia/Kuala_Lumpur", 9)
        keys = [0, 1, 2, 999, 1_000, -1, -123_456_789, -123_456_790, 876_543_211, 10**12 + 7]
        texts = [f.text(k) for k in keys]
        assert len(set(texts)) == len(keys)
        base = 1_772_762_700 * NS_PER_SECOND + 123_456_789
        assert [parse_absolute(t) for t in texts] == [base + k for k in keys]

    def test_a_key_that_needs_more_digits_than_given_is_refused_never_truncated(self):
        f = absolute(1_772_762_700, 0, "UTC", 6)
        assert f.text(1_000) == "2026-03-06T02:05:00.000001+00:00"
        with pytest.raises(ExportPrecisionError):
            f.text(1)
        with pytest.raises(ExportPrecisionError):
            absolute(1_772_762_700, 0, "UTC", 0).text(1)

    def test_nine_digit_trailing_zeros_are_not_invented_or_dropped_arbitrarily(self):
        assert absolute(1_772_762_700, 0, "UTC", 3).text(120_000_000) == "2026-03-06T02:05:00.120+00:00"      # exactly the digits asked for

    def test_every_golden_wall_clock_and_offset_matches_the_browser(self):
        for entry in VECTORS["wall"]:
            f = absolute(entry["epoch_s"], 0, entry["zone"], 0)
            text = f.text(0)
            assert text[:10] == entry["date"][:10] and text[11:19] == entry["clock"], entry
            sign = -1 if text[19] == "-" else 1
            hours, minutes = int(text[20:22]), int(text[23:25])
            assert sign * (hours * 3600 + minutes * 60) == entry["offset_s"], entry
            assert parse_absolute(text) == entry["epoch_s"] * NS_PER_SECOND

    def test_an_unknown_zone_or_a_missing_origin_is_refused(self):
        with pytest.raises(ValueError):
            absolute(0, 0, "Not/AZone", 0)
        with pytest.raises(ValueError):
            TimestampFormatter("absolute", 3, origin_epoch_s=0, origin_frac_ns=0, zone=None)


class TestTimeOfDayTimestamp:
    def test_a_single_day_has_no_prefix(self):
        f = TimestampFormatter("time_of_day", 3, origin_time_of_day_ns=(10 * 3600 + 5 * 60) * NS_PER_SECOND, day_prefix=False)
        assert f.text(0) == "10:05:00.000" and f.text(1_000_000) == "10:05:00.001"
        with pytest.raises(ExportPrecisionError):
            f.text(1_500_000)                                                            # more digits than the table was given: refused, never truncated

    def test_a_recording_crossing_midnight_keeps_an_unambiguous_chronological_key(self):
        origin = 86_399_998 * 10**6                                                      # 23:59:59.998
        first_day, last_day = day_span_of(origin, 0, 4_000_000)
        assert (first_day, last_day) == (0, 1)
        f = TimestampFormatter("time_of_day", 3, origin_time_of_day_ns=origin, day_prefix=True)
        texts = [f.text(k * 10**6) for k in range(5)]
        assert texts == ["D0 23:59:59.998", "D0 23:59:59.999", "D1 00:00:00.000", "D1 00:00:00.001", "D1 00:00:00.002"]
        assert [parse_time_of_day(t) for t in texts] == [origin + k * 10**6 for k in range(5)]        # strictly increasing: a repeated clock time is not a repeated key
        assert len(set(texts)) == 5 and not any(t.startswith(("=", "+", "-", "@")) for t in texts)

    def test_a_negative_key_goes_to_the_previous_day(self):
        f = TimestampFormatter("time_of_day", 0, origin_time_of_day_ns=1 * NS_PER_SECOND, day_prefix=True)
        assert f.text(-2 * NS_PER_SECOND) == "D-1 23:59:59"
        assert parse_time_of_day(f.text(-2 * NS_PER_SECOND)) == -1 * NS_PER_SECOND

    def test_the_prefix_is_a_property_of_the_whole_file_not_of_a_row(self):
        origin = 5 * NS_PER_SECOND
        assert day_span_of(origin, 0, 1_000_000_000) == (0, 0)
        assert day_span_of(origin, 0, NS_PER_DAY) == (0, 1)

    def test_the_header_says_which_form_it_is(self):
        assert timestamp_header("time_of_day", zone=None, elapsed_reason=None, day_prefix=False) == "Time of day (no calendar date)"
        assert "D0" in timestamp_header("time_of_day", zone=None, elapsed_reason=None, day_prefix=True)


class TestElapsedTimestamp:
    def test_exact_decimal_seconds_from_integers(self):
        f = TimestampFormatter("elapsed", 6)
        assert [f.text(k) for k in (0, 1_000, 123_456_000, 5 * NS_PER_SECOND + 1_000, -1_500_000_000)] == ["0.000000", "0.000001", "0.123456", "5.000001", "-1.500000"]
        assert parse_elapsed(f.text(5 * NS_PER_SECOND + 1_000)) == 5 * NS_PER_SECOND + 1_000

    def test_a_float_would_have_lost_this_and_the_integer_path_does_not(self):
        f = TimestampFormatter("elapsed", 9)
        key = 8_999_999_999_999_999                                                      # 2**53 - 1 ns is the largest key the Table carries
        assert parse_elapsed(f.text(key)) == key

    def test_headers(self):
        assert timestamp_header("elapsed", zone=None, elapsed_reason="clock_unverified", day_prefix=False) == "Elapsed time (s) - recorder clock unverified"
        assert timestamp_header("elapsed", zone=None, elapsed_reason="no_clock_reference", day_prefix=False) == "Elapsed time (s)"
        assert timestamp_header("absolute", zone="Asia/Kuala_Lumpur", elapsed_reason=None, day_prefix=False) == "Timestamp (Asia/Kuala_Lumpur)"


# ---- headers and spreadsheet safety -----------------------------------------------------------------------------------------------


class TestHeaders:
    def test_unit_and_recording_label(self):
        assert column_header("IA", "A", "STN_A") == "IA (A) — STN_A"
        assert column_header("DIG00", None, "STN_A") == "DIG00 — STN_A"
        assert column_header("IA", "A", "STN_A · 10:05:00 · Recording_A") == "IA (A) — STN_A · 10:05:00 · Recording_A"
        assert column_header("VΩ", "kΩ", "") == "VΩ (kΩ)"                       # Unicode is kept, no label means no dash

    def test_control_characters_and_line_breaks_become_one_line(self):
        assert clean_label("a\r\nb\tc\x00d  e") == "a b c d e"
        assert "\n" not in column_header("x\ny", "A", "l\rm")
        assert len(clean_label("x" * 1000)) == 160

    def test_formula_neutralisation_only_touches_labels_that_begin_dangerously(self):
        for dangerous in ("=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx", "＝x"):
            assert neutralise_text(dangerous) == "'" + dangerous
        for safe in ("IA (A)", "1+1", "x=1", "'=a", " =a", "Timestamp"):
            assert neutralise_text(safe) == safe

    def test_headers_are_unique_in_column_order_before_and_after_neutralisation(self):
        raw = ["IA (A)", "IA (A)", "IA (A)", "IB (A)"]
        assert unique_headers(raw, neutralise=False) == ["IA (A)", "IA (A) #2", "IA (A) #3", "IB (A)"]
        assert unique_headers(["IA (A)", "IA (A) #2", "IA (A)"], neutralise=False) == ["IA (A)", "IA (A) #2", "IA (A) #3"]
        collide = unique_headers(["=a", "'=a", "=a"], neutralise=True)                   # "=a" and "'=a" both neutralise to "'=a": still unique
        assert len(set(collide)) == 3 and collide[0] == "'=a" and collide[1] == "'=a #2"
        assert unique_headers(["=a", "'=a"], neutralise=False) == ["=a", "'=a"]          # XLSX keeps the exact label: explicit string cells need no prefix

    def test_negative_numbers_and_the_minus_inf_token_are_data_not_labels(self):
        assert value_texts("analog", [-12.5, None], [(1, "neg_inf")]) == ["-12.5", "-Inf"]

    def test_filename_part_is_ascii_and_bounded(self):
        assert safe_filename_part("STN_A / Rec 1?") == "STN_A-Rec-1"
        assert safe_filename_part("../../etc/passwd") == "etc-passwd"
        assert safe_filename_part("☃☃") == "table" and len(safe_filename_part("x" * 500)) <= 60
        assert safe_filename_part("CON:") == "CON"


class TestXlsxNumericRange:
    def test_ordinary_zero_and_negative_values_are_numeric(self):
        assert xlsx_cell_value(12.5) == 12.5 and xlsx_cell_value(-0.0) == 0 and xlsx_cell_value(0) == 0 and xlsx_cell_value(7) == 7
        assert xlsx_cell_value(2.2250738585072014e-308) == 2.2250738585072014e-308 and xlsx_cell_value(9.99999999999999e307) == 9.99999999999999e307

    def test_a_magnitude_excel_cannot_store_is_refused_not_substituted(self):
        for bad in (1.7976931348623157e308, -1.7976931348623157e308, 1e308, 5e-324, 1e-310, -2e-308):
            with pytest.raises(ValueError):
                xlsx_cell_value(bad)
