# Working in this repository

## Project memory — mandatory before any task

**GitHub is the canonical source of truth for this project — not a local
clone, and not agent conversation memory.** Local repositories on Windows or
macOS are working copies only.

Before responding to or acting on any task concerning `oruxa_powerwave`:

1. Locate the current repository.
2. Check `git status`, the current branch, and `git remote -v`.
3. Run `git fetch origin` (read-only) and determine whether the local branch
   is current with `origin`. If there are uncommitted local changes, do
   **not** automatically reset, stash, discard, clean, force-checkout, or
   rebase to "catch up" — preserve them and report the condition instead.
4. Read [docs/project-memory/README.md](docs/project-memory/README.md).
5. Read every document that `README.md` marks as mandatory reading.
6. Read the relevant architecture/design documentation it points to.
7. Inspect current code, Git state, configuration, or tests where required.
8. Only then analyse, recommend, or implement.

If a task requires inspecting or comparing against the existing desktop
`powerwave` application, additionally follow the `powerwave`-specific startup
rule in [docs/project-memory/README.md](docs/project-memory/README.md) —
`powerwave` and `oruxa_powerwave` are two distinct GitHub repositories; never
conflate them or treat one as a remote for the other.

This applies even when the requested task looks simple. Chat/session memory
and local-only notes are not the authoritative project record — GitHub,
carrying the documents in `docs/project-memory/` alongside the code itself,
is. This keeps work consistent across machines (Windows laptop, Mac mini) and
across agents (Claude, Codex) that share no memory of each other's sessions.

Not every unresolved question needs an immediate decision — see
[Decision modes](docs/project-memory/README.md#decision-modes) for how to
classify an open issue as ready for analysis-based approval, needing
side-by-side comparison, needing hands-on UAT, or simply deferred until a
later phase.

## Decision preservation and engineering governance — mandatory

AGENTS.md is the **single governance authority for every agent** (Claude Code, Codex). Agent-specific files point here and do not
restate these rules. Owner decision: [DEC-218](docs/project-memory/DECISIONS.md#dec-218--approved-decisions-are-binding-agents-consult-them-before-acting-and-preserve-them-agent-governance).

### Before a substantive task — consult, in proportion to the task

Read only what the task touches; do not read every historical document. Then state in a line or two (no assessment exercise):

1. the applicable **DEC records**, their amendments/corrections and any later owner decision (search
   [DECISIONS.md](docs/project-memory/DECISIONS.md) and the documents it links for the feature area; the area's authoritative model, for
   example `PER_UNIT_MEASUREMENT_MODEL.md`, comes first);
2. [CURRENT_STATE.md](docs/project-memory/CURRENT_STATE.md) and [HANDOFF.md](docs/project-memory/HANDOFF.md) for where the work is;
3. the applicable engineering specification and the latest implementation report for the slice;
4. the **actual implementation and its regression coverage** (code and tests win over prose, per the README's source-of-truth hierarchy);
5. concurrent development: `git worktree list`, the branches/worktrees that touch the same files — read-only; never edit another agent's
   worktree;
6. the approved scope, and any genuinely unresolved decision.

Never state that a document was read unless it was actually opened in this session.

### Established decisions are binding

- An approved owner decision is a **requirement until the owner explicitly supersedes it**. Do not treat it as an open question, and do not
  re-derive, reinterpret or "improve" it. A new application of an established policy does not by itself justify reconsidering it.
- When a decision is hard to apply, classify the difficulty first: **implementation defect**, **legacy-compatibility problem**, **missing
  input authority**, or **genuine policy conflict**. Fix the first three inside the policy (or report the missing input); only a genuine
  conflict reaches the owner.
- Do not create a separate engineering authority for one consumer where an approved shared authority exists (one resolver, one ratio authority,
  one side authority).
- Do not silently amend, reinterpret or supersede a decision. If a genuine conflict is found, report the exact decision and amendment, the
  evidence and a proposed resolution (Change governance below). Reopen a decision only on credible **new** evidence of a material engineering
  error, a safety concern or an architectural limitation. Any policy amendment needs explicit owner approval.
- Avoid repeated investigations, reassessments and needlessly fragmented implementation: one coherent slice, one reference statement.

### Engineering formulas

A new or modified engineering calculation needs: credible engineering references; the derivation where one applies; explicit assumptions and
limitations; **independent** numerical verification (an oracle that does not import the code under test); boundary and invalid-input tests;
**one** mathematical authority (no per-consumer copy of the arithmetic); and traceability from reference to implementation, with regression
protection. Passing software tests is not proof that a formula is theoretically correct. Preserve approved mathematics unless a change is
separately authorised.

### Handover — governance compliance statement

A substantive implementation handover ends with a short statement: documents consulted; established decisions preserved; approved decision
amendments (or "no existing policy has changed"); unresolved conflicts; any deviation from the authorised scope.

## Authoritative architecture reference

**Read [docs/architecture/oruxa-architecture.md](docs/architecture/oruxa-architecture.md)
before making any change that touches architecture, infrastructure, deployment,
storage, database, API boundaries or portability.**

That document is authoritative for Oruxa and Powerwave infrastructure
decisions. It is not summarised here and must not be copied into this file —
read it at the source. Where it is silent, ask rather than inferring
architecture from the code.

Its recurring test for any decision: *if this component moves to another server
tomorrow, what needs to change?* The answer should be configuration, DNS,
credentials and network settings — not business logic.

## Independent product direction

**Read [docs/project-memory/PRODUCT_REFERENCES.md](docs/project-memory/PRODUCT_REFERENCES.md)
before making a major feature-design decision.** It records the owner's
independent product direction and engineering requirements.

Oruxa-Powerwave is an independent engineering waveform analysis platform. Product development is guided by owner-defined engineering requirements, numerical correctness, usability, performance, maintainability and professional software architecture.

Use owner requirements, approved decisions and UAT to define feature scope.
Do not introduce external product comparisons or imitation/surpassing goals
into development guidance.
Validate engineering behaviour against independent numerical evidence and
established regression contracts. Existing `powerwave` code remains read-only
migration evidence under the startup rule above; it does not prescribe the
product's UI or feature scope.

For major features, identify the engineering task, required numerical and timing
semantics, interaction needs, performance constraints and acceptance evidence.
Retain the project's waveform, channel-management and usability requirements.
Design interfaces using Oruxa's own UI standards and shared theme tokens.

This project's [architecture](docs/architecture/oruxa-architecture.md) remains
authoritative. Product design does not override its portability, data ownership
or API boundaries.

## Per-Unit measurement model — mandatory before any Per-Unit work

**Read [docs/project-memory/PER_UNIT_MEASUREMENT_MODEL.md](docs/project-memory/PER_UNIT_MEASUREMENT_MODEL.md)
before making any change related to Per-Unit, Voltage Base, Current
Base, measurement grouping, voltage-reference detection, PU waveform
display, PU significant-value reporting, or calculated-channel PU
behaviour.** That document is authoritative for this feature area (see
[DECISIONS.md — DEC-050](docs/project-memory/DECISIONS.md#dec-050--per-unit-measurement-model-is-clarified-to-be-measurement-group-aware-the-currently-deployed-source-bound-model-dec-049-is-not-the-final-target)) —
it is not summarised here and must not be copied into this file.

If code, tests, or older DEC-049 material conflict with that document,
do not silently choose one — report the conflict and obtain owner
approval before implementation. Existing behaviour is not automatically
correct merely because it is already implemented or already covered by
passing tests.

## Change governance

Fix what was asked for. Before modifying an existing function, workflow,
architecture or behaviour that appears incorrect or suboptimal — and before
acting on any architectural, behavioural, security, deployment or
data-integrity issue found outside the agreed scope — **stop and report**:

1. Issue
2. Evidence
3. Proposed solution
4. Benefits
5. Risks
6. Expected impact

Then obtain approval before implementing. Do not perform unrelated cleanup or
refactoring along the way.

## Frontend convention — electrical notation

A **mandatory** UI rule for all frontend work, existing and new
([DECISIONS.md — DEC-117](docs/project-memory/DECISIONS.md#dec-117--line-to-line-voltage-electrical-notation-is-a-standing-frontend-convention-subscript-notation-in-the-ui-via-one-shared-formatter-plain-vab-internally),
including Amendment 2):

```text
Use true visual subscripts where supported:
  V<sub>A</sub> V<sub>B</sub> V<sub>C</sub>      phase voltage
  V<sub>AB</sub> V<sub>BC</sub> V<sub>CA</sub>   line-to-line voltage
  V<sub>AN</sub> V<sub>BN</sub> V<sub>CN</sub>   explicit phase-to-neutral voltage
  V<sub>1</sub> V<sub>2</sub> V<sub>0</sub>      sequence voltage
  I<sub>A</sub> I<sub>B</sub> I<sub>C</sub>      phase current
  I<sub>1</sub> I<sub>2</sub> I<sub>0</sub>      sequence current
If rich subscript is not supported, use plain concatenated notation:
  VA, VAB, VAN, V1, IA, I2
Never use literal underscore notation (V_A, V_AB, V_AN, V_1, I_A, I_2) anywhere
user-facing, including fallbacks, accessibility text, logs and tests.
A phase-to-neutral voltage takes the whole phase-neutral pair as ONE
subscript (V<sub>RN</sub>, plain VRN) -- never a hyphen (V<sub>R</sub>-N, R-N).

electrical quantity symbol           -> formatted
source/channel name (SLKS VB, KPDN1_VR) -> untouched
editable/custom name (KPDN1 VAB)     -> untouched
phase classification (Phase = A)     -> untouched
internal/API value (Va, VAB, phase_member = AB) -> untouched
```

1. Any new UI that displays a system-owned electrical symbol must use the
   shared formatter in `frontend/index.html` from the start. Never build
   notation locally.
   - Core: `wwElectricalSymbolHtml(quantity, subscript)`,
     `wwElectricalSymbolPlotly()`, `wwElectricalSymbolSvg()` (lowered
     `<tspan>`) and `wwElectricalSymbolText()` (the only plain fallback).
     `quantity` is `V|I`; `subscript` is `A|B|C|AB|BC|CA|AN|BN|CN|1|2|0`
     for `V` and `A|B|C|1|2|0` for `I` (a current has no line-to-line or
     phase-to-neutral form).
   - Phase-to-neutral voltage: `wwPhaseToNeutralVoltageHtml/Text/Svg()`
     and `wwLineToLinePhaseToNeutralFormulaHtml/Text()`
     (V<sub>RY</sub> = V<sub>RN</sub> − V<sub>YN</sub>). Use them where
     the quantity *is* the phase-neutral phasor (e.g. the Calculator);
     the established V<sub>A</sub>/V<sub>AB</sub> = V<sub>A</sub> −
     V<sub>B</sub> forms elsewhere are unchanged. A phase angle stays
     V<sub>R</sub> ("V<sub>R</sub> angle").
   - Semantic wrappers: `wwVoltageSymbol*(subscript)`,
     `wwRoleLabelHtml/Plotly/Svg/Text(roleKey)` (for `Va..Vc`,
     `Ia..Ic`, `V1/V2/V0`, `I1/I2/I0`), `wwPhaseVoltage*()`,
     `wwPhaseCurrent*()`, `wwLineToLinePairHtml()`,
     `wwLineToLineFormulaHtml/Text()`, `wwCalculatedChannelName*()` and
     `wwChannelDisplayName*()`.
   - If a new kind of symbol is needed, extend this layer. Do not create
     a page-specific formatter.
2. CSS: only `.ww-electrical-symbol` (the atomic wrapper) and
   `.ww-electrical-sub`. No component-specific `<sub>` rules.
   - Static markup that cannot call the helper must emit the exact shape
     `<span class="ww-electrical-symbol">V<sub class="ww-electrical-sub">A</sub></span>`.
   - **Composed rich labels.** Rich electrical/system symbols embedded
     in names or sentences must be composed through the shared
     rich-label helper `wwRichLabelHtml()` (one plain-inline
     `.ww-rich-label` unit), so ordinary word spacing survives
     inline/flex/grid rendering. Built as bare siblings, a flex/grid
     parent trims each text run's edge spaces ("Default
     ContextV<sub>AB</sub>"). Never patch this with `&nbsp;`, margins
     or per-page spaces. The name/formula/expression helpers already
     return one unit; a new composition (`"Selected: " + name`,
     `symbol + " magnitude"`) wraps its whole result.
   - **Operation text.** Readable operation descriptions use a space
     before `(`, e.g. `RMS (channel, ...)`, `Abs (channel)`. Symbolic
     forms stay symbolic (`−x`, `|x|`, `k × x`, `A + B`). Existing
     stored names are never rewritten.
   - Guards: `backend/tests/test_frontend_rich_label_composition.py`
     (static) and `browser-tests/text-spacing.spec.js`, which measures
     rendered glyph gaps (`support/text_spacing_helpers.js`).
3. Where rich text cannot render (native `<option>` text, `title` and
   `aria-label` attributes, `textContent` pipelines, backend-supplied
   messages), use `wwElectricalSymbolText()` or plain concatenated text,
   and note why in a code comment. Do not build a custom workaround.
4. Never change internal identifiers, API values, domain values, stored
   names or selectors for presentation. Plotly trace identity lives in
   `meta`/`uid`, never in the display name.
5. Drive formatting from semantic metadata (`phase_member`, member,
   role keys, `voltage_representation`), never by parsing names or
   running regexes over free text. A channel name gets notation only
   when metadata proves it is the system-generated default. Formulas use
   the formatter for **every** symbol and every system-generated input
   name, never a mix of rich and plain.
6. Never put rich notation inside editable fields. Do not introduce
   `contenteditable` or rich-text inputs for this.
7. Out of scope, so do not convert:
   - impedance/fault-loop labels (`Za`, `Zab`, "Fault loop AB");
   - protection-role names;
   - descriptive words such as "Positive Sequence".
8. Verify visually, not just in the DOM. A new surface showing symbols
   needs a browser assertion with
   `expectTrueSubscripts()` (`browser-tests/support/electrical_notation_helpers.js`),
   which measures rendered glyphs. `backend/tests/test_frontend_electrical_notation.py`
   guards the formatter shape, bypasses and underscore forms.
9. **Phase display convention** ([DEC-118](docs/project-memory/DECISIONS.md#dec-118--context-specific-engineering-notation-inherits-the-phase-display-convention-of-its-measurement-group--engineering-context-canonical-abc-stays-internal)).
   This rule is mandatory.

   > Context-specific engineering notation inherits the phase display
   > convention of its authoritative Measurement Group / Engineering
   > Context. Canonical A/B/C identities remain internal. Generic UI
   > wording remains fixed.

   - An R/Y/B bay shows V<sub>R</sub>, V<sub>RY</sub> =
     V<sub>R</sub> − V<sub>Y</sub>, and `KPDN1 VRY`. An A/B/C bay in the
     same workspace keeps V<sub>A</sub>, V<sub>AB</sub>, `MCRS VAB`.
   - **Phase currents** use the same map (no second detector).
     Context-specific phase-current notation inherits the same phase
     display convention as voltage. Canonical `Ia/Ib/Ic` identities remain
     internal; display labels follow the context, e.g. I<sub>R</sub>/
     I<sub>Y</sub>/I<sub>B</sub> (`IR/IY/IB`) for R/Y/B and
     I<sub>A</sub>/I<sub>B</sub>/I<sub>C</sub> (`IA/IB/IC`) for A/B/C.
     Sequence currents I<sub>1</sub>/I<sub>2</sub>/I<sub>0</sub> never
     follow a phase convention.
   - Never hard-code A/B/C into a context-specific result label (resolved
     role, pair, formula, generated name, trace name, resolved
     measurement, readiness/measurement prose). Pass the context's
     `phase_display` as the formatter's trailing `phaseDisplay`
     argument. Get it from `EngineeringContextOut`, L-L readiness or the
     Compliance measurement response (the frontend uses
     `wwNormalizePhaseDisplay()` / `wwEngineeringContextPhaseDisplay()`).
     The backend uses `phase_identity.phase_symbol_text()` for prose.
   - Never detect a convention from channel names in a page or analyzer.
     The single authority is
     `phase_identity.resolve_phase_display_convention()`. It never
     guesses: a lone `VB`, conflicting or unlabelled phases give
     `canonical_fallback`.
   - The convention does not apply to:
     - generic wording ("Phase A Voltage", manual inputs, Reference
       Profile members);
     - sequence symbols (V<sub>1</sub>, I<sub>2</sub>);
     - source/custom names;
     - canonical values (`Va`, `phase_member`, `member`, output ids,
       trace `meta`).
   - A new display convention is one entry in
     `PHASE_DISPLAY_SYMBOLS_BY_CONVENTION` plus the frontend mirror
     `WW_PHASE_DISPLAY_SYMBOLS_BY_CONVENTION`. A parity test guards the
     two.

## Frontend design principle — engineer-task-first

**Mandatory.** Applies to all frontend features —
waveform analysis, Measurement Groups, calculators, protection analysis, file
management, and future modules.
([DECISIONS.md — DEC-214](docs/project-memory/DECISIONS.md#dec-214--frontend-design-must-be-engineer-task-first-not-backend-schema-first))

> **The frontend should be designed around what engineers need to accomplish,
> not around every operation available in the backend.**

**A. Task-oriented design.** Identify the engineering task first. Design the
simplest effective workflow for that task. Do not translate backend data models,
API parameters, service operations or database fields directly into visible
controls.

**B. Minimum necessary input.** Only request information the application
genuinely needs from the user. If reliable information is already available from
imported recordings, existing configuration or backend calculations, reuse it
automatically. Do not ask users to repeat what the application already knows.

**C. Automatic resolution with appropriate manual intervention.** Determine
engineering properties automatically where sufficiently reliable evidence exists.
When automatic resolution fails and the information is necessary, present the
relevant manual input clearly. When an automatic determination is incorrect,
provide an appropriate correction mechanism. Never silently invent values or
bypass safety constraints to simplify the interface.

**D. Do not expose backend implementation details unnecessarily.** Backend
functionality does not automatically justify a frontend control. Internal
authority modes, detection states, service parameters, reset operations and other
technical mechanisms should remain internal unless they support a genuine user
task. Advanced Settings must contain meaningful exception-handling controls, not
surplus backend parameters.

**E. Every visible control must justify its existence.** Before introducing a
control, answer:
1. What engineering task does this control help accomplish?
2. Why does the user need to interact with it?
3. Can the engine perform this operation automatically and reliably?
4. What happens if the user does nothing?
5. What are the consequences of using this control?
6. Is it needed in the normal workflow, only during exceptional circumstances, or
   not needed in the frontend at all?

If the control has no clear user value, do not introduce it.

**F. Clear and unambiguous terminology.** Use concise, technically accurate
language familiar to power-system engineers. Avoid internal software terminology
when a clearer engineering description is available. Avoid ambiguous labels
(e.g. "Revert to Automatic" when reversion may simply return a value to
unresolved). Attach provenance to the relevant individual property rather than
displaying a misleading combined status.

**G. Progressive disclosure.** Keep routine workflows simple. Show advanced
configuration only for legitimate corrections or specialist tasks. When user
input is genuinely required for an unresolved state, make the necessary input
readily accessible rather than hiding it in advanced settings.

**H. Engineering correctness remains mandatory.** Simplifying the frontend must
never compromise engineering correctness. Preserve: authoritative backend
validation, measurement and reference compatibility, physical calibration
integrity, calculation correctness, configuration provenance, dependency
invalidation, and clear unresolved and error states. A simple UI does not mean
making unsafe assumptions.

**I. UI/UX and performance are first-class requirements.** Design for efficient
engineering workflows, responsive interactions, minimal unnecessary clicks, clear
system feedback, consistent visual hierarchy, appropriate screen-space use
(including 13-inch laptops), large-waveform performance, and existing application
typography, theme and interaction conventions.

### UX review gate for new frontend features

Before implementing a new frontend feature, establish:

- The user's actual engineering objective.
- The minimum necessary inputs.
- What the backend can determine automatically.
- What genuinely requires user intervention.
- The normal workflow, and exceptional/unresolved scenarios.
- The purpose of every major control.

This is a design discipline, not an approval gate for every minor UI change.

### Standing UI/UX philosophy ([DEC-226](docs/project-memory/DECISIONS.md))

Mandatory for every frontend change. Compact, clean, intuitive interfaces with
short familiar labels (`Sample index`, `Row order`, `Unknown`, `Ready`,
`Convert`). No internal architecture, backend terminology or reason codes shown
to users; no lengthy or redundant explanatory text. Prefer tooltips, contextual
information and relevant warnings (progressive disclosure) to cards, badges,
banners and extra headings. Preserve the enhanced components, typography,
spacing, padding and interaction conventions. Brevity must never hide a
material engineering limitation. Wording and presentation are confirmed in
owner UAT.

## Ground rules

- **GitHub is the single source of truth.** Never fix an environment by editing
  files on a host. A VPS checkout is a deployment artefact, not a workspace.
- **PROD deployment is manual, always.** Do not deploy to production unless
  explicitly asked, and never by any automated trigger. DEV deploys itself
  automatically after CI succeeds on `main` ([DEC-036](docs/project-memory/DECISIONS.md#dec-036--dev-deployment-is-automatic-after-ci-succeeds-on-main-prod-remains-fully-manual))
  — the manual `workflow_dispatch` deploy workflow remains available as a
  DEV fallback and is the only way to reach PROD.
- **Configuration lives in one place.** Only [backend/app/config.py](backend/app/config.py)
  reads the environment; everything else receives a frozen `Settings`. Do not
  add `os.environ` reads elsewhere, and do not perform I/O at import time.
- **Compose stays portable.** [compose.yaml](compose.yaml) must run unchanged on
  Windows, macOS and Linux — no host paths, no UID/GID, no external networks, no
  provider-specific assumptions. Host-specific detail belongs in
  [compose.prod.yaml](compose.prod.yaml), read from the environment.
- **Four environments must keep working:** Windows laptop (no Docker, no SSH),
  Mac (optional Docker, SSH), VPS DEV, VPS PROD. See [README.md](README.md).
  Changes that only work with Docker, or only on a Mac, are not acceptable.
- **Dependencies are pinned exactly** in [backend/requirements.txt](backend/requirements.txt)
  and [backend/requirements-dev.txt](backend/requirements-dev.txt).

## Storage invariants

Two rules in [backend/app/storage.py](backend/app/storage.py) are load-bearing;
neither may be relaxed without an explicit decision:

1. Caller-supplied filenames can never escape the storage root.
2. Files in the `original` category are write-once.

## Tests

```bash
cd backend
pytest
```

The suite must pass before deployment; CI enforces this. Add tests alongside
behaviour changes — the storage and configuration layers in particular are
covered thoroughly and should stay that way.

## Current milestone

Milestone 1 is foundational hardening only. Not yet in scope: PostgreSQL schemas
and migrations, authentication, object storage, and Powerwave engineering/domain
features.
