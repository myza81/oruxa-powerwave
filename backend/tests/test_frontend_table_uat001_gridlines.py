"""Static guard for S3 UAT refinement UAT-001 (Table Page Redesign, S4 slice): every data cell of the Table grid draws a vertical gridline on its
right edge -- the last column included -- from the shared border token, so the body matches the header's own right border. The rendered result
(1 px, alignment, themes, sticky / frozen / scaled scrolling) is covered by browser-tests/table-s4-uat001-gridlines.spec.js."""

from __future__ import annotations

import re
from pathlib import Path

CSS = (Path(__file__).resolve().parents[2] / "frontend" / "table-page.css").read_text(encoding="utf-8")


def _rule(selector: str) -> str:
    start = CSS.index(selector + " {")
    return CSS[start : CSS.index("}", start)]


def test_every_data_cell_has_a_right_border_in_the_shared_token() -> None:
    rule = _rule(".ww-tp-grid td")
    assert re.search(r"border-right:\s*1px solid var\(--panel-border\)", rule)
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", rule), "gridlines must use the theme token, not a literal colour"


def test_the_header_keeps_its_own_right_border_so_header_and_body_match() -> None:
    assert re.search(r"border-right:\s*1px solid var\(--panel-border\)", _rule(".ww-tp-grid th"))


def test_no_left_border_is_added_so_a_line_is_never_doubled() -> None:
    assert "border-left" not in _rule(".ww-tp-grid td")
    assert "border-left" not in _rule(".ww-tp-grid th")


def test_spacer_rows_stay_borderless_so_virtualisation_adds_no_line() -> None:
    assert re.search(r"border:\s*0", _rule(".ww-tp-spacer td, .ww-tp-spacer"))


def test_the_timestamp_cell_no_longer_declares_a_second_border_of_its_own() -> None:
    rule = _rule(".ww-tp-grid td.ww-tp-cell--time")
    assert "border-right" not in rule and "position: sticky" in rule
