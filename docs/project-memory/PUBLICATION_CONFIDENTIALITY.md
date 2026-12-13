# Publication Confidentiality — Owner Recordings and Recording-Derived Evidence

Introduced 2026-12-06 with the publication-safe Table Page Redesign S0–S3 branch and approved by the owner the same day as [DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default). Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[PROPOSAL]` suggested and awaiting owner approval, `[OPEN]` unresolved.

This repository is public. Actual disturbance recordings are owner-confidential, and so is anything derived from them that identifies a substation, circuit, recorder or event, or that reproduces real operational timestamps or sample values.

## 1. Principles

`[DECISION]` (owner, 2026-12-06; [DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default))

1. Actual engineering recordings remain private by default and are never committed.
2. Actual recording-derived screenshots, numerical evidence and operational identifiers (substation, circuit, recorder and event identifiers, real operational timestamps, real sample values) remain private by default. They are kept on the developer's machine or in a private archive outside the repository.
3. Public repository evidence uses synthetic or appropriately anonymised data (neutral labels such as Recording A, B, …) unless explicit publication authorisation has been obtained for the specific material.
4. Private engineering data is supplied to tests and diagnostic scripts through local configuration — an environment variable, or a private file kept with the data — never through the repository. Such tests skip when the configuration is absent, so CI never needs the data.
5. Confidentiality checks cover the **complete unpublished commit history** before publication: every introduced or modified file version, the commit messages and the objects a push would send, not only the final working tree. Deleting a file in a later commit does not remove it from the history that is pushed.

Supporting practice (applied in S0–S3): redaction removes confidential detail only — engineering decisions, acceptance criteria, regression results, governance requirements and anonymised aggregate findings are preserved.

`[PROPOSAL]` (not decided) Candidate follow-ups: add a short rule to [AGENTS.md](../../AGENTS.md); add an ignore pattern for a private evidence folder.

## 2. Applied to the Table Page Redesign S0–S3 stack

`[DECISION]` (owner, 2026-12-05; publication approved 2026-12-06)

- **Withheld (26 files, never committed on this branch):** the four S0 recording-derived text evidence files (D2, D4 and the two performance baselines), and from S3 the 17 screenshots, the numerical-readability and timestamp-presentation evidence and the three performance evidence files. The originals are retained in a private archive outside the repository. The S0–S3 records say so wherever they referred to these files.
- **Redacted:** in the documentation lines introduced by S0–S3, recorder identifiers became "Recording A–G" (the mapping is private), the event description was generalised, real sample values and timestamps were removed, and local developer and organisational paths were removed or made relative. Anonymised aggregate recording characteristics (row and channel counts under neutral labels) and performance measurements were kept, by owner decision.
- **Kept:** the synthetic evidence (S1 layout screenshots and measurements, S2a and S2b screenshots, the S2a golden file) and every test, fixture and diagnostic that uses synthetic data.
- **Commit identifiers:** the S0–S3 records cite the commits of the private development stack (for example "S2b `e460ebe`"). This branch replays them under different identifiers with identical application code; treat those identifiers as historical slice labels, not as references that resolve in this repository. Retaining them is an owner decision. The mapping is kept privately.

## 3. Private test-data configuration contract (Variant B)

The owner-data specs `table-redesign-s0-performance.spec.js`, `table-s3-performance.spec.js` and `table-s3-evidence.spec.js` no longer name recordings. They read `browser-tests/support/table_reference_recordings.js`, which loads a private JSON file:

- Location: `table_reference_recordings.json` inside the reference directory (`TABLE_S0_REFERENCE_DIR` / `TABLE_S3_REFERENCE_DIR`), or the path in `TABLE_REFERENCE_RECORDINGS_FILE`.
- Shape and roles: [table_reference_recordings.example.json](../../browser-tests/support/table_reference_recordings.example.json) (a template with placeholders). Recording A is the smallest recording of a multi-recorder event, E a long one, F the widest, G the longest; B, C and D are further short recorders of the event.
- Without a reference directory, or with an incomplete or unreadable configuration, the specs skip with a message naming the reason. The real file is never committed.
- The diagnostic scripts under `scripts/diagnostics/` already take a folder or file arguments (`--reference-dir`, `<file.cfg>`); they contain no recording names.

## 4. Pre-publication checklist

1. Enumerate every commit in the range to be pushed and scan each added line of every file version for recorder, substation and circuit identifiers, event dates and stems, real timestamps and sample values, usernames, local and organisational paths, credentials and addresses.
2. Check binary assets (screenshots) by their provenance (synthetic generator or owner data) and by viewing representative images; check PNG metadata.
3. Confirm that the blob identifiers of every withheld file are unreachable from the commits to be pushed.
4. Review commit messages.
5. Run a dry-run push and confirm it would publish only the intended reference.
6. Distinguish newly introduced exposure from information already reachable through the existing public history.

## 5. Open items

- `[OPEN]` Older evidence already on `main` (several hundred screenshots from earlier slices) predates this principle and was **not** reviewed here. It needs its own confidentiality review; nothing was rewritten or removed.
- `[OPEN]` The `AGENTS.md` rule and the ignore pattern listed in section 1 remain proposals.
- `[OPEN]` Public evidence for S3 on synthetic or anonymised data could be regenerated if the owner wants screenshots in the public record; the original S3 screenshots stay private.

## 6. Baseline for future development

`[DECISION]` (owner, 2026-12-06) The sanitised lineage — branch `uat/dev-table-s3-20261205`, based on `main` `930c782` — is the approved publication and future integration baseline for the Table redesign. UAT corrections and S4 onward descend from it. The original private S0–S3 stack and its private evidence are historical archives: they are preserved, and they are not merged back into the published lineage.

## 7. Private deny-list mechanism and the S6 classification (2026-12-12)

`[DECISION]` (owner, 2026-12-12) The deny-list lives in a durable private directory **outside every repository and worktree**, readable only by the local user, backed up privately, never committed or copied into public documentation, and not shared through an unsecured directory. `scripts/publication_confidentiality_scan.py` finds it through `--denylist FILE` or the `PUBLICATION_SCAN_DENYLIST` environment variable; no path is hard-coded or published. **A missing, unreadable or empty list ends the scan with exit status 2 and an explicit message, never with a clean result**; `--no-private` scans the generic rules only and prints that it is not a full check. The relocated copy was verified byte-identical to the original (SHA-256).

Classification of the scan from `origin/main` (`930c782`), performed against the actual remote refs (`git rev-list --remotes`), sanitised (no term is reproduced):

* `origin/main..HEAD` is 97 commits: **84 are already reachable from remote refs** (the published S3 to S5 UAT branches); **13 are on no remote ref and are exactly the proposed push set** (`f91e898..HEAD`).
* The raw scan reports 3,019 hit lines of **16 distinct private terms**, no generic-rule hit, and 51 binary items (all in already-published commits). Under the `origin/main` baseline 13 of the 16 terms are already present in `origin/main`'s own tree (in 11 to 839 files each): short common words and tokens that the substring matching of the deny-list catches (false positives). The other 3 are absent from `origin/main`: two are project slice or governance labels (a decision identifier and a slice-file prefix) and one is a slice-range label in a commit message; all three occur only in the already-published S3 to S5 UAT branches. These are the 172 items.
* **The 13 proposed commits** hit 11 of those 16 terms; **all 11 already occur in the trees of the remote refs** (10 also in `origin/main`), none is new to the public history, and **no term occurs in the proposed commits that occurs in no remote ref**. From their masked context none identifies a recording, a substation, a circuit, a recorder, an event, a person or a path.
* **Verdict:** category 1 (already published) for the 172 items; no category 2 (newly introduced) item; the content classed 3 (harmless or false positive) is, to the extent that this is a judgement made from masked context, all of it. `[OPEN]` Previously published is not automatically authorised: the owner may review the deny-list for terms that are generic words (they only generate noise) and the already-published occurrences of any real identifier **as part of the main-integration gate**, which this record does not close. `[OPEN]` The 51 binary evidence items in the published S3 and S4 stacks keep their earlier provenance review.

## 8. Historical confidentiality assessment — sanitised status (2026-12-13, S9)

`[DECISION]` (owner, 2026-12-13, [DEC-221 Amendment 35](DECISIONS.md), D-5) The private provenance assessment is approved; **the mandatory owner clearance gate is retained**. The detailed register and summary are kept in the private evidence directory outside every repository; nothing below reproduces a term, identifier or path. The 2026-12-13 summary is in [TABLE_PAGE_REDESIGN_S9_1_2026-12-13.md](TABLE_PAGE_REDESIGN_S9_1_2026-12-13.md), section 14.

`[FACT]` Fresh scan of `origin/main..HEAD` against `origin/main` (`930c782`), existing fail-closed policy: three distinct terms (project / governance labels) in 81 commits, no generic-rule finding; 51 binary items. Binary items: no actual recording found, none unknown; 17 synthetic with generator evidence and visual review, 34 synthetic with generator evidence only; explicit owner authorisation on record for 26 (S1, S2a, S2b), none for the 25 S4 items. `[OPEN]` The gate is not cleared: owner acceptance of the dispositions is required.

`[FACT]` The scanner reads added lines through `git show`, which yields nothing for a file git classifies as binary (a text file with a NUL byte near its start; 11 historical versions of `HANDOFF.md`). A supplementary text-mode run (a copy outside the repository) found no newly introduced exposure, and 27 generic local-path lines that already exist verbatim in `origin/main`'s `HANDOFF.md`. `[PROPOSAL]` correct the scanner to force text mode, and decide whether those lines are redacted going forward; no history rewrite is proposed. Generic rules are never baselined, so such lines in files outside a scanned range stay invisible to the scanner.

`[DECISION]` (owner, 2026-12-13, [DEC-221 Amendment 36](DECISIONS.md)) The scanner's binary-classification blind spot is accepted as a legitimate safeguard defect and is **corrected** (S9-2, [TABLE_PAGE_REDESIGN_S9_2_2026-12-13.md](TABLE_PAGE_REDESIGN_S9_2_2026-12-13.md) section 3): git-binary-classified files are assessed; text is scanned in text mode and reported; declared binary evidence is listed as before; anything else is `unassessable-binary-content` and refuses clearance; printed paths are masked; the rules and the fail-closed deny-list behaviour are unchanged. The corrected scan of the local history finds the same three project / governance labels and the 27 inherited local-path lines already public in `origin/main`, **no newly introduced exposure** and nothing unassessable. All 51 binary evidence items have now been individually viewed (synthetic, nothing sensitive observed; 26 covered by the 2026-12-05/06 owner decision, 25 S4 items without an explicit owner authorisation). **The gate is not cleared by the scanner's completion or by this review.**

## 9. Owner dispositions of the historical review and the corrected scanner (2026-12-13, S9 closure)

`[DECISION]` (owner, 2026-12-13, [DEC-221 Amendment 37](DECISIONS.md)) Retained: the 26 previously authorised PNG evidence versions. Authorised: retention of the 25 S4 PNG evidence versions, on the basis of the completed synthetic provenance and the individual visual review of all 51 versions. Accepted as non-confidential: the three reviewed project / governance labels. Done: forward-only redaction of the 27 inherited local-path lines in `HANDOFF.md` (19 lines; no generic match remains in that file). Retained: the historical exposure record. Not done and not authorised: any rewrite of published history, any removal of historical evidence. The scanner hardening (binary-classified text, stray NUL bytes, UTF-16, added lines beginning with plus characters, renamed files, masking of private terms in printed paths, refusal for unassessable binary content) is accepted; the corrected scanner is used for every later publication gate; no further scanner refactoring is authorised.

`[DECISION]` These dispositions are **not** blanket authorisation to publish future recordings or evidence. The final DEC-222 scan over the complete intended publication history remains mandatory, and new, unresolved or unassessable content stays fail-closed. The supporting private assessment is kept in the private evidence directory.

`[OPEN]` A tree scan of the current branch finds generic local-path, cloud-storage-path and e-mail matches in 45 further tracked files (1,079 matches), identical in `origin/main` and therefore inherited, not introduced here; they are outside the authorisation above and were not changed. Disposition `[PROPOSAL]`: see [TABLE_PAGE_REDESIGN_S9_CLOSURE_2026-12-13.md](TABLE_PAGE_REDESIGN_S9_CLOSURE_2026-12-13.md) section 4. Matches already in `origin/main` lie outside every scanned range, so only a tree scan reveals them.
