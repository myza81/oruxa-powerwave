# D3-UAT-001 - consistent async lifecycle contract (2026-12-27)

Status: Owner-authorised correction implemented and verified locally on the fix branch. Pointer from the companion records D3_UAT_001_HARDENING_AND_CANDIDATE_2026-12-27.md and D3_UAT_001_WORKSPACE_ISOLATION_2026-12-27.md. Nothing is pushed or deployed. DEV still runs b978a93b.

## 1. Lifecycle contract

Documented inline in frontend/index.html alongside the generation counters.

- Operation identity. Every long-running operation captures a (workspaceId, epoch) tuple at the start.
- Workspace ownership. An operation owns its workspace iff the current workspaceId and epoch still match the captured ones at the moment of any state or DOM write; otherwise it has lost authority.
- Applying responses. A successful response is applied only within the authoritative workspace. A partial success (one list OK, the other null) applies the OK part and leaves the last-known-good for the null part. A failed, superseded or obsolete response makes no state write, DOM write, navigation, or busy-UI change.
- Generations. Each list carried by a multi-list operation has its own last-applied generation, bumped only on a non-null apply, so a newer refresh failing on one list does not shadow an older refresh's success on that same list. Rendering operations and the preparation-open operation carry their own sequence numbers so a newer call can preempt an older call parked at an earlier await inside the same workspace.
- Clear Waveforms. wwClearWorkspace() bumps ww.epoch without rotating the workspace. Every operation that includes epoch in its tuple observes the bump and returns early. An operation that modifies busy UI (currently wwDataPrepConvert) restores that UI on early-return when the page still owns the operation's source, so no UI is stranded.

## 2. Addressed defects

- Defect 1 (refresh failure ordering). refreshAllSourceViews() tracks wwRefreshSourcesAppliedGen and wwRefreshPreparationAppliedGen independently, bumping each only on a non-null apply. Partial success applies the OK list and keeps the last-known-good for the null list. latestSourcesCount is derived from applied state; wwRdSetPending() receives the applied recording list, not a potentially-dropped sources snapshot.
- Defect 1-extension (post-render stale apply, closure of ac92ff58). The per-list last-applied generations are now bumped ONLY at their commit sites, AFTER a final authority + generation re-check. An older refresh that parks inside wwRenderWorkspaceRecordings() and unparks after a newer refresh has committed finds the newer generation already higher than its own and skips both its wwRdState.sources write and its wwRdSetPending() call. latestSourcesCount is computed from the CURRENT applied state so the count stays honest after the committed write.
- Defect 2 (renderer isolation). wwRenderWorkspaceRecordings() takes a per-call sequence number plus (workspaceId, epoch) and re-checks after every internal await. The check runs BEFORE the reconcile-cache loop (a stale sources snapshot would otherwise delete a newer render's cached channels) and BEFORE the DOM write. A superseded render still returns anyNewlyFetched.
- Defect 3a (preparation open isolation). openDataPreparationWorkspace() takes a per-call sequence number and re-checks after every internal await. A superseded open returns { superseded: true } (precedent in the codebase around line 35500). wwRdOpenPreparation() treats that as a no-op: no navigation, no error UI.
- Defect 3b (convert cross-workspace). wwDataPrepConvert() captures (workspaceId, epoch, wwDataPrep.sourceId) at start and guards every post-await branch (response, json, ok/error, refresh, navigation). A revoked convert restores the Convert button and clears the busy status when the page still owns this source, so no UI is stranded.

## 3. Boundaries

- Backend, API, feature gate, native-ingestion, product behaviour and test contract are unchanged. The only production file touched is frontend/index.html.
- The existing powerwaveWorkspaceReadController abort on GETs and the existing resetToNewWorkspace() state reset are left in place and are the first line of defence; the new guards are belt-and-braces inside each operation.
- No change touches Calculated Channels IC03 / 2G or sidebar-navigation redesign code.

## 4. Verification

- Failing-first spec: browser-tests/prep-entry-lifecycle.spec.js. Five scenarios map to the four defects (3a and 3b are separate). Each test is cancellation-independent: no reset is used as the invalidator; defect 3b uses a reset AFTER the POST response was read, so the convert's remaining lifecycle is the only thing exposed by the reset.
- Full cross-browser or multi-hour regression suites are not re-run unless a finding would justify it; proportionate verification has been the standing rule for this slice.

## 5. Open docs follow-up

- The B.3 "environmental hiccup" note in D3_UAT_001_HARDENING_AND_CANDIDATE_2026-12-27.md's reconciliation note was not re-verified by an isolated 364231c3 run this round because the Playwright test servers from an earlier run still hold :8000/:8101/:8102. The classification B.3 pass-before / pass-after remains the authoritative claim (the git diff 364231c3..7bf952b5 around performRemovePreparationSource confirms that section A's hardening did not touch the removal code path, so B.3 cannot be an artefact of section A's fix).
