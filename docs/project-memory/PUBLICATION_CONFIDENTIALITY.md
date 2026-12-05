# Publication Confidentiality — Owner Recordings and Recording-Derived Evidence

Introduced 2026-12-06 with the publication-safe Table Page Redesign S0–S3 branch. Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[PROPOSAL]` suggested and awaiting owner approval, `[OPEN]` unresolved.

This repository is public. Actual disturbance recordings are owner-confidential, and so is anything derived from them that identifies a substation, circuit, recorder or event, or that reproduces real operational timestamps or sample values.

## 1. Principles

`[PROPOSAL]` (the wording awaits owner approval; the substance is the owner's 2026-12-05 direction for the S0–S3 publication)

1. Actual owner disturbance recordings remain private by default and are never committed.
2. Screenshots, text output and numerical evidence derived from actual recordings remain private by default. They are kept on the developer's machine or in a private archive outside the repository, not in `docs/project-memory/evidence/`.
3. Public evidence uses synthetic or appropriately anonymised data. Neutral labels (Recording A, B, …) replace recorder, substation and circuit identifiers; aggregate measurements may be published when they are sufficiently anonymised.
4. Private data reaches tests and diagnostic scripts through local configuration (an environment variable, or a private file kept with the data) — never through the repository. Such tests skip when the configuration is absent, so CI never needs the data.
5. Before a branch is published, the confidentiality check covers the **whole unpublished commit history**: every introduced or modified file version, the commit messages, and the objects a push would send — not only the final working tree. Deleting a file in a later commit does not remove it from the history that is pushed.
6. Redaction removes confidential detail only. Engineering decisions, acceptance criteria, regression results, governance requirements and anonymised aggregate findings are preserved.

`[PROPOSAL]` Candidate follow-ups for owner decision: record the principles as a numbered decision in [DECISIONS.md](DECISIONS.md); add a short rule to [AGENTS.md](../../AGENTS.md); add an ignore pattern for a private evidence folder.

## 2. Applied to the Table Page Redesign S0–S3 stack

`[DECISION]` (owner, 2026-12-05)

- **Withheld (26 files, never committed on this branch):** the four S0 recording-derived text evidence files (D2, D4 and the two performance baselines), and from S3 the 17 screenshots, the numerical-readability and timestamp-presentation evidence and the three performance evidence files. The originals are retained in a private archive outside the repository. The S0–S3 records say so wherever they referred to these files.
- **Redacted:** in the documentation lines introduced by S0–S3, recorder identifiers became "Recording A–G" (the mapping is private), the event description was generalised, real sample values and timestamps were removed, and local developer and organisational paths were removed or made relative. Aggregate measurements and engineering findings were kept.
- **Kept:** the synthetic evidence (S1 layout screenshots and measurements, S2a and S2b screenshots, the S2a golden file) and every test, fixture and diagnostic that uses synthetic data.
- **Commit identifiers:** the S0–S3 records cite the commits of the private development stack (for example "S2b `e460ebe`"). This branch replays them under different identifiers with identical application code; treat those identifiers as historical slice labels, not as references that resolve in this repository. The mapping is kept privately.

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
- `[OPEN]` Owner approval of the principle wording and of the follow-ups listed in section 1.
- `[OPEN]` Public evidence for S3 on synthetic or anonymised data could be regenerated if the owner wants screenshots in the public record; the original S3 screenshots stay private.
