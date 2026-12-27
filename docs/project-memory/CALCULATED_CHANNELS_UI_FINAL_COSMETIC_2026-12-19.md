# Calculated Channels — final cosmetic and responsive-layout refinements (third Slice 2G checkpoint)

Date: 2026-12-19. Branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`, on `c24831d8`. **Uncommitted at the time of writing; nothing is pushed, merged or deployed.**
**Status: implemented and verified locally (section 6); STOP for continued owner UAT.** The `?ccEditor=foundation` gate and the legacy entry are retained. No final activation or integration was started.

## 1. Authority and scope

[DECISION] Owner (2026-12-19): the guided Operation Configuration workflow is satisfactory; implement final cosmetic and responsive-layout refinements (items 1-6 of the request) plus, during the work, these CSS values and one icon request: `.ww-rd-toolbar-row { margin-top: 4px }`; `.ww-rd-tab` 0.75rem with a bold selected tab; `.ww-cc-power-role { align-items: center }`; `.ww-rd-recording-item-name` (set to 0.72rem, then 0.75rem, finally **0.7rem again**, i.e. unchanged from before, with operation labels split out at 0.75rem); semantic status icons.

Presentation and responsive layout only. No calculation, eligibility, assignment semantic, settings default or option, validation or acknowledgement authority, preview, waveform interaction or creation behaviour changed. The accepted Layer 1 layout is unchanged, except through the shared Recording Details classes the owner named (see section 4, "shared-class effects").

## 2. What changed

| Request | Change | File(s) |
|---|---|---|
| 1. Config-table spacing | `.ww-rd-config-table` gains `margin-top: 4px` (0.7rem and `margin-bottom: 4px` kept) | `index.html` |
| Toolbar row | `.ww-rd-toolbar-row` gains `margin-top: 4px` | `index.html` |
| Tabs | `.ww-rd-tab` is 0.75rem (already was); `[aria-selected="true"]` weight 500 → 700 (existing rules edited, not duplicated) | `index.html` |
| Power role rows | `.ww-cc-power-role` `align-items: start` → `center` | `calculated-channels-editor-power.css` |
| Item names | `.ww-rd-recording-item-name` stays **0.7rem** (channel-assignment labels). Operation labels use their own class: the category rows get `ww-cc-category-name` at **0.75rem** (the operation items already used `.ww-cc-op-name` at 0.75rem) | `calculated-channels-operations.js`, `calculated-channels-shell.css` |
| 2. Stacked minimum | `.ww-cc-editor-grid[data-stacked="true"] > .ww-cc-editor-card { min-height: 400px }` (Channels, Configuration). Input Waveforms and Preview are not direct children: the stacked inspection grid is two `400px` rows (min-height 810px) and its cards `min-height: 400px`. The 200px rule, the 260+260+10 rule and the redundant Channels 400px rule are removed. `--ww-cc-editor-wave-min` is **not** redefined: `calculated-channels-editor-layout.js` reads it once at construction, so it must stay the 260px desktop split minimum | `calculated-channels-editor.css`, `-editor-navigator.css` |
| 3. Settings | Missing samples: one label (the disclosure title), one dropdown named by it (`aria-labelledby`), its explanation grouped with it; the "Handling" label and the repeated current value (open state) are gone. The read-only engineering disclosure shows its value only while collapsed (title "Engineering settings"). Selects cap at `min(100%, 18rem)`, numeric fields at `10rem`, suffix groups at `14rem`, left-aligned; a Settings section narrower than 16rem puts each label above its control (container query). Same presentation for Constant, Nominal frequency, ROCOF Method/Window and the estimation fields | `-editor-settings.js`, `-editor-validation.css` |
| 4. Status box | `#wwCcValidationStatus`: rectangular (4px radius), flat tint, left accent, `role="status" aria-live="polite"`, `cursor: default`, not focusable, no hover/active styling; title (`#wwCcValidationChip`, kept for the existing assertions) and one sentence (`#wwCcValidationDetail`). Sentences come from `wwCcValidationSentence(model, snapshot, session, structure)`: nothing assigned (names the roles for power operations), the one missing setting, "Resolve/Confirm the items to review.", "Change the configuration to try again." The findings toggle stays a real button. Authoritative states are the model's and are not touched | `index.html`, `-editor-findings.js`, `-editor-validation.css` |
| Icons | six semantic icons from the application icon registry (`WW_TOOL_ICONS` / `wwSetToolIcon`), 16px, `currentColor`: warning triangle (Incomplete, Validation unavailable), circled exclamation (Confirmation required), rotating arc (Validating, `prefers-reduced-motion` stops it), circled cross (Blocked), circled i (Further checks), circled check (Configuration valid). **No owner status artwork exists**, so they are inline placeholders with `inline-fallback` manifest entries (reported gaps, like the grid/bolt-shape/back-arrow placeholders): `CC_STATUS_WARNING|CONFIRM|VALIDATING|BLOCKED|FURTHER|VALID` | `index.html`, `assets/icons/manifest.json`, `-editor-findings.js` |

## 3. Interpretations and owner questions

1. **Title "Incomplete configuration".** The owner's example was taken literally; the title text of the `Incomplete` state changed (about eight existing assertions and the `settled()` regular expression follow). If the example was illustrative, revert is one word in `STATES.incomplete`.
2. **The workflow line stays empty while the status box carries the same sentence** (incomplete, blocked, confirm, unavailable), to avoid duplicating the next-action instruction. It still speaks for Preview and Create states. The line is the accepted guided-workflow element; this is a change to it.
3. **"Operation label name".** The only operation-related text on `.ww-rd-recording-item-name` was the New Calculation **category rows**; operation items already had their own 0.75rem class. If another surface was meant, name it.
4. **Status icons are placeholders** (no owner asset); replacing a key with an owner file is a registry + manifest change only.
5. **Selected tab at 700** widens the selected tab, so the other tab shifts by 4-6px when the selection changes (Layer 1 and Recording Details).
6. **Information (Further checks) uses the accent colour**; Incomplete and Unavailable use the warning colour (the reference mock-up's convention).

## 4. Shared-class effects (measured, before and after, 1440 px)

| Class | Effect |
|---|---|
| `.ww-rd-config-table` margin-top 4px | bare class 0 → 4px. Overrides keep their own value: the Layer 1 waveform label, both editors (0px). Layer 1 geometry did not move from this rule |
| `.ww-rd-toolbar-row` margin-top 4px | each toolbar row 4px lower: the Available Channels toolbar is 8px taller **inside** the Channels card (card size unchanged at 712.92); Recording Details toolbar rows shift down 4px and 8px |
| `.ww-rd-tab` selected 700 | Layer 1 New tab 110.7 → 116.7px wide (Saved tab 136.8 → 141.4px when selected); Recording Details first tab 102 → 108.7px |
| Desktop Layer 2 cards (Channels, Configuration, Input, Preview) | identical before and after: 712.92 / 712.92 / 351.45 / 351.47 |
| Stacked cards (360, 480, 900 px) | Configuration 200 → 400, Input 260 → 400, Preview 260 → 400, Channels 400 |

Measurements: `.local-data/c3-2g-layer1-uat/final-cosmetic/{before,after}-metrics.json`, `{before,after}-geometry.json`.

## 5. Files

Code: `frontend/index.html`, `calculated-channels-editor.css`, `-editor-navigator.css`, `-editor-power.css`, `-editor-validation.css`, `-editor-settings.js`, `-editor-findings.js`, `-editor-guide.js`, `calculated-channels-operations.js`, `calculated-channels-shell.css`, `assets/icons/manifest.json`. **Backend: none.** New tests: `calculated-channels-final-cosmetic.spec.js` (browser) and `backend/tests/test_frontend_calculated_final_cosmetic.py` (static). Dockerfile gap unchanged (no new frontend file; still 31 files).

**Deliberate changes to existing tests (each superseded by an owner value):** stacked Configuration/Input/Preview heights 200/260 → 400 (`available-uat`, `context-visual`, `power-visual`, `three-phase-visual`); the "Incomplete" title (`validation.spec.js`, `calculated_channels_validation.js`); the guided spec's "Assign the inputs to continue." now asserts the status box sentence and an empty workflow line. No engineering assertion was edited or weakened.

## 6. Verification

(Recorded in the closure section appended after the closure browser selection ran; this commit carries the accepted source.)

## 7. Evidence and UAT

Before and after screenshots, Light and Dark, widths 1440 / 900 / 480: `.local-data/c3-2g-layer1-uat/final-cosmetic/` (`before-*` and `after-*`: `const-empty`, `const-ready`, `rms-valid`, `rms-details-open`, `rocof-empty`, `power-empty`, `reverse-null-open`, `reverse-null-estimate`, `blocked-injected`, `validating-delayed`, `confirm-injected`, `stack-top`; standalone status boxes `after-status-*`; tab strips, Layer 1, Layer 2 desktop and Recording Details pages). The blocked and confirm captures inject one finding into a **real** preflight reply (presentation only; the engineering verdicts remain the backend's). The Validating capture delays the real reply by 5 s.

Owner UAT runtime (loopback, ephemeral): `http://127.0.0.1:31701/index.html?ccEditor=foundation` (backend 31700), serving this worktree's files directly.

## Governance compliance statement

Established decisions preserved: DEC-226 (compact, plain language, progressive disclosure), DEC-214, DEC-117/118 (no new symbol surface), DEC-143 (icon registry; gaps reported, nothing drawn outside it), Slice 2F creation authority (untouched). Approved decision amendments: none. No existing policy changed; the shared Recording Details values are the owner's explicit instructions. No push, merge, deployment, activation or integration.
