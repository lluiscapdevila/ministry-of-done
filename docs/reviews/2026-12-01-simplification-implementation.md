# Review implementation: preserved capabilities and fewer redundant reads

Baseline: `S10` (2026-12-01). Local implementation of the [engineering review](2026-12-01-simplification-review.md), delivered as one commit. No remote, push, publication, deployment, Cloud connection or live model call is authorized or performed.

## Changes and retained contracts

- **C1 — deadline and failure evidence:** P3/P4/P5 setup, actions, assertions and required trace settling share one absolute budget. Native polling/HTTP calls inherit an async-local tooling deadline; late continuations keep that expired scope. On failure, owned browser/native work is interrupted and drained with a separate 10-second allowance. Setup failures now write reports; cancellation is attempted even when evidence fails. Nested cancellation/drain failures remain in JSON and thrown errors, with the original error primary. Finalization never abandons an evidence/cleanup promise to a timer race. Its 15-second collection start/acceptance budget permits already-started bounded SQL to settle, recording overruns and retaining returned evidence. It is not a promise to forcibly cancel arbitrary I/O; outer guards allow 45 seconds for failure teardown. Scenario deadlines and individual assertions remain unchanged.
- **C2 — clock consistency:** the clerk compatibility route now reads the authorized application, database clock and clerk projection in one repeatable-read snapshot. The dossier uses the same clock reader. ID validation, session isolation and public response shapes remain intact.
- **C3 — boundary enforcement:** the pinned Babel type-import `source` is inspected. Direct `module.require` and empty module paths are now rejected too, with explicit syntax regressions. This is a deliberate tooling behavior change; the checker remains a convention guard, not a JavaScript security sandbox.
- **I1 — narrower reads:** matching non-request command/effect replays reuse the already-authorized locked application. Request replay still loads the receipt's application; digest conflict, version checks, replay-before-admission and session→application locking are retained. Score reads select original attribution in the existing authorized join. Certificate reads share the same owner/snapshot/proof boundary without constructing the full dossier. Agreement A3 now describes the actual lock protocol.
- **I2 — bounded cleanup:** shared pure reflecting-fixture construction and hook-file helpers remove repeated mechanisms. P3 still inserts a completed fixture without a completion receipt; P4 still performs the real completion command with receipt/outbox intent. Atomic hook readiness publication is unchanged. The redundant private signer check and unused CloudConfig type are removed; the earlier mandatory owner check remains. The optional integration-wrapper extraction was not adopted: explicit per-case ownership remains useful and the review made that extraction conditional.
- **I3 — shared client boundary:** `workflows/desk-client.ts` owns the shared client/policy; v1 no longer owns v2/runtime construction. P0's separate `workflows/client.ts`, both workflow versions, native function/step IDs and all twelve primitive scenarios remain intact.

There are no dependency, migration, production UI, durable history or release-mode changes. Public certificate responses retain 409/503 distinctions and canonical receipt identity. Transactional state, idempotency, privacy DTOs, provider authority and package isolation remain covered by their existing gates.

## Measurements

Same inventory and unchanged Babel branch-complexity proxy as the review. Physical LOC includes comments/whitespace; nonblank still includes comments. Counts include tracked TS/MJS/SQL/HTML/CSS, excluding docs/configuration/lockfiles/builds/dependencies/evidence. New source files are included.

| LOC scope | Before physical | After physical | Delta | Before nonblank | After nonblank |
|---|---:|---:|---:|---:|---:|
| Runtime source, excluding testing | 5,585 | 5,616 | +31 | 5,516 | 5,544 |
| Scripts | 2,933 | 3,095 | +162 | 2,887 | 3,040 |
| Tests | 3,646 | 4,035 | +389 | 3,584 | 3,961 |
| Source probes/fixtures | 810 | 810 | 0 | 787 | 787 |
| SQL migrations | 325 | 325 | 0 | 317 | 317 |
| **Total** | **13,299** | **13,881** | **+582** | **13,091** | **13,649** |

This implementation does **not** produce a net LOC reduction. Small deduplication is outweighed by failure-lifecycle enforcement, focused read paths and meaningful regressions. Runtime growth is approximately 0.6%; 551 of the 582 added lines belong to tooling/tests. No coverage, compatibility handler or endpoint was deleted to improve the count.

| Complexity scope | Files before→after | Functions before→after | Maximum before→after | Functions >15 |
|---|---:|---:|---:|---:|
| Runtime TS excluding testing | 59→61 | 427→431 | 15→15 | 0→0 |
| All source TS | 67→69 | 478→482 | 15→15 | 0→0 |
| Scripts TS | 26→29 | 307→352 | 13→13 | 0→0 |

More small functions are not themselves a complexity improvement. The concrete reductions are redundant data reads and duplicated mechanisms; the additional lifecycle code closes observed failure contracts. The proxy excludes tests, SQL, HTML/CSS and MJS, and is not cognitive complexity.

Real Postgres query-count regressions exclude transaction setup/commit and verify:

| Path | Before business SELECTs | After | Preserved evidence |
|---|---:|---:|---|
| Matching visitor command replay | 6 | 4 | Original receipt, current authorized snapshot |
| Matching worker effect replay | 5 | 3 | Same receipt/result and version contract |
| Request replay | 4 | 4 | Receipt-target application still loaded |
| Score delivery | 2 | 1 | Original run/experiment, application-scoped lookup, missing-attribution failure |
| Completed certificate read | 7 | 2 | Authorized application + canonical completion proof; 5 projection queries removed |

Before query counts are traced from baseline SQL call paths; after counts are asserted against real Postgres. Latency and capacity improvements were not measured.

## Fixed rubric v1 scores

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | 10/10 | 10/10 | No measured hotspot; explicit deadline/report/read boundaries. More LOC/functions do not earn points. |
| Overall architecture | 9/10 | 10/10 | Enforced inward dependency direction returns from 1 to 2 after closing the documented type-import gap and adding syntax regressions. The other four criteria remain evidenced. |
| Software engineering standards | 9/10 | 9/10 | New failure/query/HTTP regressions strengthen existing criteria. Remote CI and public release evidence remain partial. |
| Agentic AI engineering readiness | 8/10 | 8/10 | Original attribution and deterministic authority retained. Cloud attribution, live model quality and provider billing remain unverified. |

Criterion vectors: complexity 2/2/2/2/2, architecture 2/2/2/2/2, standards 2/2/2/2/1, agentic readiness 2/2/1/2/1. Scores use the existing limited local rubric, not a claim of perfect software or production readiness.

## Validation and provenance

Before committing the candidate: typecheck and Biome pass; 37 unit/contracts pass; 21 real Postgres command tests pass; focused clerk/certificate/HTTP checks pass. An independent read-only diff review identified a finalization race and missing nested-error evidence; both were fixed and covered by regression tests. Development regressions also caught invalid test fixture mutations of immutable evidence and an incorrect HTTP Host setup; these were corrected without weakening production guards.

Fresh committed-source verification passed from a clean Git archive of `S21`: frozen installation **6.6 s**, pinned Chromium **2.4 s**, complete `pnpm check` **621.4 s**. The aggregate ran **162 tests/scenarios** (151 TAP cases plus 11 P0 scenarios), with **zero failures, cancellations or skips**. This includes the v1-in-flight upgrade, native controls, fixture evaluation attribution, HTTP/clock/proof regressions, five concurrent visitors, local Connect recovery, restore and standalone-package validation.

The delivery commit amends only Markdown verification records after that tested candidate; executable source, tests, configuration and lockfile are unchanged. The retained source archive and verification manifest preserve the exact tested candidate. Local evidence remains ignored under `.local/simplification-verification.json`, `simplification-fresh-*.log`, `simplification-before/after-loc.json`, `simplification-before/after-complexity.log` and `simplification-verified-S21/`. The working standalone package is refreshed from that verified artifact, retaining its tested revision and checking every manifest hash; the previous package is preserved separately. The temporary verification checkout and its owned services are removed. The separate Docker image gate is not rerun by this change; its previous Linux ARM64 evidence remains scoped to `S29`. Cloud, live model, remote CI and public acceptance remain deferred.
