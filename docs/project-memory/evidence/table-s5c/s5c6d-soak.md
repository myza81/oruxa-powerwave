# S5c-6D 60-minute mixed-workflow soak (sanitised summary)

Final candidate (commit `cf6d4b14` for the soak specification; production code of `3bd172e` / `b71540e` onward), headless Chromium, the real local backend, synthetic recordings (DEC-222): three 48-channel recordings (80,001 / 40,001 / 20,001 rows) and one 4-channel recording, one Time Group, a seeded and reproducible mixture. On battery power, Balanced plan, the host kept awake. Raw observations are kept outside the repository.

## Result

* **6,110 operations in 60 minutes** (wheel 356, vertical 1985, source 152, channel 471, sync 335, navigate 370, horizontal 729, combined 785, range 422, participant 320, interrupt 170, phase 9, reset 3); **60 one-minute probes**; 9 wide / narrow phase changes (6-minute phases) and 3 workspace resets (minutes 15, 30, 45), each followed by re-uploading the recordings.
* **Page errors: 0; console errors: 0; backend 5xx responses: 0; table requests 7,958; union index built 445 times and reused 543 times (largest index 2.14 MiB).**
* **Failed scripted interactions: 15 of 6,110**, all `wheel`: Playwright's `hover` could not complete its *visible and stable* check on the table's scroll region within 15 s (15 of 356 wheel operations; the same operation ran 102 of 102 times in a wheel-only 3-minute run). No page error accompanied any of them; the cause is **not established** (registered as an unexplained interaction-level observation). An earlier 60-minute run of the same workload had 110 failures of the `range` operation: that was a defect of the soak script (it clicked Reset while no range was applied; Reset is correctly disabled then); it was corrected and the operation then ran 422 of 422 times, and 205 of 205 in a range-only run.
* **Final state still exact:** after the soak every channel was hidden, one channel shown and its first five rows compared with the generator's own sine: identical.
* Pending requests at the end: 0; table requests failed: 0; stale responses counted by the data layer: 0 (its's own counters: 7,123 requested, 5,420 completed, 1,703 aborted as obsolete).

## Memory and retained state (time series, one probe per minute; heap after a forced garbage collection)

| Minutes (between workspace resets) | Heap min / mean / max MiB | Cached cells, max (budget 3,000,000) | DOM nodes min / max | Table stores max | Controllers max | Retained lineage max |
|---|---|---|---|---|---|---|
| 0 to 14 | 7.7 / 17.8 / 26.1 | 1,546,504 | 6,798 / 9,270 | 5 | 1 | 1 |
| 15 to 29 | 9.4 / 20.2 / 27.0 | 1,676,004 | 6,826 / 9,636 | 5 | 1 | 1 |
| 30 to 44 | 9.7 / 18.6 / 29.1 | 1,695,000 | 6,830 / 9,464 | 5 | 1 | 1 |
| 45 to 60 | 9.8 / 21.0 / 32.4 | 1,918,506 | 6,782 / 9,608 | 5 | 1 | 1 |

Interpretation (measured, not proven): the heap is a sawtooth that follows the data cache (a cell budget of 3,000,000) and drops to 9.4 to 9.8 MiB after each workspace reset (7.7 MiB at the first probe). The block maxima rise slowly (26.1, 27.0, 29.1, 32.4 MiB) together with the maximum number of cached cells (1.55 M, 1.68 M, 1.70 M, 1.92 M), and the least-squares slope after the first six minutes is +61 KB per minute (DOM nodes +5 per minute, on 6,800 to 9,600). That is bounded retention that depends on which part of the recordings was visited, with a small positive drift in the maxima that this one-hour run can neither rule out nor attribute to a leak; it is registered as a **watch item for the S5 DEV UAT**. No store, controller or lineage record accumulated (stores at most 5, controllers at most 1, retained lineage at most 1, in every block).

Backend memory: the sampling of the backend process failed in this run (`spawnSync powershell ETIMEDOUT`: starting a PowerShell sample under load exceeded its 30 s limit), so the final run has **no backend memory series**. The earlier 60-minute run of the same workload (same production code; only the soak script differed) sampled it every minute: backend private memory 596 MiB at the start, 606 MiB at the end, between 596 and 608 MiB throughout (about 11 MiB of growth, mostly in the first minutes; the union index never exceeded 2.2 MiB). That run's operation mix was narrower in time because about half of it was spent in 15 s timeouts of the faulty `range` operation, so it supports, but does not replace, a backend series from the final run.

## One-minute probes (every fifth minute and the last)

| Minute | Phase | Operations so far | Heap MiB | DOM nodes | Logical columns | Rendered cells | Cached cells | Stores | Page errors | Failed interactions so far |
|---|---|---|---|---|---|---|---|---|---|---|
| 5 | wide | 329 | 18.3 | 9,252 | 130 | 752 | 970,504 | 5 | 0 | 1 |
| 10 | narrow | 732 | 20.2 | 8,332 | 32 | 752 | 1,186,504 | 5 | 0 | 3 |
| 15 | wide | 1,111 | 26.9 | 9,206 | 146 | 752 | 1,676,004 | 5 | 0 | 4 |
| 20 | narrow | 1,471 | 15.9 | 7,888 | 16 | 752 | 797,000 | 5 | 0 | 4 |
| 25 | wide | 2,093 | 24.5 | 9,152 | 148 | 624 | 1,355,500 | 5 | 0 | 4 |
| 30 | wide | 2,562 | 29.1 | 8,474 | 107 | 624 | 1,695,000 | 5 | 0 | 6 |
| 35 | wide | 3,196 | 12.5 | 8,798 | 120 | 897 | 391,000 | 5 | 0 | 8 |
| 40 | narrow | 3,916 | 19.2 | 7,524 | 4 | 145 | 1,014,000 | 4 | 0 | 8 |
| 45 | wide | 4,432 | 30.1 | 8,812 | 133 | 624 | 1,869,500 | 5 | 0 | 10 |
| 50 | narrow | 4,955 | 16.2 | 6,887 | 5 | 174 | 806,506 | 4 | 0 | 11 |
| 55 | wide | 5,511 | 21.3 | 8,994 | 148 | 624 | 1,128,506 | 5 | 0 | 11 |
| 60 | wide | 5,961 | 25.0 | 8,089 | 4 | 145 | 1,493,006 | 4 | 0 | 15 |
