"""Static regression checks for the calculated-channel Null Handling UI
(DEC-084 Calc Slice 3) and its channel-level traceability (Calc Slice 4:
the preview info strip's own Missing Data Handling/Method/Maximum Gap/
Local Mean Radius detail rows). Same source-text substring-assertion
pattern as test_frontend_rms_calculated_channel.py -- this repo has no
browser/DOM test runner for the single-file frontend (see browser-tests/
calculated-channel-null-handling.spec.js for the real-browser
counterpart, which exercises the actual live validation/create/manager-
display/preview-detail behavior end to end).
"""

from __future__ import annotations

from pathlib import Path


FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


def _source() -> str:
    return FRONTEND.read_text(encoding="utf-8")


def _function_body(source: str, signature: str, next_signature: str) -> str:
    start = source.index(signature)
    end = source.index(next_signature, start)
    return source[start:end]


def test_null_policy_config_matches_backend_wire_values():
    # Section 1: object keys are the wire values sent to the backend --
    # must match app.domain.calculated_channel.ALL_NULL_POLICIES exactly.
    source = _source()
    body = _function_body(source, "const WW_CC_NULL_POLICIES = {", "const WW_CC_ESTIMATION_METHODS = {")
    for policy in ("propagate_null", "treat_null_as_zero", "estimate_missing_data", "require_manual_value"):
        assert policy + ":" in body


def test_estimation_methods_config_excludes_pchip():
    # Section 2/22: only the four implemented methods are ever offered.
    source = _source()
    body = _function_body(source, "const WW_CC_ESTIMATION_METHODS = {", "const WW_CC_ESTIMATION_METHOD_ORDER")
    for method in ("hold_last", "nearest", "linear", "local_mean"):
        assert method + ":" in body
    assert "pchip" not in body

    order_line = source[source.index("const WW_CC_ESTIMATION_METHOD_ORDER"):source.index("\n", source.index("const WW_CC_ESTIMATION_METHOD_ORDER"))]
    assert "pchip" not in order_line
    assert '"hold_last", "nearest", "linear", "local_mean"' in order_line


def test_expression_text_for_is_not_altered_by_null_policy():
    # Section 20: null policy is calculation configuration, never part
    # of the formula text itself. Bounded to the function's own closing
    # brace (not the next signature) so the FOLLOWING function's own
    # comment block -- which legitimately explains why it is separate
    # from this one -- is never accidentally included in the check.
    source = _source()
    # DEC-117 Amendment 2: the formula renderer (text and HTML) is
    # wwCcExpressionFor(); wwCcExpressionTextFor() is a one-line wrapper.
    start = source.index("function wwCcExpressionFor(calc, html)")
    end = source.index("\n        }", start) + len("\n        }")
    body = source[start:end]
    assert "null_policy" not in body
    assert "estimation_method" not in body


