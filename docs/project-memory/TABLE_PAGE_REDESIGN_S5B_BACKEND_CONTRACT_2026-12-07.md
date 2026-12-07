# Table Page Redesign — S5b backend integration contract (definitive, 2026-12-07)

Status: **contract for the future S5b frontend slice; S5b is NOT authorised.** It describes the backend as implemented and verified at the end of S5a-1 (final closure). It adds no behaviour. Authority: [DEC-221 Amendments 9–11](DECISIONS.md), the [final closure record](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md) and the parent [S5a-1 record](TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md). Nothing here is a frontend design: the Synchronise control, rendering, interaction state and wording belong to S5b and need the owner's design approval.

Tags: `[FACT]` implemented and tested · `[S5b]` obligation on the future frontend · `[LIMITATION]`.

## 1. Endpoints

All four are `POST /api/v1/workspaces/{workspace_id}/table-groups/{group_id}/…`, where `group_id` is the authoritative Time Group id (the origin member's `source_id`, unchanged from the shared derivation).

| Endpoint | Purpose | Builds a union index? |
|---|---|---|
| `eligibility` (`build_index` omitted / `true`) | **full preparation** — assess, then build or reuse the union index | yes (or reuse) |
| `eligibility` with `"build_index": false` | **assessment only** — engineering status, refusals, tokens, preparation estimate | **never** |
| `window` | a page of union rows with the requested columns | on demand, if none is cached |
| `range`, `nearest` | row range for a time range / nearest row to a time | on demand, if none is cached |

`[FACT]` `build_index` is additive: a client that never sends it gets exactly the pre-C-8 behaviour. There is no new endpoint, no background job and no new service.

## 2. Request

```json
{ "participants": [ { "source_id": "…", "channels": [ { "kind": "analog", "name": "…" } ] } ],
  "build_index": false,
  "expected_group_revision": "<tokens.revision as last read, optional>" }
```

The client declares the participants and the channels it wants; **the backend alone decides the group relationship** (a participant that is not a member of the group the backend derived is `422 table_group_participant_invalid`). `window` / `range` / `nearest` send `participant_ids` (the same declared set) and, for `window`, the columns.

## 3. Response — three separate things

The response keeps three questions apart, and a client must never merge them.

| Question | Where | Values |
|---|---|---|
| **Engineering eligibility** — may this selection be synchronised? | `status`, `refusals[]` | `eligible`, `refused`, `single_participant`, `not_applicable` |
| **Preparation state** — does an exact union index exist? | `preparation.mode`, `preparation.state`, `preparation.exact_union_available` | mode `full` / `assessment_only`; state `prepared_new`, `prepared_existing`, `not_prepared`, `not_applicable` |
| **Operational error** — could the server do the work now? | HTTP status | `409 table_group_revision_changed`, `422 table_sync_resource_limit`, `503 table_sync_busy`, `404`, `422` |

* `refusals[]` carries `code`, `gate` (1 = timing of every member, 2 = native sample integrity of participants only), `source_id`, `reason`, `message`. Refusal codes are the S5a-1 vocabulary (for example `timestamp_anchor_not_authoritative`, `timing_coverage_not_established`, `mixed_time_bases`, `duplicate_timestamp_keys`, `non_monotonic_timestamp_axis`, `unsupported_time_axis`, `group_span_exceeds_transport`).
* `preparation.estimate` (assessment only): `participating_native_rows`, `estimated_retained_bytes`, `estimated_working_bytes`, `max_entry_bytes`, `working_memory_bytes`, `within_configured_limits`, `limit_reason`. It is row-count arithmetic against the configured limits; it is **static** and says nothing about momentary availability (a busy build slot, other workspaces' cache use).
* `timeline` (exact union row count, key range, coincident keys), `time` and `diagnostics` are present **only when an exact index exists**. An assessment never reports a union row count it has not computed: `exact_union_available` is `false` and `timeline` is absent unless a valid index was already cached.
* `tokens` (`membership`, `participants`, `timing`, `revision`) identify the state the answer was computed from. Send `tokens.revision` back as `expected_group_revision`.

**`status: eligible` is not a promise that preparation will succeed.** It means the engineering rules pass for this selection. A later full preparation can still be refused for resources (`422 table_sync_resource_limit` — also predicted by `estimate.within_configured_limits: false`) or be momentarily unavailable (`503 table_sync_busy`, with `Retry-After`).

## 4. Request patterns `[S5b]`

| User action | Backend call | Notes |
|---|---|---|
| Synchronise **OFF** (default); any selection change | **none** to the synchronised endpoints | The independent S3 / S4 tables are unchanged and need nothing from S5. |
| Selection / participant change while Synchronise is ON, or to decide whether the control may be offered | `eligibility` with `build_index: false` | ≈ 15 ms API warm (≈ 0.5 ms service); builds, admits and evicts nothing; reports an existing valid index without extending its lifetime. |
| User presses **Synchronise** (or a synchronised view is first needed) | `eligibility` with `build_index` true **once**, then `window` | The index is built once and reused by every later `window` / `range` / `nearest`. |
| Channel activate / deactivate **within the same participant set** | `window` (columns change) | Same index (a cache hit); no new eligibility is required. |
| **Rapid selection changes** | assessment-only calls | Cheap and side-effect free, so a superseded call needs no cancellation on the server; the client applies only the answer whose `tokens.revision` matches its latest selection. |
| **Unsynchronise** | none | No release endpoint exists or is needed: the entry is least-recently-used and bounded by the cache and the workspace quota. The independent tables are unchanged. |
| **Workspace reset, source removal, time-reference change** | none | The backend invalidates every affected index and any build in flight automatically (epoch). The next call returns the current tokens or a `409`. |

**Recovery from `409 table_group_revision_changed`** (the body carries the current `tokens`): perform **one** `eligibility` call, re-apply the state rules, retry the user's action **once**; a second consecutive `409`, a `table_sync_busy` or a `table_sync_resource_limit` is shown to the user (honouring `Retry-After`, at most one automatic retry) and **never retried in a loop**.

## 5. What the frontend must not do

* Never decide group membership; the group is what the backend returns.
* Never send a building `eligibility` on every channel-toggle or selection event.
* Never treat `status: eligible` as "prepared", and never treat `preparation.state: not_prepared` as a problem.
* Never invent a union row count from `estimate`; only `timeline.row_count` is a union row count.
* Never remove or reinterpret a refused group's members; a refusal keeps the membership and the recordings stay available as independent tables.
* Do not read BEN / CSV provenance or timestamps itself; refusals explain why (`reason`).

## 6. Guarantees the backend gives `[FACT]`

* Eligibility rule: **Gate 1** (authoritative timing: anchor, provenance, basis, origin and finite coverage endpoints) is evaluated for **every** member **without scanning an inactive member's native samples**; **Gate 2** (duplicate keys, ordering, finite samples, transport span) applies to **participants only**, in full, at activation. Inactive members with duplicate keys, disorder, a non-finite interior sample or an unsupported transport span are **eligible**; activating one then refuses the group at Gate 2 and keeps the membership unchanged.
* Refusal never removes a member and never derives a replacement group.
* Assessment-only mode is read-only: it does not construct an index, admit or evict a cache entry, reserve a build slot, materialise a union timeline or value matrix, or extend an existing entry's lifetime.
* Full preparation re-validates the **current** state (it never trusts an earlier assessment), keeps single-flight (identical concurrent requests build once), epoch invalidation and the resource limits.
* No stale index is inserted after an invalidation, and no stale result is returned as current.

## 7. Limitations `[LIMITATION]`

* The estimate is static; the only authority on whether preparation succeeds is the preparation itself.
* The default limits (64 MiB cache, 50 % workspace quota, 32 MiB entry, 128 MiB working memory, 1 build slot, 64 participants, 10 s queue timeout, 64 B per row) are provisional DEV settings; a group of about 2.3 million native rows exceeds the default entry limit and is refused with `422 table_sync_resource_limit` (the assessment says so beforehand). A production sizing assessment is mandatory before any PROD release.
* The synchronised path inherits the importer provenance limits (U-7) and the C-5 guard (CSV / Excel spread repeated stamps and BEN SubBen undecodable trigger fractions are refused).
* Concurrent in-process requests share one interpreter; wall-clock latency of simultaneous requests is not a per-request figure.
* Browser-side rendering performance of a synchronised table is not measured (S5b).
