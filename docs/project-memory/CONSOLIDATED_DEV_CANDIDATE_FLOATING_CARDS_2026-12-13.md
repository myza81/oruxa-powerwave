# Consolidated DEV candidate — floating cards integrated onto the accepted S9 baseline (2026-12-13)

Status (updated): **section A of the checklist ACCEPTED by the owner on DEV `ed313b6` (2026-12-13, Amendment 42); section B items remain outstanding.** Original status: **LOCAL CANDIDATE; publication to a dedicated DEV UAT branch authorised by the owner subject to the gates below** ([DEC-221 Amendment 41](DECISIONS.md)). The independent Calculated Channels UI line is **excluded** (Codex is working on it). This record is written before publication, so it cannot name its own commit; the published SHA and the DEV verification are recorded afterwards in the deployment record.

## 1. Identity and ancestry

| Item | Value |
|---|---|
| Integration branch | `integration/dev-consolidation-20261213` (worktree `.local-data/dev-consolidation`) |
| Base | `281e17e` = accepted S9 closure `8dda2e6` + the docs-only assessment record; **production trees verified identical to the accepted S9 deployment** (`backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`, frontend at S9 `190600250c67302ae7f890f25807795439b95dec`) |
| Accepted DEV deployment / rollback | `c8b5b7420e46f70fa726e5f96bc48bed2a87d155`, branch `uat/dev-table-s9-20261213` (unmodified; the rollback reference) |
| Production trees of the candidate | `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (**unchanged**); `frontend` `17e0949160a002f330c9275f0ff42cf4ed2b2a04` (only `frontend/index.html` differs from S9: blob `089d0687…` vs `2c2059ac…`; no other frontend file, no backend file) |
| Transfer | the S9 closure was imported from the separate S9 clone by a local `git fetch` into `import/table-s9-closure-20261213` (no network); the historical-redaction branch likewise into `import/historical-redaction-20261213` |

## 2. Imported scope (sanitised reconstruction — the original branch history is not an ancestor)

| Integrated commit | Origin (`feature/rd-floating-cards-ui-20261207`) | Content |
|---|---|---|
| `f63a48fa` | `236c70d8` | Recording Details floating cards; Recording Info body surface; Upload New contrast corrections; recording-name/format-badge wrapper |
| `53be57c6` | `62143094` | Waveform Analysis three-card layout, splitter restyle, flat inner panes, banners, "Record Time" caption, compact single-pane dock |
| `a9cdc025` | `d4afa894` | Adaptive single-waveform pane height (separately revertable) |
| `a618966b` | `5510e234` (docs) | Owner UAT record + entries — **sanitised**, marked as historical |
| `d439ecfa` | `1c6e1c13` (code + spec) | Annotation-connector fix (3+/2− lines) and its 21-test regression spec |
| `0711efaf` | `1c6e1c13` (docs) | Fix record, four backlog findings, entries — **sanitised**, marked as historical |
| `20e4840a`, `aa400fd8` | `e5a8ddc`, `72998f0` | Previously completed forward-only historical redactions (24 user-profile paths in 17 files; the owner reference-data location in 4 documents; documentation only, 29 lines) — plus, folded into the first of the two, the inherited working-copy folder prefix on the two redacted evidence-log lines, so that no commit in the publication range adds a generic-rule match |
| `28563403` | new | The two BEN5K browser specs read their private fixture location from the environment only (§4) |

Verified: the imported `index.html` delta equals the UAT-approved delta (+188/−14, identical changed-line multiset) and the three card specs are blob-identical to the originals. The original commits `236c70d8`, `62143094`, `d4afa894`, `5510e234`, `1c6e1c13` and every IC01/IC03 commit are **not** ancestors of the candidate (checked with `git merge-base --is-ancestor`, §7). IC01, IC03, their worktrees and staged changes were not touched; `main` is unchanged.

The documentation conflict (`HANDOFF.md`, which Git treats as binary because of one pre-existing NUL byte) was resolved byte-safely: the S9 content is kept verbatim and the two floating-cards sections were re-inserted, each marked `[HISTORICAL STATE]`; the NUL byte count is unchanged (1) and no marker remains.

## 3. Confidentiality (DEC-222, corrected scanner, private deny-list)

The reported five findings in three documents were all workstation worktree paths: the three UAT-record paths and one `CURRENT_STATE.md` path, plus the paths in the annotation record, were replaced by repo-relative or neutral forms **inside the same commits that introduce the text**, so no unsanitised line exists anywhere in the intended publication history. The scan results are in §7.

## 4. BEN5K private-fixture configuration

`ben5k-gpth-uat.spec.js` and `ben5k-permas-jaya-uat.spec.js` no longer carry a hard-coded default path; they read `GPTH_BEN_PATH` / `PERMAS_BEN_PATH` only (the pattern of `ben5k-physical-mapping.spec.js`). Variable unset: every test in the file is skipped with "Exact owner BEN5K recording unavailable; set <VAR>" (never silently passed, never replaced by synthetic data). Variable set: every assertion runs unchanged, including the exact file-size precondition (a set-but-missing file fails it loudly). The header comment that named the recording file was neutralised. The recordings and paths remain outside the repository.

| Run | Result |
|---|---|
| Fixtures configured (default ports 8000/8101, fresh servers) | GPTH **10 passed**; Permas Jaya **7 passed** |
| Variables unset | **17 skipped** with the explicit reason |
| Note | run on non-default ports these older specs fail with "Could not reach the backend" (they take the API URL from the checked-in `config.js`); the unchanged baseline spec and the maintained physical-mapping spec fail identically there — a harness-port condition, not a regression |

## 5. Targeted validation (DEC-221 Amendment 16; no comprehensive regression)

| Layer | Scope | Result |
|---|---|---|
| Static / backend | every backend test file that references `index.html` (91 files) | **3,506 passed, 21 skipped, 0 failed** |
| Chromium | 19 specs: the three card specs, annotation-delete, calibration Recording Details (all states), Recording Info, calibration icon, Recording Details toolbar, timestamp badge/modal, nominal-frequency Recording Details, Table default/shell, Waveform golden, shared sidebar, **S8 calculated Table**, S0 legacy-Table/Split-View baseline, Waveform pane/toolbar specs | **297 passed, 1 skipped, 0 failed** |
| Firefox | 10 specs (card, calibration, Recording Info, Table default/shell, golden, S8 calculated) | **149 passed, 7 failed** — all 7 in `waveform-floating-cards.spec.js`; see below |
| WebKit | the same 10 specs | **152 passed, 4 failed** — see below |
| BEN5K | §4 | 10 + 7 passed with fixtures |

**Cross-engine classification (honest status — the floating-cards package was accepted on Chromium only; this is its first Firefox/WebKit evidence):**

* *Firefox, 7 deterministic failures, none a functional defect observed:* (a) a Chromium-only assertion on the `::-webkit-scrollbar-track` pseudo-element (Firefox uses the `scrollbar-color` that the CSS also sets); (b) two splitter tests that drag to a position far **outside** the window and then expect persistence/clamping (the in-window intermediate and maximum drags in the same tests pass; releasing the mouse outside the window is not delivered by Firefox to the page); (c) four "Record Time" caption tests that measure text bounding boxes (4 px overlap by that metric). The actual Firefox rendering (screenshot, light theme) shows the caption below the tick labels, clear of them, and the same card layout as Chromium. Not defects established; **not owner-verified in Firefox**.
* *WebKit, 4 failures, all timing:* one S8 calibration test failed inside the long run and **passes 23/23 in isolation, on both the integrated build and the unmodified S9 baseline**; the others are 30-second setup timeouts waiting for the Plotly canvas or a click in the heavy multi-bay Waveform tests — with a 120-second timeout `:636` and `:452` pass; the adaptive-height 1920×1080 test passed in one isolated rerun and timed out on canvas attachment in another (intermittent). Consistent with the already-recorded WebKit timing sensitivity (D-10). No assertion about layout failed.

**Actual integrated rendering (Chromium, synthetic recording, both themes; 24 screenshots kept outside the repository, 5 more from Firefox):** the three Recording Details cards with the S9 calibration row inside the Recording Info card in the **Unverified** (amber, with the limitation line), **Mixed status** (amber), **Invalid** (red) and **Unavailable** (muted) states, and the Measurement Side card beneath; the Waveform three-card layout with the lone pane filling the card down to the dock; Upload New at rest and on hover; the S9 Table page. I looked at each of these; the calibration colours and text are legible in Light and Dark. Verified/Not assessed/Checking states are covered by the 23 calibration assertions on all three engines (Chromium full; Firefox and WebKit as above). Static contrast, supporting only: the Recording Info surface change moves the calibration colours from 4.07/4.98/5.36 to 4.44/5.44/5.85 (Light) and 8.1/6.72/6.19 to 7.4/6.14/5.65 (Dark) — none worsens below 5.6 in Dark; the Light amber stays below 4.5 as it already was.

Validation side effect corrected: a spec rewrote two tracked evidence PNGs during the runs; they were restored to their committed content before committing.

## 6. Preserved baseline

S0–S9 behaviour is exercised by the Table specs above (default/legacy navigation, Split View entry, S8 calculated columns, golden Waveform sidebar). No backend file, no Table file and no cache or timing code changed. Calculation mathematics, timestamp authority, calibration restrictions and the measurement-reference authority are untouched (presentation plus one layout-sizing function).

## 7. Publication gate (completed before publishing; results in the deployment record)

Scan of `origin/uat/dev-table-s9-20261213..<tip>` with the corrected scanner and the private deny-list; ancestry checks that none of the five original floating-cards commits, the 19 IC commits or the Table S0–S3 originals is reachable; then branch `uat/dev-consolidated-20261213`, CI on the exact SHA, *Deploy Powerwave* `target=dev`.

## 8. Consolidated owner UAT checklist (DEV)

The DEV workspace is empty after deployment: upload recordings first. Items marked ★ are genuinely outstanding earlier-line acceptance items (distinguished from completed implementation); nothing already accepted by the owner is repeated.

### A. This candidate (new on DEV)

1. **Recording Details cards.** Three rounded cards on the page background with a 10 px gap (Recordings / Measurement Groups / Details); no card-in-card; recording name ellipsises while the format badge stays; Upload New readable at rest, hover and press in Light and Dark.
2. **Calibration row inside the new card.** Recording Info → Calibration: a BEN5K recording shows **Unverified** (amber, dotted underline, hover/keyboard tooltip, limitation line beneath); a COMTRADE recording shows **Not assessed** (muted). (Mixed, Invalid, Verified exist only as synthetic fixtures — covered by the automated checks and the screenshots, not producible from real data.) Loading shows "Checking…" and never "Not assessed".
3. **Waveform cards.** Channel sidebar, toolbar and plots are three separate cards; the splitter is the gap between the sidebar and the right-hand cards and still drags (min/max respected, width remembered); below 901 px the previous drawer layout applies.
4. **Adaptive pane height.** One analog pane in one Time Group fills the card down to the Time Range dock with no scrollbar; adding a second pane returns every pane to its default height; dragging a pane's handle makes that height permanent for the session.
5. **Annotations.** Delete a Callout, a +Peak and a −Peak from the Annotations drawer: the box **and** its connector line, anchor marker and hit area disappear.
6. **Split View** (in card C): opens, fills, cursor and table agree; the plots and table pane stay together in the card.
7. **Table (S9 baseline preserved).** "Table" opens the redesigned page; "Table (legacy)" opens the old one; a calculated column (single- and two-recording) still behaves as accepted at S9.
8. **Themes and widths.** Repeat 1, 3 and 7 in Dark; check a ~1000 px window.
9. **Browser note.** Everything above was automated on Chromium. If you use Firefox or Safari, look at 3 and 4 there and report anything unexpected (see the engine classification in section 5).

### B. Earlier outstanding owner acceptance items ★

★ **B1 Timestamp Display Standardisation (DEC-220 Amendment 1 — implemented and on DEV; owner acceptance not recorded).** Take a recording whose time reference is **unknown**. *Expected:* Start/Trigger show the raw digits with "(timezone unverified)". Assign a time reference (e.g. UTC+00:00) in the Recording Timestamp dialog. *Expected:* Start and Trigger now show the **effective** instant in the configured display timezone (example from the record: raw `2026-10-16 18:03:14.5354` assigned UTC+00:00, display timezone Asia/Kuala_Lumpur → `2026-10-17 02:03:14.5354`); the Event-date group (Recording Details and Waveform Available Channels) is the **displayed** Trigger date and the recording label is the displayed Trigger clock; the badge still reads `UTC+00:00`; the dialog still shows the original timestamps unchanged; "Preserve Raw Time" returns the raw digits with "(timezone unverified)"; assigning a reference equal to the display timezone (e.g. UTC+08:00) reads the same digits as the original, which is correct. Owner review items to record: (i) the "(UTC±hh:mm; user assigned)" suffix is no longer on the value (the badge, dialog and tooltip carry it); (ii) the dialog has no display-timezone row (a small addition if wanted); (iii) a real declared-offset recording is not verified on any backend fixture.
★ **B2 Recording Timestamp Verification condition.** Only if you have a recording with a **declared** offset (`verified_local`): confirm its read-only dialog. (Carried condition; no fixture exists.)
★ **B3 RMS Waveform Toggle** — owner UAT is *conditionally accepted, not passed row by row*; rows A1–E4 below are still "not yet verified by the owner"; the realistic DEV performance verification (needs your recordings and a quiet window) is also open and is not part of this checklist.
★ **B4 Nominal Frequency consolidated follow-up UAT** — due after B3; the nine rows below.
**Hierarchical Channel Grouping (Recording Details 11/11, Waveform sidebar 10/10) is closed with no outstanding acceptance item**; the cards only change the surface it is drawn on, covered by A1.

### Appendix 1 — RMS Waveform Toggle owner UAT rows still open (verbatim from RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md; every row "not yet verified by the owner")

| # | Do this | Expected |
|---|---|---|
| A1 | Open a recording; look at the header of a Voltage pane and a Current pane | A Waveform / RMS control sits beside ENG/PU; the selected button has an underline as well as a tint. Panes with no Voltage or Current channel show no control |
| A2 | Select RMS on the Voltage pane | The pane shows the one-cycle RMS (a flat level for a steady sine, about 0.707 of the instantaneous peak); the Y axis refits; the legend chip says RMS |
| A3 | Hover a trace or the chip | The tooltip names the nominal frequency used, where it came from, and the one-cycle window |
| A4 | Look at the first cycle of the record | The RMS starts after one full cycle (no zero-filled lead-in) |
| A5 | Select Waveform again | The original recorded samples return exactly (same values as before the first toggle, at the same cursor positions) |
| A6 | Switch ENG/PU while RMS is selected, and RMS/Waveform while PU is selected | The two controls are independent; each keeps its own choice. Raw Current still has no PU |
| A7 | Select RMS on a pane that mixes eligible and ineligible channels (for example an already-RMS channel) | Eligible channels show RMS; the others stay as recorded and are marked "As recorded" |
| B1 | With RMS selected, place cursors A and B and drag them | The cursor values are RMS values; dragging stays smooth; a cursor inside the first cycle shows no value rather than zero |
| B2 | Add a maximum and a minimum peak annotation, and a callout | The values and anchors are those of the RMS trace; toggling back to Waveform moves them back to the recorded peaks |
| B3 | Zoom in on X and pan with RMS selected | The RMS stays correct at every zoom level (it is computed on the full record, not on the zoomed points) |
| B4 | Change the recording's Nominal Frequency (Recording Details, Manual 60 Hz) and return | The RMS pane refreshes by itself; the chip shows 60 Hz; Auto restores the recorded frequency |
| B5 | Toggle RMS, then change the Y axis, then toggle back | Each representation change refits Y; the time range, cursors and alignment do not move |
| C1 | Put two separate panes on RMS, then group them | The merged pane stays RMS |
| C2 | Put only one of two separate panes on RMS, then group them | The merged pane shows recorded values and says so |
| C3 | Select RMS on a six-channel pane of a long recording; repeat once | It loads without an error message; the second time is quicker |
| C4 | While another user or tab is also loading RMS (if practical), select RMS | At worst a short wait; if the server is busy the pane returns to Waveform with a clear message, never showing recorded values as RMS |
| C5 | Use an irregularly sampled recording | RMS works or the pane says why it cannot; other panes stay responsive |
| UAT-LS-1 | Switch a Voltage or Current pane to RMS on a real recording | A spinner appears centred in that pane, in the application's usual style |
| UAT-LS-2 | Watch the text during the switch | It says what is really happening ("Checking RMS eligibility…", then "Preparing RMS waveform…") |
| UAT-LS-3 | Look at the pane while it loads | The recorded waveform is still visible, dimmed |
| UAT-LS-4 | Compare the pane and its neighbours before, during and after | Nothing moves or resizes |
| UAT-LS-5 | Click the RMS control repeatedly while it loads | Only one request is made; nothing breaks |
| UAT-LS-6 | Use another pane and the toolbar while one pane loads | They keep working |
| UAT-LS-7 | Let it finish; make it fail (for example a channel left as recorded); switch back to Waveform mid-load | The loader always disappears |
| UAT-LS-8 | Toggle quickly between RMS and Waveform, and zoom while loading | The pane never shows a result for an earlier choice |
| UAT-LS-9 | Use a large recording | No fake delay, no percentage; the indicator ends when the work ends |
| E1 | Add a maximum peak and a callout near the top of a pane, with the Annotations drawer open and the window narrow | The new box sits just below the pane header, never over the pane name, ENG/PU, Waveform/RMS or the zoom buttons; its leader line still ends at the point you clicked and the value is unchanged. (At the narrowest widths the Annotations drawer itself can cover the right-hand zoom buttons, with or without annotations: close the drawer to use them.) |
| E2 | Add a callout in the middle of a pane | The box appears where it always did (up and to the right of the point) |
| E3 | Drag a box over the header yourself, then add another annotation or resize the window | Your box stays exactly where you put it |
| E4 | On DEV the control is shown; (owner-side, only if a non-released environment is available) the control is not shown there | Waveform/RMS appears only where RMS is released |

### Appendix 2 — Nominal Frequency consolidated follow-up UAT rows (verbatim from NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md; every row "not yet verified"; this UAT is due after the RMS UAT above)

| # | Consumer | What the owner verifies |
|---|---|---|
| 1 | **RMS Waveform Toggle** (R1 onward) | the RMS display of a Voltage/Current pane uses the recording's effective frequency (it must consume the same accessor, RMS_DISPLAY_R1A section 7) |
| 2 | **RMS calculated channels** | a recording-following channel is created at, and stores, the effective frequency; the builder default follows the recording; an explicit frequency stays explicit |
| 3 | **Power, single-phase and three-phase** | the channel is calculated at, and stores, the effective frequency; voltage and current from recordings with different frequencies are refused (`nominal_frequency_mixed`) |
| 4 | **Phasor calculator** | the reference frequency is the recording's effective one; recordings that disagree are refused unless an explicit override is given |
| 5 | **Overcurrent analysis** | the reference frequency follows the recording |
| 6 | **Compliance analysis** | readiness and measurement use the effective frequency; a changed frequency proposes a new RMS step |
| 7 | **Event detection** | the reported and used nominal frequency is the effective one |
| 8 | **RMS-based oscillation analysis** | the representation uses the effective frequency and labels its origin (recording, assumed, Manual); members that disagree report `nominal_frequency_mixed` |
| 9 | **Calculated-channel staleness** | a recording-following channel (RMS or power) is marked stale when the frequency changes, is refused as an input to a new calculation, and clears when the frequency is restored; its stored values never change |

## 9. Rollback

Dispatch *Deploy Powerwave* with `target=dev` and ref `uat/dev-table-s9-20261213` (`c8b5b7420e46f70fa726e5f96bc48bed2a87d155`, the accepted S9 candidate); older references `uat/dev-table-s8-20261212` (`13445c3`) and `uat/dev-table-s7-20261212` (`09e1967`). Never revert `main` (a merge to `main` auto-deploys DEV). A deployment replaces the DEV workspace state.

## 10. Legacy Table Retirement (LTR) — implementation proposal updated against this candidate

Direction (owner, 2026-12-13): one authoritative Table retrieval implementation; Split View keeps its functionality, `center_time` positioning and engineering header information; the standalone legacy Table, its flags and genuinely unused code go after migration; `GET /sources/{id}/table`, `table_service.py` and `schemas/table.py` go only once no consumer remains; no legacy pagination for parity; **no** centred-window API option unless the two-request approach shows a material performance or functional limitation; rollback to the S9 baseline stays possible. **No LTR production change is made by this publication.**

What the floating cards change for LTR: Split View now lives inside Waveform **card C** (`#mainWorkspaceBody`), where the plots, the divider and the table pane stay together (the card specs cover the Split View layout). The migration therefore changes only the data source behind the Split View table pane, **not its container or layout**; the adapter must keep the pane's existing bounds so the card's `overflow` and the sticky dock are unaffected. The Split View specs that already exist (the card specs, `table-page-default` Split View test, `waveform-pane-modern`, toolbar specs) are the regression oracle and now include the card layout.

| Step | Content | Gate |
|---|---|---|
| **LTR-1** Split View adapter | Split View fetches rows through `table-nearest` (resolve the row nearest `center_time`, row interval = whole record) then `table-window` (page around it, all analog+digital columns from the source's channel metadata); time label from the shared timestamp formatter; `row_native_times` = nanosecond offsets / 1e9; the two shared header/cell helpers move into Split View code, keeping the "(unit, engineering quantity)" header. Legacy endpoint and view stay. | Targeted specs + a before/after equality test of the page at `center_time` (first, middle, last, boundaries, irregular sampling); measured two-request latency on DEV — a centred-window option only if this shows a material limitation |
| **LTR-2** Standalone legacy Table | Remove `#viewTable`, `mainNavTableBtn`, the 12 `wwTable*` functions, the legacy CSS, the view-routing hooks, the `tablePage*` flags and the entrypoint variable/compose entry, and the relabel logic; the redesigned Table becomes the single "Table" entry; update the S0/S1/S9 guards and the specs that reference the legacy navigation. | Spec/guard updates only where they pinned the legacy entry; DEV UAT |
| **LTR-3** Endpoint retirement | Remove `GET /sources/{id}/table`, `fetch_table_rows`, `TableRowsResult`, `SourceTableOut` and their tests and documents only after confirming by search and DEV evidence that no consumer or compatibility requirement remains. | Owner confirmation; rollback branch preserved |

Per commit rollback; each step needs its own owner authorisation after review of this consolidated DEV candidate. UX-004 (measurement-reference cue) remains an unresolved design consideration, not an approved item; TUX stays suspended; UX-001 to UX-003 are not implemented and, as the floating cards already redefine that layout, would have to be re-specified after the cards are accepted on DEV.
