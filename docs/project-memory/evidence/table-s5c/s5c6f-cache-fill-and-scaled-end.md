# S5c-6 closure — targeted measurements after the comprehensive regression (sanitised summary)

Synthetic data only (DEC-222). Local headless Chromium, the real local backend, one machine on battery power. Raw observations are kept outside the repository. Both measurements are **targeted** (owner-approved risk-based regression strategy, DEC-221 Amendment 16); neither repeats the 60-minute soak.

## 1. Data-cache fill and heap plateau (assessment of the soak's slow rise in heap maxima)

Question. In the 60-minute soak the heap maxima of the four 15-minute blocks rose slowly (26.1, 27.0, 29.1, 32.4 MiB) together with the maximum number of cached cells (1.55 M, 1.68 M, 1.70 M, 1.92 M). Is that retention bounded by the data cache's cell budget (3,000,000 cells), or does it keep growing?

Method. The soak specification (`table-s5c6-soak.spec.js`) in its single-operation mode (`TABLE_S5C_SOAK_ONLY=combined`: random vertical and horizontal jumps, which fetch new row windows continuously), 12 minutes, the same three 48-channel recordings and one 4-channel recording as the soak (a wide phase then a narrow phase, 6 minutes each), heap read after a forced garbage collection once a minute. Commit under test `576480a3`; production tree identical to the regression's (`backend/app` `56a2dda`, `frontend` `edad91b`).

| Minute | Phase | Heap (MiB) | Cached cells | DOM nodes | Table stores | Controllers | Retained lineage |
|---|---|---|---|---|---|---|---|
| 0 | wide | 11.3 | 148,000 | 9,262 | 5 | 1 | 0 |
| 1 | wide | 23.5 | 1,198,000 | 9,211 | 5 | 1 | 0 |
| 2 | wide | 40.0 | 2,334,000 | 9,211 | 5 | 1 | 0 |
| 3 | wide | 51.8 | **3,000,000 (budget reached)** | 9,211 | 5 | 1 | 0 |
| 5 (two probes) | wide | 52.5, 52.4 | 3,000,000 | 9,262 | 5 | 1 | 0 |
| 6 | narrow | 6.8 | 78,000 | 6,757 | 5 | 1 | 0 |
| 7 | narrow | 13.3 | 426,000 | 6,805 | 5 | 1 | 0 |
| 8 to 11 | narrow | 13.5 | 436,004 | 6,805 | 5 | 1 | 0 |

Result. 17,431 operations, 0 failed interactions, 0 page errors, 0 console errors, 0 backend 5xx responses; 7,297 table requests. The cached cells rise to **exactly the 3,000,000 budget in the third minute and stay there**; the heap rises with them to 51.8 MiB and then **stays at 52.4 to 52.5 MiB** (no further growth over the next three minutes at the budget). The narrow phase settles at 13.5 MiB with a constant 436,004 cells. DOM nodes, stores, controllers and retained lineage are flat.

Reading. The heap in this workload is about 17 bytes per cached cell (52.4 MiB at 3.0 M cells; the soak's 32.4 MiB at 1.92 M cells is 17.7 bytes per cell). The slow rise of the soak's block maxima is therefore the data cache filling towards its budget, not unbounded growth, and the heap that the cache can occupy is bounded at about 52 MiB for this cell width. **Not shown:** a retention that grows more slowly than this probe can resolve over many hours, behaviour at a different column count or cell width, and the full soak's mixed-operation interactions; these remain **watch items for the S5 DEV UAT** (the data cache budget and the heap are exposed by the Table state hooks).

## 2. The end of a scaled (400,001-row) table (finding F-1)

Scaled geometry applies when rows × 22 px exceed 8,000,000 px (more than 363,636 rows). A synthetic recording of 400,001 rows (80 s at 5,000 Hz) and two channels; the final row is addressed by scrolling to the end of the scroll range.

| Viewport (CSS px) | Scroll box height | Scroll top / scroll height after the first scroll to the end | Final row drawn | Part of the 22 px final row inside the box |
|---|---|---|---|---|
| 1280 × 900 | 695 | 7,999,359 / 8,000,073 | yes (row 400,000; values and timestamp equal the generator's) | 3.0 px |
| 1024 × 768 | 533 | 7,999,521 / 8,000,059 | yes | 17.0 px |
| 1900 × 1000 | 795 | 7,999,259 / 8,000,061 | yes | 15.0 px |

Every further scroll gesture at the end enlarges the scroll height by 19 px (8,000,054, then 8,000,073, 8,000,092, 8,000,111, 8,000,130, 8,000,149 at 1280 × 900) while the final row stays 3.0 px inside the box (at 1280 × 900): the end of the scroll range is not stable and the final row is never fully visible. The exact geometry (60,001 rows, eight end-and-start cycles at the three viewports, a wide table and a synchronised table) is correct: the final row lies fully inside the box. **The same numbers were obtained at `041aa83`, the unchanged accepted baseline: the behaviour pre-dates S5c-6 and is not caused by OP-F1A.**

Likely mechanism (to be confirmed by the owner-approved correction work, not changed here): in the scaled geometry the rendered window rides along with the scroll position (`offset = scrollTop - (top - start) × 22`), the bottom spacer is clamped at zero, and at the end of the range the window's last row ends beyond the fixed virtual height, so the scroll height grows by the overshoot and the window moves with it.
