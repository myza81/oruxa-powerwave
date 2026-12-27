# Proposal — Historical-commit sanitisation for publication of the Calculated Channels Slice 2G integration

Status: PROPOSAL, awaiting owner approval. Not implemented. Not authorised to execute.
Prerequisite for push, merge-to-main or deployment of the integrated candidate.

## Why this is needed

Sanitisation of the final working tree alone is not sufficient for DEC-222 publication confidentiality (section 1, principle 5): the scan covers "the complete unpublished commit history ... every introduced or modified file version". After the current-tree sanitisation commit `b6106951`:

- The ORIGINAL scan at HEAD = `b6106951` (75 commits in `b978a93b..HEAD`, recorded in `SANITISE-after-history.txt` on 2026-12-27 07:24) reported **54 findings** in intermediate commits. The CURRENT historical scan at HEAD = `ca192c8c` (80 commits) and at HEAD = `c1a7c0f7` (77 commits, the owner-accepted tip) reports **57 findings** in the same intermediate range. The 54→57 delta is three findings, ALL introduced by the pre-H1 docs commit `754e0236` on two edited lines (`CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md:10` and `CURRENT_STATE.md:18`); the H1 branch adds zero (`c1a7c0f7..HEAD` scanned with baseline `c1a7c0f7` = 0 findings). The 54-figure is preserved verbatim as the historical snapshot in its scan file; the 57-figure is the authoritative current count. Category totals at 57: 39 drive-absolute paths, 2 Windows user-profile paths, 1 unix-home path, 11 occurrences of one deny-list term and 4 of another; the earlier "40 / 2 / 1 / 11 / 3 + 1 commit message" prose was a double-count of one line that is both a drive path and a term-A occurrence, and the correct count for term-B is 4 (not 3); the terms themselves are not named per DEC-222.
- The earlier draft counted one line as a separate "`.json` filename substring" finding; the independent review (L1) established that was a misreading of the scanner's path-masking output. The actual finding on that line was the `note` content of `frontend/assets/icons/manifest.json`, already sanitised at `b6106951`. No separate filename finding exists; the standard filename at `b978a93b` is unchanged.
- The findings cluster in 2G-era commits, led by `ffb1f202` (11), `c24831d8` (5), `aabcf66c` (5), `cc4f8c6f` (3), `b9824f79` (3), `9972e8fd` (3).
- The final tree itself scans **clean** against `b978a93b`.

The owner's task for 2026-12-27 explicitly reserves history remediation: *"If historical sanitisation requires rewriting commits, prepare a separate proposal for owner approval. Do not rewrite the accepted branch or its baseline."*

## Options

### Option A — Squash-merge the integration branch onto a fresh base at publication time

At push time, create a single commit on a new branch from `b978a93b` whose tree is the sanitised final tree of the CORRECTED candidate (the H1 corrections branch `fix/cc-h1-creation-attempt-identity-20261227`, which is additive to the owner-accepted tip `c1a7c0f7` and records the independent review's H1 fix; the exact tree is re-scanned and recorded at push time, not pinned inside this proposal, since any tree hash written into the proposal goes stale the moment the proposal is edited). The author, message and timestamp are controlled explicitly; no information from the intermediate commits is published. The 2G engineering history remains in the local annotated tag `calculated-channels-2g-owner-accepted-integrated-20261227` (at `c1a7c0f7`) for the local record and for the independent reviewer; the H1 corrections live on their separate branch, which does NOT move the accepted tag.

- Keeps the DEC-222 principle intact: no exposed file version is ever reachable through a published ref.
- Preserves engineering meaning: the published commit message summarises the integration; the record in `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md` and the review package carry the narrative.
- No rewrite of the local accepted branch.
- The independent (Codex) reviewer still reviews the actual integration work, via `b978a93b..calculated-channels-2g-owner-accepted-integrated-20261227` (local) or the equivalent ranges in the private worktrees; the squash is a publication-only step.
- **Cost:** the public history records one commit for the whole integration, not the per-step record.

### Option B — Rebuild the integration locally on a fresh branch with squashed, sanitised sub-slices

Replay the integration as a short series of sanitised commits on a new branch from `b978a93b`: the merge of the (sanitised) 2G source, the production glue fix, test corrections, documentation and sanitisation, each a single commit, each with a clean message. Then verify the verification cycle on the new tip and publish that branch.

- Preserves logical granularity for the public reader.
- Re-runs comprehensive verification at the final branch. No shortcut.
- Does NOT touch `integration/calculated-channels-2g-on-d3-gate-20261219` or any accepted baseline tag; the new branch is additive.
- **Cost:** re-running the comprehensive verification cycle (backend + static, browser chunks, performance, cross-browser, D3-S3 gated).

### Option C — Interactive rebase of the accepted branch

Not recommended. The owner's rule in task section 3 forbids rewriting the accepted branch.

### Option D — withdrawn

Earlier drafts of this proposal asked for an allowance or a rename of the `frontend/assets/icons/manifest.json` filename on the strength of a historical-range finding. The independent review (L1) established the earlier interpretation was wrong: the scanner masks the path in its printed finding, and the actual finding on that line was the `note` content, already sanitised at `b6106951`. The final-tree scan is clean with ZERO allowances. The standard `manifest.json` filename exists at the pinned base `b978a93b` and is unchanged. **No allowance is sought and no rename is proposed.** Any genuine future filename finding will be reviewed on its own exact evidence and rule, separately.

## Recommendation

**Option A** for publication, carried out at push time, in a new branch. The accepted integration branch and tag stay local and immutable.

## Procedure, when authorised

1. Owner authorises publication and the squash approach.
2. Record the exact tree to publish by re-scanning, at that moment, the tip of `fix/cc-h1-creation-attempt-identity-20261227`. Capture its tree SHA into `.local-data/cc-int-evidence/` evidence, not into this proposal.
3. Create a new branch at `b978a93b`: `git switch --detach b978a93b && git switch -c uat/dev-cc2g-<date>`.
4. Set the working tree to the recorded sanitised tree of the H1-corrected tip: `git read-tree <recorded-tree> && git checkout-index -a -f`.
5. One commit on top: `git commit --allow-empty -m "<prepared message>"`.
6. Re-scan `b978a93b..<new tip>` with `--baseline b978a93b --denylist <private deny-list>`: expect 0 findings.
7. Re-run the comprehensive verification cycle on the new tip (the sanitisation did not change the backend, the static guards, 23 of 25 docs, or the test logic; the two sanitisation production edits were a comment in `index.html` and a note string in `manifest.json`, and the H1 correction is confined to the reviewed-create path in `backend/`; see the integration record, section 7, "what previous verification evidence remains applicable").
8. Linux CI / Docker: §10 of the integration record.
9. Deployment: DEV through the manual `workflow_dispatch`; PROD manual per DEC-036. Separate authorisation each step.
