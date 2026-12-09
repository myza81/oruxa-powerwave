# Table Page Redesign â€” S5c-6 final optimisation and closure (2026-12-10)

Status: **in progress** (S5c-6A to S5c-6D). Governing decision: [DEC-221 Amendment 15](DECISIONS.md#amendment-15-2026-12-10-s5c-6--s5c-report-reviewed-d-1-to-d-4-and-op-b2-decided-s5c-6a-to-s5c-6d-final-optimisation-and-closure-authorised). Predecessor: [S5c record](TABLE_PAGE_REDESIGN_S5C_2026-12-09.md) (benchmarked reference `041aa83`).

Central principle: **measure first, optimise second, preserve engineering correctness.** Nothing is pushed, merged or deployed; DEV (`4db7cd9`) and PROD are unchanged; S6 is not started.

## 1. Baseline, branch and worktree isolation

| Item | Verified value |
|---|---|
| Closure branch / worktree | `feature/table-s5c-closure-20261210`, a separate git worktree created from `041aa83` (the benchmarked S5c reference; its own worktree and branch are untouched) |
| Accepted S5b reference | `453d380` (production `backend/app` and `frontend/` of `041aa83` are **identical** to it: empty diff) |
| Other preserved references | `52ce4e2e` (sanitised S5b candidate), `f0a7c99` (accepted S5a-1 backend), `080201c` (S5a-0), `84477d3` (S4), DEV `4db7cd9`, `origin/main` `930c782` (fetched; unchanged) |
| Contaminated S5b lineage | `5886b15`, `5151a2b`, `1b619fc`, `aec8af8` are not ancestors of the closure branch; no history rewrite |
| Tested source of the S5c benchmark | The S5c evidence was recorded at commits `3d4b44c`, `904732b` and `ae067b8` (test support and documentation only). The production tree under test was the `453d380` tree throughout. The measurement definitions are those of the S5c record, sections 7 to 9 |

## 2. Owner-approved closure decisions

Recorded in DEC-221 Amendment 15: D-1 (staged horizontal column virtualisation, OP-F1A first; OP-F1B not authorised), D-2 (OP-B1 characterisation only), D-3 (WebKit investigation and narrow, confirmed Table-related corrections), D-4 (60-minute soak on the final candidate; headed testing deferred only if genuinely environment-blocked), OP-B2 (conditional, diagnostic-only `build_ms` timer).

Sections 3 onward are written as the work is done.
