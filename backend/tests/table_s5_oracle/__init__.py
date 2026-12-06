"""Table Page Redesign, Slice S5a-0 -- the independent validation foundation for synchronised tables.

TEST SUPPORT ONLY. Nothing here is production code, nothing here is imported by the application, and nothing here implements the S5
synchronisation engine: it is the reference the S5a-1 engine will be compared against.

Two reference levels, deliberately kept apart (owner direction, S5a-0 section 13):

* Oracle A (`oracle_a`) -- SOURCE-LEVEL MATHEMATICAL TRUTH. What a synthetic source file says, in exact rational arithmetic, and what the
  importers retain of it. It imports nothing from `app`. Its output is the evidence for importer precision loss, derived-anchor rounding
  and float conversion effects.
* Oracle B (`oracle_b`) -- CANONICAL SYNCHRONISATION TRUTH. Given each recording's canonical integer-nanosecond keys (the existing S3 / S4
  composition, re-stated independently in `canonical`), the expected synchronised union, the missing cells, windows, inclusive ranges,
  nearest-row navigation and refusals. It also imports nothing from `app`.

`verify` holds a second, brute-force implementation and the property checkers used to test the oracle itself. Cross-checks against the
production code live in the test modules, never here.
"""
