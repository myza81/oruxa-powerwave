# D3-UAT-001 - workspace-isolation follow-on (2026-12-27)

Separate record for the correction, the lifecycle audit, the failing-first spec and the updated candidate. Pointer in D3_UAT_001_HARDENING_AND_CANDIDATE_2026-12-27.md section 7. Nothing is pushed or deployed. DEV still runs b978a93b.

See the commit messages on fix/d3-uat-001-prep-entry-20261219 (f4c1ce82 and d0dfd246) for the technical description; the completion report on this turn records the candidate tip, the review ranges and the verification results.

## Correction

Two commits above 3c1ad5ce. frontend/index.html only; no backend, API or gate change.

- refreshAllSourceViews() captures (workspaceId, epoch) at the start and re-checks after each of its three awaits, bailing out without a write (not latestSourcesCount, not pendingLoaded, not the sidebar, not wwRdState) when the identity changed.
- A last-applied generation (wwRefreshGen / wwRefreshAppliedGen) orders concurrent refreshes against the same workspace; the applied counter is bumped only on an apply that lands.
- wwRdRetryPending() carries the same guard and only clears wwRdState.pendingRetry in its finally when that promise is still the current one. resetToNewWorkspace() clears wwRdState.pendingRetry on rotation.
- submitCsvUpload(), submitExcelUpload(), performRemovePreparationSource() and wwRdOpenPreparation() each capture (workspaceId, epoch) at the start and guard every post-await write.
- The existing per-workspace AbortController on GETs and the existing resetToNewWorkspace() state reset are untouched; the new guards close the specific window those defences do not cover.

## Lifecycle audit

Paths covered by the new guards: upload (CSV / Excel), full refresh, retry, removal and preparation open. openDataPreparationWorkspace() itself was already safe in practice (a stale A-id on B returns 404 and wwRdOpenPreparation() routes the failure to the guarded recovery), so widening the slice there is out of scope. No other confirmed defect was found in the audited paths.

## Failing-first spec

File: browser-tests/prep-entry-workspace-isolation.spec.js. Five tests. Driven by clicking for every workflow step. The only non-click action is one evaluate() of the still-wired startNewWorkspace() function (UX-3 removed the clickable trigger for the whole-workspace lifecycle operation; the confirmation modal, handler and lifecycle are untouched; precedent: prep-entry-hardening.spec.js B.3 reads currentWorkspaceId() through evaluate()).

- WS.1 A's held-successful preparation-list response does not land on workspace B. Pass before (existing abort), pass after.
- WS.2 A's stale failed response does not clear B's already-loaded pending list. Pass before (existing abort), pass after.
- WS.3 A's in-flight upload answer does not add A's file to B, does not navigate to Data Preparation on B, and does not surface the stale error UI on B. Pass before (natural 404 self-heal), pass after.
- WS.4 B can still load its own pending files after A's stale response is dropped (pendingLoaded must stay false for B). Pass before, pass after.
- WS.5 Two refreshes against the same workspace keep the result of the newer one and do not drop it. Fail before, pass after.

Only WS.5 is a strict fail-before because the four cross-workspace tests already pass on pre-fix code; defences in depth are kept in place. WS.1 to WS.4 are regression coverage.

## Results

Fixed code on d0dfd246: five of five pass on Chromium in 25.8 s. Failing-first run on the hardening tip with the production code reverted: one failed and four passed, exactly as the table above states. Pre-existing regression coverage unchanged: prep-entry-ui plus prep-entry-hardening plus d3-s3-prep-entry 22 of 22 passed, with 7 gate-open tests skipped. Full static test_frontend_*.py suite 2,439 of 2,439 pass.
