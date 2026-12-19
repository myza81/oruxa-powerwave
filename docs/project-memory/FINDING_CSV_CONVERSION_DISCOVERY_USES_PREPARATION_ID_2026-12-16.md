# Finding — CSV/Excel conversion runs post-upload discovery with the preparation source id (2026-12-16)

Status: **confirmed; recorded as a separate corrective task (owner, 2026-12-16); not fixed; no change is authorised.** It is deliberately NOT part of D3-S3 and is retained for a separate, targeted correction and verification. D3-S3 leaves it exactly as found (an index recording converted from CSV/Excel shows no Measurement Groups until discovery runs lazily, like every other CSV/Excel recording). Raised during D3-S2; kept separate from the D3 work. Format follows the change-governance rule (Issue, Evidence, Proposed solution, Benefits, Risks, Expected impact).

## Issue
After a CSV/Excel preparation source is converted, the route runs the shared post-upload preparation (`prepare_workspace_source`: Measurement Group discovery, Engineering Context discovery, automatic per-unit bases) with the **preparation** source id. The converted recording is registered under a **new** id and the preparation session is removed, so each discovery step raises `SourceNotFoundError`, which `prepare_workspace_source` catches and logs. The conversion itself succeeds and nothing is shown to the user.

## Evidence
* Call site: `backend/app/api/v1/preparation_sources.py`, `post_convert_preparation_source`: `prepare_workspace_source(workspace_id=workspace_id, source_id=source_id, ...)` after `metadata = convert_preparation_source(...)`; the new id is `metadata.source_id`. Introduced by `a3d02455` (2026-09-23, "centralize post-upload workspace preparation"); unchanged since, including on the DEV baseline `a964f1fe`.
* Empirical (scratch test on the D3 branch, since deleted): a CSV with three Voltage and one Current channel converted through the API gave **0** measurement groups afterwards, with two logged errors ("Measurement Group discovery failed", "Engineering Context discovery failed", both `SourceNotFoundError`). Calling `prepare_workspace_source` with the new id for the same recording created **2 groups and 1 engineering context** (`auto_bases_configured` was 0 for that file).
* Mitigation already in the product: the Analysis workspace and Compliance bootstrap discovery themselves for any loaded source that no context or group covers (`wwAnalysisDiscoverUncoveredSources`, the Compliance group bootstrap), and the Measurement Groups panel has a manual Suggest.
* COMTRADE and BEN uploads pass the new id and are not affected.

## Actual impact
Converted CSV/Excel recordings do not get groups or contexts at import time. Pages that bootstrap for themselves (Analysis, Compliance) recover them silently on first use. Anything that expects groups or contexts to exist already after import, or that relies on the automatic per-unit bases (only for Voltage/Current channels with the right context), would not see them for CSV/Excel until one of those pages has run. No data is lost and no value is wrong; the effect is a missing or late setup step. The log carries an error entry for every such conversion.

## Proposed solution (not applied)
Pass `metadata.source_id` to `prepare_workspace_source`, with a test asserting that groups/contexts exist right after conversion.

## Benefits
Import-time setup identical to COMTRADE and BEN; no spurious error logs.

## Risks
CSV/Excel recordings would start receiving automatic groups, contexts and per-unit bases at import, which changes what an engineer sees for those files and may touch frozen baselines or approved-change manifests; wrongly auto-created groups on loosely-labelled CSV channels are possible. Needs owner approval before any change.

## Expected impact
One argument in one route plus tests; behaviour change limited to CSV/Excel conversions.

## Addendum 2026-12-17 - the `SourceNotFoundError` logged during the D3-S3 browser run (read-only investigation; nothing changed)

The Playwright server log of `d3-s3-waveform.spec.js` (9 tests passed) contained `SourceNotFoundError: No source '...' in this workspace.` entries, logged by `prepare_workspace_source` ("Shared post-upload preparation: Measurement Group discovery failed ..." and "... Engineering Context discovery failed ...", each with "the upload itself is unaffected").

**Classification: this finding, not a new issue and not a D3 regression.**
* Count: 36 matching lines = 9 distinct source ids x 2 failing steps (Measurement Group and Engineering Context discovery) x 2 lines each. The spec makes exactly nine CSV conversions through `POST .../preparation-sources/{id}/convert` (`createIndexRecording` in the six `beforeEach` tests, the Row-order test and the two-recording test, which runs twice). The COMTRADE upload in the two-recording test (`POST .../sources`, which passes the new id) produced no entry. No auto-base failure was logged.
* Cause: unchanged call site. `post_convert_preparation_source` still calls `prepare_workspace_source(source_id=source_id, ...)` with the preparation id after `convert_preparation_source` has registered the recording under a new id. `git diff a964f1fe fb54424f` for that route adds only the `settings` dependency and the `index_recordings_enabled` argument to `convert_preparation_source` and the time-axis calls; the `prepare_workspace_source` call, `workspace_preparation_service.py`, `measurement_group_service.py` and `engineering_context_service.py` are identical to the live DEV code.
* Effect on D3: none. The conversion succeeds and the tests pass; the entries are logged noise of the known defect, now visible in the D3 browser spec because it converts CSVs.
* Not corrected; the correction remains a separate, unauthorised task.
