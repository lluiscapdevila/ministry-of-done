# Engineering review: preserving capabilities while simplifying the Ministry

Reviewed **2026-12-01**, baseline **`S50`**, clean worktree. This is an assessment and implementation recommendation, not an implemented refactor. The executable baseline is `S15`; the difference to the reviewed revision is documentation only. No push, publication, deployment, Cloud connection or live model call was made.

Implementation follow-up: [changes and validation](2026-12-01-simplification-implementation.md). The findings and estimates below remain the pre-change review record.

## Decision

**Retain the architecture. Prioritize a consistent scenario deadline/evidence boundary and narrower database reads.** There is no evidence for a new framework, generic repository, generic workflow engine or broad rewrite. The current module and transaction boundaries usually earn their cost.

The easy, defensible LOC reduction is modest: approximately **15–30 net lines** from bounded cleanup, before any new regression tests. An optional integration-lifecycle helper could remove another **10–12 lines**, but its benefit is less compelling than keeping ownership explicit. These are review estimates, not measured patches or a promised total; the correctness improvements below can add code. This review did not establish a larger safe reduction; the most obvious large deletions would remove supported compatibility or verification capabilities.

The existing scorecard remains unchanged: this review introduces no implementation and no new numerical grading rubric. A low branch count does not establish that deadline, clock or failure-evidence contracts are complete.

## Measured baseline

Counts cover tracked `.ts`, `.mjs`, `.sql`, `.html` and `.css` files. Physical lines include comments and whitespace; nonblank lines still include comments. Markdown, configuration, lockfiles, generated builds, dependencies and local evidence are excluded.

| Scope | Files | Physical lines | Nonblank lines |
|---|---:|---:|---:|
| Runtime source, excluding `src/testing`, including HTML/CSS | 62 | 5,585 | 5,516 |
| `src/testing` probes and fixtures | 8 | 810 | 787 |
| Scripts, including the native container probe | 27 | 2,933 | 2,887 |
| Tests | 19 | 3,646 | 3,584 |
| SQL migrations | 5 | 325 | 317 |
| **Total** | **121** | **13,299** | **13,091** |

Tooling, tests and probes comprise **7,389 lines**, about **56%** of this count. Removing them is not equivalent to simplifying the running product while preserving its verification capabilities.

The unchanged branch-complexity proxy reports runtime **59 TS files / 427 functions / max 15**, all source **67 / 478 / max 15**, and scripts **26 / 307 / max 13**. All three scopes have **zero functions above 15**. Tests, SQL, HTML/CSS and the `.mjs` container probe are outside this metric. The domain action dispatcher at 15 remains cohesive; splitting it merely to lower the maximum is unwarranted.

## Confirmed gaps

### C1. Scenario deadlines and failure evidence have inconsistent ownership — first improvement

**Confidence: high; local harness behavior, not a production application failure.** P4 checks its deadline after the action, then starts another independent 15-second trace-settling wait: [runner.ts:200–218](../../scripts/p4/runner.ts#L200). P3 checks between actions, with outcome verification afterward: [runner.ts:25–32](../../scripts/p3/runner.ts#L25). P5 has an action timer, but launches Chromium before entering the report-writing `try`: [runner.ts:9–24](../../scripts/p5/runner.ts#L9). P3 likewise performs visitor/setup reads before its evidence boundary: [runner.ts:11–18](../../scripts/p3/runner.ts#L11).

**Observed checks:** a probe called the real P4 runner with the unchanged `clerk-worker-restart` definition, stubbed I/O and a simulated clock. Work finished just inside the 90,000 ms budget; trace settling crossed it. The runner returned normally and wrote **`passed: true, elapsedMs: 90005`**. A separate probe injected failure into the actual P3 runner's visitor setup: it rejected and wrote **no scenario report**. These are deterministic control-flow probes, not 90-second wall-clock or live-service experiments.

**Smallest sufficient change:** reuse the existing `remainingUntil` absolute-budget mechanism across actions and required outcome/trace checks; place setup within the evidence boundary. Keep scenario-specific action and evidence schemas. Separate the scenario budget from a bounded cleanup budget, preserve the original error if evidence collection also fails, and cancel/drain owned work before closing resources. A bare `Promise.race` does not stop its losing operation. Retain the outer test-process timeout as a last resort.

**Counter-evidence/trade-off:** P3 has a CLI hard guard; integration tests have larger hard timeouts; outer harness `close()` still cancels work and closes services. This is not evidence that the baseline leaked resources. P5 already has stronger action-timeout handling. Consistent enforcement and complete evidence will probably add a few lines; a generic scenario engine is unnecessary.

**Verification:** delayed action and delayed trace settling at the deadline; failed visitor setup and browser launch; evidence-write failure preserving cleanup and the original error; one real P3/P4/P5 case followed by the aggregate gate. This applies the timeout-coverage concern in [S1, AWS's timeouts discussion](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/); the repository's declared deadlines, not an invented SLO, determine acceptance.

### C2. The clerk compatibility route mixes clock sources

**Confidence: high; diagnostic inconsistency under host/database clock skew.** The compatibility `/api/applications/:id/clerk` route passes `Date.now()` into `readClerkView`: [clerk-http.ts:25–29](../../packages/ministry/src/adapters/clerk-http.ts#L25). That projection compares the value with the database-derived terminal time plus the clerk deadline: [clerk-view.ts:21–27](../../packages/ministry/src/adapters/postgres/clerk-view.ts#L21). The dossier path instead supplies PostgreSQL's clock: [dossier.ts:39–44](../../packages/ministry/src/adapters/postgres/dossier.ts#L39).

**Observed check:** using a valid completed domain application and a stubbed empty clerk query, the real projector returned `null` at database time 59 seconds after completion, but `workflow_not_started` for a host clock two minutes ahead. Actual deployment clock skew was not measured.

**Smallest sufficient change:** obtain database time in the authorized clerk read transaction, preserving ID validation, session ownership, not-found behavior and the existing DTO. Prefer a coherent application/time/view read over another host-clock abstraction.

**Counter-evidence/trade-off:** the current browser consumes the dossier's clerk projection, which already uses database time. This affects the retained compatibility endpoint and diagnostics, not the application completion decision. Expect a small addition, not a LOC saving.

**Verification:** host clock ahead and behind the database at the deadline boundary, missing/present explanation, and foreign-session denial. Keep the route until its compatibility contract is explicitly retired.

### C3. Known boundary-checker type-import gap remains open

**Confidence: high; previously documented, not a new regression.** [boundaries.ts:31–33](../../scripts/boundaries.ts#L31) reads `TSImportType.argument`; the pinned Babel parser supplies `source`. The existing characterization test deliberately preserves this behavior. The review probe reconfirmed that `type Pool = import("pg").Pool` in a domain file produces **no violation**.

**Smallest sufficient change:** inspect the pinned node's `source` and update characterization into an enforcement regression for allowed/forbidden type-import expressions. Make this an explicit checker behavior fix, separate from behavior-preserving refactoring. Check the existing indirect-require and empty-literal policy deliberately; this convention guard is not a security sandbox.

**Counter-evidence/trade-off:** no current domain/application type-import expression was found in the prior characterization, and static `import type` declarations are already inspected. This is an enforcement gap, not evidence that a forbidden runtime dependency exists today. The fix is approximately LOC-neutral and needs no new dependency or AST framework.

**Verification:** permitted inward type imports, forbidden infrastructure imports and re-exports, existing diagnostic ordering, parser failures, types and the repository boundary gate.

## Supported simplifications and enhancements

### I1. Remove redundant reads while retaining authorization and transaction boundaries

These are source-confirmed unnecessary query paths. Their latency benefit is **unmeasured**; the proposal is fewer database calls and less data materialization, not a claim that the current application is slow.

| Path | Current evidence and smallest change | Expected effect | Compatibility and verification |
|---|---|---|---|
| Receipt replay | `execute`/`perform` already load and lock an application, then `replay` loads it again: [commands.ts:52–56,109–112,140–150](../../packages/ministry/src/application/commands.ts#L140). Pass the existing authorized application into replay and reuse it only when its ID matches the stored receipt. | Avoid **two SQL calls** on matching non-request command/effect replays: another lock query and aggregate read, as shown by [store.ts:28–34](../../packages/ministry/src/adapters/postgres/store.ts#L28). Likely LOC-neutral or slightly larger. | Request replays still load the application named by the receipt. Preserve digest conflict, version checks, session→application lock order and replay-before-admission behavior. Verify concurrent replay, changed payload/application IDs, foreign owners, lost responses and paused intake. |
| Score delivery | [PostgresClerks.score:241–258](../../packages/ministry/src/adapters/postgres/clerks.ts#L241) already joins the explanation, then calls `readExplanation` to retrieve its original run ID and experiment reference. Select those two fields in the existing join. | Avoid **one SELECT per score delivery** and full explanation materialization; roughly **0–2 net lines** removed. | Preserve application ownership filter, missing-score and missing-attribution failures, original run/variant identity and acknowledgement retry semantics. Verify cross-application lookup rejection and the existing attributed-score scenarios. |
| Certificate endpoint | [dossier-http.ts:16–24](../../packages/ministry/src/adapters/dossier-http.ts#L16) builds the full dossier, then returns only the certificate. Reuse certificate derivation in a focused authorized read within the same snapshot isolation boundary. | For a completed application, avoid **five of six projection query calls**, including the facts query's 14 count subqueries. Transaction setup and authorized application reads remain. Adds a small focused read path; not a LOC reduction. | Preserve certificate identity, prerequisites, owner isolation, 409 not-ready and 503 missing-proof responses. The browser already uses the dossier certificate, so this is not its polling hot path. Verify query counts and HTTP/SQL contracts before measuring timing. |

Do **not** remove `readApplication`'s fresh post-lock statement snapshot as part of this work. The proposed replay reuse applies after that original lock/read has already completed in the same transaction. Do not replace the dossier's coherent snapshot with independent browser requests or cached counters.

The A3 agreement's prose suggests receipt checking before application locking; the implementation and P1 decision use the established session/application protocol. Clarify that wording alongside any replay change rather than changing lock order to match an imprecise sentence.

### I2. Consolidate only small, stable fixture mechanisms

| Candidate | Evidence and preserved distinction | Estimated net reduction |
|---|---|---:|
| Pure reflecting-application fixture | An exact normalized-line scan found a 15-line shared construction sequence in [P3Harness:113–127](../../scripts/p3/harness.ts#L113) and [P4Harness:40–54](../../scripts/p4/harness.ts#L40). Share only construction of a valid reflecting application, with explicit session/time inputs. P3 must retain direct insertion of a completed fixture without a completion receipt; P4 must retain the real completion command that creates the receipt and clerk outbox intent. | **8–12 LOC** |
| Hook arming/readiness reader | [P3Harness.arm/ready:45–60](../../scripts/p3/harness.ts#L45) and [desk.integration.ts:75–93](../../tests/desk.integration.ts#L75) repeat the same file protocol. A narrow helper may own only the directory, arming value and parsed payload contract. | **6–10 LOC** |
| Redundant private guard / unused type | The private `sign` ownership check at [transitions.ts:83](../../packages/ministry/src/domain/transitions.ts#L83) repeats the mandatory earlier check at 107–109; only `transition` calls it. `CloudConfig` at [release-config.ts:97](../../packages/ministry/src/runtime/release-config.ts#L97) has no other tracked TS/MJS textual reference. | **2 LOC** |

These estimates include replacement helper/call overhead, exclude added tests and are not additive with arbitrary formatting changes. The export scan is a text-reference heuristic, not a whole-program dead-code proof. Keep the **outer** signer check: ownership rejection must still precede terminal/expiry handling. Keep atomic `.ready.pending`→`.ready` publication unchanged. No general fixture DSL, configurable state seeder or new package is justified by these small savings.

The three integration wrappers also repeat start/run/close. A tiny `withHarness` could save another **10–12 LOC**, but explicit test names, timeout budgets and teardown ownership are valuable. Defer that extraction unless the deadline work produces a genuinely shared lifecycle contract.

### I3. Decouple client construction from the v1 workflow module when touching that boundary

The shared client factory and workflow policy live in [application.ts:23–59](../../packages/ministry/src/workflows/application.ts#L23). Seven production files and two tests reference that factory; v2 workflows and the Cloud bootstrap import it from the v1 implementation module. This is a navigation/change-boundary issue, not a current runtime failure.

Move the shared SDK client construction/type and shared policy to a focused module when that area next changes. Keep the P0 client's identity and middleware separate, and keep both versioned workflow implementations and their durable IDs intact. Expect approximately neutral LOC; the benefit is that changing or eventually retiring v1 no longer owns shared client setup. Validate package imports, function registration and the existing v1-in-flight upgrade case. It does not merit a standalone large redesign.

## Designs to retain

- **Atomic command receipts, state writes and outbox intent.** They close an observed failure boundary; replacing them with direct event sends would lose recovery behavior. The relay can redeliver, so receiver identities and idempotent effects remain necessary. [S4: transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html) explains this trade-off; local race/recovery tests supply the repository evidence.
- **Distinct native workflow functions and v1/v2 histories.** Step IDs, event names and incompatible batching/priority/debounce configurations are contracts. [Decision 0005](../decisions/0005-p3-departments.md) permits v1 removal only after applications/runs drain and the replay window closes. Removing its 205-line handler now would remove a supported capability. [P1: Parallel Change](https://martinfowler.com/bliki/ParallelChange.html) makes contraction conditional on completed migration; local-only status does not automatically close the agreed replay window.
- **Pure domain policies and the narrow transaction/clerk ports.** A generic repository or command dispatcher would obscure locking, natural keys, caller intent and sidecar authority. There is no demonstrated workload or deployment reason to split this modular application into services.
- **Sanitized UI DTOs, explicit asset allow-list, stale-read fences and stable retry IDs.** Their apparent repetition protects privacy and browser recovery. Do not export server application objects to the browser or replace the asset allow-list with a broad directory mount to shorten files.
- **Scenario-specific assertions and different seed completion paths.** Retain failure injection, fixture AI attribution, live native control checks and package isolation. P0 remains an active compatibility workbench, not unreferenced scaffolding.

This applies [D1: Parnas's change-boundary criterion, “The Criteria,” printed p.17 / PDF p.21](https://prl.khoury.northeastern.edu/img/p-tr-1971.pdf#page=21): hide a meaningful design decision rather than divide by file size. [D2: Fowler's Extract Function catalog sketch](https://refactoring.com/catalog/extractFunction.html) supports a small named operation where its contract earns the extra indirection; only the public catalog sketch was consulted, not the full book.

## Suggested implementation order and acceptance

1. Fix C3 as an explicit tooling behavior change with focused positive/negative syntax cases.
2. Address C1 with one absolute scenario budget and reliable failure evidence, preserving per-scenario ownership and assertions. Add the delayed-settle/setup-failure regressions before consolidation.
3. Fix C2 and simplify the score read in separate small commits. Validate clock-source consistency and original-run attribution.
4. Reuse the locked application on replay, retaining request replay and conflict/authorization semantics. Exercise real Postgres races and lost-response recovery.
5. Apply the small fixture/guard/type cleanup only where the measured net reduction and readability are positive. Treat I3 as optional adjacent work. Give the certificate optimization its own decision based on query counts and expected endpoint use.

For each accepted slice, record actual LOC changes, affected query counts and any new branching rather than treating estimates as achieved savings. Preserve the current capability gate, add the targeted failure contracts, then run one final fresh committed-source `pnpm check`. No existing test/scenario, primitive, recovery path, public endpoint or supported workflow version should disappear as a side effect of cleanup. No migration is needed for the proposed initial changes; data deletion and v1 retirement are excluded.

## Inspection and validation record

The parent applied the `engineering-review` skill and consulted the curated index/review guide plus relevant modularity, refactoring, timeout, outbox and compatibility references. Primary sections used are linked above. Three independent read-only traces covered persistence/commands/clerks, browser/HTTP/projections and harness/tooling. The parent inspected the evidence, followed key call sites and ran the checks below. No agent findings were treated as approval.

**Run during this review:** tracked LOC inventory; unchanged complexity metric; bounded exact-line clone and export-reference scans; **29 unit/contract tests, all passing with zero skips**; and four targeted characterizations: known type-import bypass, simulated clerk clock skew, P4 late success and P3 missing setup-failure report. The latter use actual functions with stubbed I/O and simulated time; they do not establish live service behavior.

**Previously verified, not rerun here:** the exact executable baseline `S15` passed frozen installation, pinned Chromium and the complete **151-test/scenario gate**, zero skips, in **625.1 seconds**. The parent checked its retained verification manifest and confirmed that the reviewed HEAD differs only in documentation. The earlier failed run and its separate readiness-publication fix remain recorded in [P6 evidence](../p6-evidence.md#retained-hotspot-refactor).

**Not established:** implemented savings, production latency/capacity, real host/database clock skew, live deadline fault injection, Cloud operation, remote CI, live model quality or public release acceptance. No source or test implementation was changed by this assessment.

Local evidence is ignored under `.local/engineering-review-loc.json`, `.local/engineering-review-unit.log`, `.local/engineering-review-probes.ts`, `.local/engineering-review-probes.json` and the probe report directory recorded in that JSON. The probe wrote a deliberately late passing report under its own isolated evidence directory; it is not part of the aggregate success record.
