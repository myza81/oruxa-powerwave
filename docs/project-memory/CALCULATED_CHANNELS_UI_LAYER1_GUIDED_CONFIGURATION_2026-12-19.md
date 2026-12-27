# Calculated Channels — Layer 1 cosmetic refinement and guided Operation Configuration (second Slice 2G checkpoint)

Date: 2026-12-19. Branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`, on the Layer 1 refinement (record tip `c32cd4cc`). Code and tests: **`cc4f8c6f`** (cosmetic) and **`cc5b97a5`** (guided configuration); this record and the status documents are the third commit.
**Status: COMPLETE locally and verified (section 7); STOP for final owner UX acceptance.** Nothing is pushed, merged or deployed. The `?ccEditor=foundation` gate and the legacy entry are retained. Default activation, legacy retirement, upstream integration and every other 2G item are not started.

## 1. Authority and scope

[DECISION] Owner (2026-12-19), in two messages: (a) a bounded cosmetic refinement after the revised Layer 1 UX was found satisfactory: category icons, three exact shared-CSS values, an improved Operation editor header; (b) approval of "the proposed guided Operation Configuration UI", to be delivered together with (a) as one bounded checkpoint. Scope: presentation and interaction guidance only. **The written proposal and the "accepted mockup" it refers to were not located** (no file in the repository, the handover, the checkpoint folders or the artifact list; the only mockup on disk is the 2026-12-17 Layout A/B findings mockup, which shows neither numbered steps nor a mode control). The owner's message was therefore treated as the specification, and every interpretation is listed in section 9 for correction.

No calculation, eligibility, canonical reference, assignment semantics, default, preflight or acknowledgement authority, waveform retrieval, Preview/Create equivalence, persistence, nominal-frequency, calibration, timestamp or Layer 1 navigation behaviour changed. No backend file changed. Documents opened this session: `CLAUDE.md`, `AGENTS.md`, `docs/project-memory/README.md`, the Layer 1 refinement record in full, the project-memory index, `assets/icons/README.md` and its manifest, and the actual editor modules and their static and browser guards. DEC-190/208/213/217/220/227 and the architecture document were not re-read: nothing they govern is touched.

## 2. What changed for the engineer

| Before | After |
|---|---|
| New Calculation categories were text only | one small monochrome icon per category; the selected category's icon takes the accent |
| Editor header: heavy bordered "Back to Calculated Channels" button, then "Configure Absolute Value"; at 480 px the title collapsed to a column of letters | `← Calculated Channels | Absolute Value`: a compact borderless back control, a separator and the operation name; wraps at word boundaries at 480 and 360 px |
| Operation Configuration card: title, a label, the list, then up to three instructions at once (selected-channel line, reason line, structure line), Settings, Result, a validation chip | numbered steps: **1 Assign inputs** (marker "Inputs assigned" / "1 of 2 assigned"), **2 Settings** (only where applicable), **3 Preview & create** with ONE workflow line; one next-action instruction in step 1 |
| Power: a "Choose V-I pair" button, and "Manual" only after a pair was applied | **Automatic | Manual** segmented control, always visible; role rows with distinct targeted, assigned and unassigned looks |
| Power Settings: three read-only rows always on screen | one summary line ("50 Hz (from the recording) · 1 cycle (20 ms) · Passive sign convention") that expands to the complete existing rows |
| Preview and Create looked the same whatever the state | the real **Preview** button carries the accent when it is the next action, the real **Create** button when it is; the workflow line says why not otherwise |
| Line-to-Line: a context control, three inputs, an output | the same, under **1 Select context** and **2 Preview & create** |

## 3. Cosmetic refinements

**Category icons** (`WW_TOOL_ICONS`, `wwSetToolIcon`, 14 px, `currentColor`, `var(--text-dim)`, `var(--accent)` on `aria-selected="true"`; decorative `aria-hidden`; counts, selection and keyboard behaviour unchanged; no icon beside operation names):

| Category | Key | Source |
|---|---|---|
| All Operations | `CC_CATEGORY_ALL` | **inline placeholder** (grid), manifest `inline-fallback` — no owner grid asset |
| Basic Operations | `CC_CATEGORY_BASIC` | owner `navigation/calculator_page.svg` (same file as `PAGE_CALCULATOR`) |
| Signal Processing | `CC_CATEGORY_SIGNAL` | owner `navigation/waveform_page.svg` (same file as `PAGE_WAVEFORM`) |
| Voltage | `CC_CATEGORY_VOLTAGE` | **inline placeholder** (bolt-shape), manifest `inline-fallback` — no bolt-shape asset; `compliance/voltage.svg` is a voltmeter "V" |
| Single-phase Power | `CC_CATEGORY_SINGLE_PHASE_POWER` | owner `calculator/amparent_square.svg` (power triangle, same file as `CALCULATOR_POWER_CURRENT`) |
| Three-phase Power | `CC_CATEGORY_THREE_PHASE_POWER` | owner `calculator/delta_Y.svg` (same file as `CALCULATOR_LINE_PHASE_VOLTAGE`) |

`assets/icons/README.md` forbids drawing or substituting icons without being told to; the owner asked for a grid and a bolt-shape icon explicitly, so those two (and the header's left arrow, `CC_BACK`) are inline placeholders following the `HCG_*` precedent, each recorded as a gap in the manifest. They are for the owner to replace.

**Shared Recording Details classes** (values exactly as specified; edited in place in `frontend/index.html`, no duplicated styling):

| Class | Change | Consumers (all verified) |
|---|---|---|
| `.ww-rd-cancel-btn` | `font-size: 0.65rem; border-radius: var(--radius)` | Recording Details nominal-frequency, current, VT, CT and voltage editors; Calculated Channels Expand all / Collapse all / Existing channel tools / Channel Information / editor Cancel / Use existing editor |
| `.ww-rd-panel-title` | `font-size: 0.82rem; font-weight: 700` | Recording Details Recordings and Measurement Groups; Calculated Channels card titles and the editor heading |
| `.ww-rd-config-table` | `font-size: 0.7rem` | Recording Details Recording Info and timestamp tables; Calculated Channels information, settings, operand and context editors, waveform label |

Measured (`.local-data/c3-2g-layer1-uat/measurements/shared-css-consumers.json`, 1440 x 900): every Cancel-style button computes to **21 px high, 10.4 px type, 8 px radius**. **Observation, not changed (owner values):** 21 px is below the 24 px minimum target size of WCAG 2.5.8; the new editor back control is 28 px. The Recording Details editor Cancel buttons could not be opened on the synthetic recording; the same rule applies (probe 21 px) and the Recording Details absolute-geometry specs pass.

**Editor header.** `#wwCcEditorBack` keeps its id and `aria-label="Back to Calculated Channels"` (label in name); the visible text is "Calculated Channels" with the `CC_BACK` arrow. The heading shows the operation name; its accessible name stays "Configure <operation>". Back navigation and the populated-draft protection are untouched (the existing lifecycle specs click the same id).

## 4. Guided Operation Configuration

**Steps.** `#wwCcStepInputs` (1), `#wwCcSettingsHeading` (2, only for operations with a Settings step), `#wwCcStepPreview` (3, or 2 when there is no Settings step). Line-to-Line: `#wwCcContextStepSelect` (1 "Select context"), `#wwCcContextStepPreview` (2). A step shows *current* (accent number), *done* (check colour) and a short state; numbers are guidance only: every section stays editable at any time. The inputs marker says "Inputs assigned", never "valid".

**One instruction** (`#wwCcOperandActionReason`; guardrail reasons take priority and are marked `data-kind="guardrail"`): a locked pair or an open chooser shows none; no role targeted: "Select a Voltage or Current role." (three-phase: "Select an electrical role."); a role targeted but nothing selected: "Select a voltage channel in Available Channels."; a channel selected: "Click + to assign the selected channel." (replace / add variants); an assigned selection: "This input is already assigned.". The selected-channel box shows "No channel selected" instead of repeating the instruction; the old structure line (`#wwCcOperandStatus`) is kept hidden and its text feeds the step marker.

**Automatic | Manual** (power operations only; ids `wwCcPowerChoose` / `wwCcPowerChange` / `wwCcPowerManual` unchanged): Automatic opens the existing chooser and applies nothing by itself; Change re-opens it; Manual with a pair applied runs the existing transition (occurrences kept, association cleared); Manual with the chooser open closes it. No role is auto-targeted, no pair is auto-selected. The pressed state reflects the truth (pair applied or being chosen = Automatic, otherwise Manual).

**Role rows:** bordered rows; targeted = accent border and wash; unassigned = dashed with "Not assigned" in italics; assigned = solid. The role button remains the only hit target (see section 9, item 3).

**Settings (14 operations, from `calculated-channels-editor-settings.js`):**

| Operation | Editable, always visible | Read-only, on demand (summary + disclosure) | Missing samples (editable, collapsed, default Propagate Null) |
|---|---|---|---|
| Reverse Polarity | — | — | yes (no Settings heading) |
| Absolute Value | — | — | yes (no Settings heading) |
| Multiply by Constant | Constant (required) | — | yes |
| RMS | Nominal frequency | Window | yes |
| ROCOF | Method, Window | — | yes ("treat as zero" disabled) |
| Addition | — | — | yes (no Settings heading) |
| Subtraction | — | — | yes (no Settings heading) |
| Line-to-Line Voltage | Engineering Context, Output | resolved voltage inputs (read-only list) | none (no settings model) |
| Active / Reactive / Apparent Power | — | Nominal frequency, Window, Sign convention | yes |
| Three-phase Active / Reactive / Apparent Power | — | same three | yes |

The summary text is built from the same values as the rows; an assumed or unknown frequency opens the disclosure (an advisory is never left collapsed, and nothing opens before the validation facts have arrived). Mandatory acknowledgements, blockers and advisories stay in the existing centralized findings area (Layout B), unchanged.

**Workflow line** (`#wwCcFlowStatus`, `#wwCcContextFlowStatus`; `data-kind`): inputs incomplete → "Assign the inputs to continue."; required settings missing → "Enter the required settings to continue."; validating → "Checking the configuration…"; blocked → "Blocked. Resolve the items to review."; confirmation → "Needs confirmation. Confirm the items to review."; ready → "Ready for Preview." (Preview accented); previewing → "Calculating the preview…"; stale → "The configuration changed. Preview again."; previewed → "Preview calculated. Ready to create." (Create accented); creating / failed / refused as the existing states. It reads the states the existing presenters already publish and decides nothing.

**Resource contract.** No new observer, subscription, timer or request: the guide is driven by the existing change points (operand render, settings/findings render, Preview and Create paints, context commits) through small optional callbacks (`onRender` on the operand editor, `onChange` on the creator). The pinned editor resource counts (mutation observers 2, resize 3, catalogue subscribers 11) are unchanged and their specs pass unmodified.

## 5. Engineering protection

Verified by construction and by the unchanged suites in section 7: the draft owner, preflight client, Preview, reviewed Create, per-unit, nominal-frequency, timing and calibration code are untouched; the new code reads published state and writes only text, `data-*` attributes and class-based styling. Selection, the displayed set and the legacy builder state are not changed by any of it (the existing protected-state assertions pass).

## 6. Files

**Code (`cc4f8c6f`):** `frontend/index.html` (registry, three shared rules, header markup), `calculated-channels-editor.js` / `.css` (heading, header layout), `calculated-channels-operations.js`, `calculated-channels-shell.css` (category icons), `assets/icons/manifest.json`.
**Code (`cc5b97a5`):** new `frontend/calculated-channels-editor-guide.js`; changed `index.html` (step headings, flow lines, one script tag), `calculated-channels-editor.js` (guide wiring), `-editor-operands.js` / `.css`, `-editor-power.js` / `.css`, `-editor-settings.js`, `-editor-validation.css`, `-editor-preview.css`, `-editor-create.js` / `.css`. **Backend: none.** Deployment prerequisite (unchanged, a 2G item): `frontend/Dockerfile` copies no `calculated-channels-*` asset (now **31** files).
**Tests:** new `calculated-channels-layer1-cosmetic.spec.js` (9 tests; the commit message of `cc4f8c6f` says 11, it is 9) and `calculated-channels-guided-configuration.spec.js` (24 tests: one per operation, the manual power workflow, Settings disclosure, Line-to-Line, six card layouts, keyboard).

## 7. Verification (this tree; one worker; Chromium; synthetic recordings)

| Run | Result |
|---|---|
| Frontend static suites (every `test_frontend_*`, `test_user_facing_copy`, the browser-evidence authority registry), final tree | **2,516 passed, 0 failed** (2,515 before: `test_user_facing_copy` is parametrised per frontend file, so the new `calculated-channels-editor-guide.js` is the +1) |
| Browser: every `calculated-channel*` spec except `ic01` (the glob of the previous checkpoint) + `text-spacing` + `nf3e-calculated-channel-staleness` + `nf2_recording_details_nominal_frequency` + `rd1-ux3` + `ui_rec_001_recording_info`, final tree (`runs/famfinal2.txt`) | **530 passed, 1 skipped (by design, an environment-gated screenshot test), 1 failed**: `three-phase-visual` "role pointer dark … three_phase_apparent_power", the hit-test intermittent recorded since Slice 2D (attribution below) |
| Attribution of that failure | the same assertion (`elementFromPoint` at the role button's centre is the button, `three-phase-visual.spec.js:251`) failed intermittently on the previous checkpoint's unchanged baseline `f8ca20e8` (10 of 80 executions) and on the Layer 1 tree (7 of 80). Repeating the whole "role pointer" group 10 times on this tree (`runs/rolepointer.txt`): **9 of 60 executions of the six "real source-add retirement" tests failed, 51 passed, and the other four groups (cancelled/lost gestures, touch) passed 40 of 40**. The rate is of the same order; **the baseline was not re-measured in this checkpoint**, so "unchanged" is an inference from the identical assertion and rate, not a proof. The role button is the only hit target and has no overlay |
| Not run | Firefox/WebKit; real owner recordings; an application-wide run; the IC-01 specs (see section 9, item 11) |

**History, not final evidence:** a first run of the cosmetic checkpoint had 36 failures that were all the harness ("Missing private evidence run authority": evidence-writing specs need a prepared run root; rerun 79 of 79 passed); the first guided run had 5 static failures (the project's own CSS policy guards: no `font-size` in the operand stylesheet, power selectors scoped to `.ww-cc-power*`, no hex literals, the accepted Inputs → Settings → Result → Findings order) — conformed, not weakened — and 11 browser failures (five resource probes caught a MutationObserver I had added, removed; wording and element assertions below).

**Deliberate changes to existing tests (each for one reason):**

| Test | Change | Reason |
|---|---|---|
| `calculated-channels-editor.spec.js` (heading) | heading text is the operation name; the accessible name "Configure <op>" is asserted separately | the heading no longer carries the prefix |
| `calculated-channels-layer1-views.spec.js` (2 assertions) | same | same |
| `calculated-channels-power-selection.spec.js` (text) | "Select a Voltage or Current role." | owner example wording |
| `calculated-channels-power-selection.spec.js` (`hidden()` geometry) | the element measured below the list is the first visible of instruction / status / Settings heading / Preview heading | the structure line is now folded into the step marker, so the Settings step heading follows the list |
| `calculated-channels-three-phase-assignment.spec.js` | the Automatic control is asserted by accessible name "Automatic: choose V-I set" and visible text "Automatic" | the mode control replaces "Choose V-I set" |

No assertion about engineering behaviour was edited or weakened.

## 8. Evidence and UAT

Before and after screenshots, Light and Dark, 1440 x 900 unless named: `.local-data/c3-2g-layer1-uat/cosmetic/` (New Calculation `*-new-basic|all|keyboard|narrow-*`, the editor header `*-editor-short|long|long3[-w900|-w480]-*`, Recording Details `*-rd-*`) and `.../cosmetic/editor/` (guided states: `*-reverse|absolute|multiply|addition|subtraction|rms|rocof-incomplete`, `*-reverse-assigned`, `*-addition-two`, `*-rms-assigned`, `*-active-initial|picker|target-selected|one-assigned|two-validated|confirmed|previewed|stacked`, `*-three-initial|picker|set-applied|manual-targeted`, `*-l2l-initial|chosen`), with `before-` and `after-` prefixes and the capture logs. Measurements: `.../measurements/shared-css-consumers.json`.

**Owner UAT runtime (private, loopback only, ephemeral state, restarted clean on the final tree):** `http://127.0.0.1:31701/index.html?ccEditor=foundation` (backend `http://127.0.0.1:31700/health`; `ic01_runtime.py serve` from this worktree, main checkout venv). Stop: `python browser-tests/support/ic01_runtime.py stop --backend-port 31700 --frontend-port 31701`. Samples: `.local-data\c3-2f-uat\samples\` (`uat-1-single-phase`, `uat-2-three-phase-named`, `uat-4-line-to-line-multibay`, …).

**Simplified UAT checklist:** (1) six icons in both themes; (2) open Absolute Value: header reads `← Calculated Channels | Absolute Value`, one instruction, no Settings heading; (3) Active Power: Automatic | Manual, click a role, watch the instruction change, assign Voltage and Current; the steps and the workflow line follow; (4) expand the Settings summary; (5) Preview, then Create: the accent moves from Preview to Create; change an input and see the preview invalidate; (6) three-phase and Line-to-Line; (7) narrow the window to 480 px and 360 px; (8) Tab through the header, Automatic | Manual and the role rows.

## 9. Interpretations, deviations and owner questions

1. **The proposal and mockup were not located** (section 1): please confirm the reading, especially the wording of the instructions, the step titles and the workflow line.
2. **Reverse Polarity, Absolute Value, Addition, Subtraction keep one collapsed editable control** ("Missing samples", default Propagate Null). It is an editable engineering parameter in the accepted contract, so it was not hidden; the Settings *heading* is omitted for these four (no empty section) and the steps are numbered 1 and 2. A decision is needed only if the owner wants it removed (which would change the request contract).
3. **Role rows are not fully clickable.** The accepted pointer guard (press and release inside the role button) is measured on that button; a whole-row hit area would conflict with it, so only the button selects the role.
4. **A locked pair (or an open chooser) shows no instruction** (the earlier accepted behaviour was a hidden line); the mode control and the workflow line carry the state.
5. **Result stays before Findings** (the accepted Inputs → Settings → Result → Findings order, enforced by a static guard), so the workflow line sits above the formula and the findings chip below it.
6. **Text on an accent fill is `var(--bg)`** (the stylesheets may not hold hex literals): light-on-dark in the Dark theme, dark-on-light in the Light theme. Please confirm contrast in UAT.
7. **Icons:** grid, bolt-shape and back arrow are inline placeholders; `compliance/voltage.svg` (a voltmeter) was not used for Voltage because the owner asked for a bolt-shape.
8. **21 px Cancel-style buttons** (section 3) are an observation against WCAG 2.5.8; values left as specified.
9. **The editor heading's accessible name keeps "Configure …"** while the visible text is the operation name.
10. **Dockerfile asset gap now 31 files** (unchanged 2G item).
11. **IC-01 specs not run** (they need the NF + BEN coordinated runtime on 8000/8101, a default runtime on 31544/31545 and a local no-webServer config). Their parity checks compare Calculated Channels styles with Recording Details, which move together with the shared classes; the equivalent parity specs in the family run pass.

## Governance compliance statement

Established decisions preserved: DEC-226 (compact, plain-language, progressive disclosure, existing components reused), DEC-214 (engineer-task-first), DEC-117/118 (the shared formatter and generic A/B/C wording; no new symbol surface), DEC-070/DEC-220/DEC-227 and the Slice 2F creation authority (untouched). Approved decision amendments: none; **no existing policy changed**. Unresolved conflicts: none; the items in section 9 are interpretations awaiting confirmation. No push, merge, deployment, upstream integration, concurrent-worktree change, backend change or remaining-2G work.
