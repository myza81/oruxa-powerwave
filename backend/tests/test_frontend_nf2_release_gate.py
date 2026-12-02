"""NF-2 -- the nominal-frequency control is behind a release gate and is the only frontend user of the NF-1 endpoint.

Static checks over the shipped frontend files. The behaviour (gate off, gate on, every state) is covered end to end by
`browser-tests/nf2_recording_details_nominal_frequency.spec.js`; these tests make the *default* impossible to flip by accident:
the checked-in runtime configuration never turns the control on, the container entrypoint emits the flag only for an explicit DEV variable
(NF-3I; its behaviour is tested in `test_frontend_entrypoint.py`), and nothing but the one gate function reads the flag.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
INDEX = (FRONTEND / "index.html").read_text(encoding="utf-8")
GATE_FLAG = "nominalFrequencyOverride"


def _nf_block() -> str:
    start = INDEX.index("// NF-2: recording-level nominal frequency")
    return INDEX[start:INDEX.index("// NF-2-BLOCK-END", start)]


def test_the_checked_in_runtime_config_does_not_enable_the_control():
    config = (FRONTEND / "config.js").read_text(encoding="utf-8")
    assert GATE_FLAG not in config
    # RMS R5: the one flag the checked-in (local development) configuration carries is the RMS display release flag
    assert re.findall(r"featureFlags:\s*\{([^}]*)\}", config) == [" rmsDisplay: true "]


def test_the_container_entrypoint_emits_the_flag_only_behind_the_explicit_dev_variable():
    scripts = list((FRONTEND / "docker-entrypoint.d").glob("*"))
    assert scripts, "entrypoint scripts not found"
    for script in scripts:
        text = script.read_text(encoding="utf-8")
        mentions = GATE_FLAG in text or "featureFlags" in text
        if script.name != "10-powerwave-config.sh":
            assert not mentions, script.name
            continue
        assert mentions
        # the emit line sits inside the branch guarded by the parsed variable, and the same script refuses any non-development environment
        emit = text.index(GATE_FLAG)
        guard = text.rindex('if [ "$NF_OVERRIDE" -eq 1 ]; then', 0, emit)
        assert text.index("fi", emit) > emit > guard
        assert "NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED" in text
        assert '[ "$ENVIRONMENT" != "development" ]' in text and "exit 1" in text


def test_the_flag_is_read_in_exactly_one_place_and_only_the_boolean_true_opens_it():
    reads = [m.start() for m in re.finditer(GATE_FLAG, INDEX)]
    assert len(reads) == 2, "one definition comment/read pair expected"          # the header comment and the single read
    gate = re.search(r"function wwNfEnabled\(\) \{(.*?)\n        \}", INDEX, re.S).group(1)
    assert "=== true" in gate and GATE_FLAG in gate
    assert "POWERWAVE_CONFIG" in gate


def test_the_gate_guards_the_only_entry_point_into_the_control():
    uses = [m.start() for m in re.finditer(r"wwNfEnabled\(\)", INDEX)]
    assert len(uses) == 2                                                         # the definition and the one call
    assert 'right.push(wwNfEnabled() ? wwRdNfSectionHtml(s) : row("Nominal frequency", nomFreq));' in INDEX
    # the section builder is reachable only through that call, and is the only thing that starts a request
    assert len(re.findall(r"wwRdNfSectionHtml\(", INDEX)) == 2
    assert len(re.findall(r"wwRdNfEnsure\(", INDEX)) == 2                          # definition + the section builder


def test_the_control_uses_only_the_nf1_endpoint_and_no_other_frequency_authority():
    block = _nf_block()
    urls = re.findall(r'"/sources/"[^;]*?"(/[a-z-]+)"', block) + re.findall(r'"(/nominal-frequency)"', block)
    assert set(urls) == {"/nominal-frequency"}
    assert len(re.findall(r"fetch\(", block)) == 2                                # one read, one write
    assert "reference_frequency_hz" not in block and "nominal_frequency_hz" not in block


def test_no_other_part_of_the_page_reads_the_control_state():
    outside = INDEX.replace(_nf_block(), "")
    names = re.findall(r"\bwwRdNf\w*", outside)
    # the only references outside the block: the row call, and the three invalidation hooks
    assert sorted(set(names)) == ["wwRdNfInvalidate", "wwRdNfSectionHtml"], sorted(set(names))
    assert names.count("wwRdNfInvalidate") == 3 and names.count("wwRdNfSectionHtml") == 1


def test_the_control_carries_no_explanatory_paragraph_once_the_consumers_are_migrated():
    # UAT refinement (owner, 2026-11-28): the scope text lives in the project records, not under the row. Nothing of it may remain on the page.
    block = _nf_block()
    assert "const WW_NF_CONSUMERS_MIGRATED = true;" in block                       # NF-3I: the calculations honour the setting (the gate is unchanged)
    for gone in ("Used by this recording", "frequency-based calculations and analyses", "Not used by automatic per-unit base evidence",
                 "natively analysed oscillation", "WW_NF_SCOPE_TEXT", "wwRdNfScopeHtml", "ww-rd-nf-scope", 'data-ww-nf-notice="scope"'):
        assert gone not in INDEX, gone
    # the only static note left is the original NF-2 preview line, behind the unmigrated flag at its two sites (never rendered while it is true)
    assert block.count("if (!WW_NF_CONSUMERS_MIGRATED)") == 2
    assert block.count("Preview: calculations do not use this setting yet.") == 2


def test_the_contextual_notices_are_retained():
    block = _nf_block()
    for needle in ('data-ww-nf-notice="unusable"', 'data-ww-nf-notice="error"', 'data-ww-nf-flag="assumed"', "data-ww-nf-detail",
                   "choose Manual to enter a value for frequency-based calculations", "Enter a frequency between"):
        assert needle in INDEX, needle
    assert block.count('data-ww-nf-notice="unusable"') == 1


def test_a_block_with_nothing_visible_takes_no_row():
    # an empty block, or one holding only the empty error container the input is described by, is display:none (no extra grid row, no gap); the
    # stylesheet selects the container by class, never by the control's own identifiers (see test_no_other_part_of_the_page_reads_the_control_state)
    assert ".ww-rd-nf-block:empty, .ww-rd-nf-block:has(> .ww-rd-nf-error-slot:empty:only-child) { display: none; }" in INDEX
    assert '<div id="wwRdNfError" class="ww-rd-nf-error-slot">' in INDEX and 'aria-describedby="wwRdNfError"' in INDEX


def test_the_existing_nominal_frequency_readers_of_the_page_are_untouched():
    # NF-2 adds no consumer migration: the calculated-channel builder still reads the imported value from the inventory.
    assert "nominalFrequency: data.source.nominal_frequency" in INDEX
    assert "wwRdNf" not in INDEX[INDEX.index("nominalFrequency: data.source.nominal_frequency") - 400:
                                 INDEX.index("nominalFrequency: data.source.nominal_frequency") + 400]
