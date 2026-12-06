# Table Page Redesign — Slice S4: Independent Table Time Controls + S3 UAT Refinement

Date: 2026-12-06. Branch `feature/table-s4-time-controls-20261206` (an isolated local worktree beside the publication clone), based on the
sanitised publication lineage `uat/dev-table-s3-20261205` @ `80f0f282404ab22405be31e66299073a72271096` (main baseline `930c782`, Linux CI run
`47545540181`, DEV deployment run `47575011001`). Governing decisions: [DEC-221 Amendment 5](DECISIONS.md#amendment-5-2026-12-06-slice-s4--s3-owner-uat-passed-uat-001-approved-table-toolbar-architecture-revised-to-per-table-controls-s4-authorised),
[DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default).
Contract: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) sections 15 and 16.

**Status of this document:** written in stages during the slice. This first version records the owner's S3 UAT acceptance (section B); the
implementation sections are added by the later commits of the slice.

## A. Repository readiness

- Worktree created from `origin/uat/dev-table-s3-20261205` (`80f0f28`) in the isolated GitHub clone `oruxa-powerwave-publish`; `origin/main` is
  `930c782`; DEV still runs the accepted S3 UAT candidate and is not touched by this slice.
- The original private S0–S3 commits (`1498380`, `8e27c04`, `54a972a`, `e460ebe`, `3df68ba`, `ec89854`, `089d61f`) do **not exist** in this
  repository's object database, so the private stack is not an ancestor of the S4 branch (checked with `git cat-file -e`).
- Concurrent development (read-only inspection, nothing edited): the integration branch IC01 and every other worktree are untouched; the
  independent finding from the S3 readiness review stands — IC01 conflicts with the Table assets in `frontend/index.html` and its Dockerfile has no
  `COPY` lines for its own assets.

## B. S3 owner UAT acceptance record

The owner completed interactive UAT of the deployed S3 Table preview (2026-12-06).

| Item | Disposition |
|---|---|
| S3 owner UAT | **PASS** |
| Existing Table UI and UX | accepted |
| Hierarchical sidebar | accepted |
| Independent channel selection | accepted |
| Adaptive table arrangement | accepted |
| Numerical display policy | accepted |
| Timestamp presentation | accepted |
| Practical performance for the owner-tested workload | accepted (**not** universal certification) |
| UAT-001 — vertical borders on every data column, including the last | approved minor refinement (implemented in S4, separate commit) |
| O-4 numerical-display acceptance | **closed** |
| O-10 | practical acceptance recorded for the tested workload only |

Retained unchanged: shortest round-trip numerical representation; native sample resolution; the existing timestamp authority; the existing channel
selection behaviour; the feature-gated `?tablePage=1` preview; the provisional 240 px minimum table height.

Not claimed: individual manual tests that were not performed. Carried forward: Firefox, Safari and other final-release verification items; an
actual Docker image build with asset HTTP verification beyond the DEV deployment smoke test.
