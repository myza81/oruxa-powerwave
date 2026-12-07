# Table Page Redesign — S5b final closure (2026-12-07)

Status: **IN PROGRESS.** Local only. S5b stays COMPLETE WITH CONDITIONS until B-C1 to B-C8 are closed. Authority: [DEC-221 Amendment 13](DECISIONS.md#amendment-13-2026-12-07-s5b-final-closure--b-c1-through-b-c8-approved-s5b-remains-complete-with-conditions-until-they-are-closed). Parent records: [S5b acceptance](TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md), [S5b readiness and map](TABLE_PAGE_REDESIGN_S5B_2026-12-07.md), [S5b backend contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md). The accepted S5a-1 backend is not changed by this closure.

Tags: `[DECISION]` owner-approved · `[FACT]` verified · `[CONFORMANT]` existing behaviour already follows the approved policy · `[CORRECTED]` a confirmed deviation, corrected and verified · `[BLOCKED]` · `[UNVERIFIED]`.

## 1. Decision register

| # | Decision (summary) | State |
|---|---|---|
| B-C1 | state continuity is classified from authoritative group relationships before / after, not from upload history | see section 3 |
| B-C2 | backend group id, `sync:<groupId>` and workspace-local lineage are separate; lineage by one-to-one predecessor / successor over all groups; judged on every observed transition | see section 3 |
| B-C3 | timezone change reformats only; compatible origin change keeps canonical state; material timing correction resets the affected group; revision token alone is not a correction | see section 3 |
| B-C4 | previous result kept only while every validity condition holds; otherwise invalidated at once | see section 3 |
| B-C5 | mode is Table-owned, workspace-local; nothing is prepared while Table is hidden | see section 3 |
| B-C6 | V1 to V5 genuine backend integration | see section 4 |
| B-C7 | VE-01 to VE-15 actual screenshots | see section 5 |
| B-C8 | sanitised replay candidate, equivalence, DEC-222 zero findings | see section 6 |

(This record is completed as the closure progresses.)
