# Build log

## 2026-12-01 — Local repository established

- Accepted the previously reviewed architecture and implementation plan as the working baseline.
- Copied the design and upstream standards into this dedicated repository.
- Started P0 only; later implementation slices remain unstarted.
- Kept the repository local, without a remote. Installed a local push guard.
- Cloud validation and publication remain deferred by the user's instruction.

## 2026-12-01 — P0 local foundation

- Pinned the runtime, package manager, compiler, formatter, SDK and Dev Server; committed reproducible dependency resolutions.
- Added the Express P0 workbench, isolated Postgres probe ledger and owned local-service lifecycle.
- Implemented versioned scenario definitions with bounded deadlines, exact effect assertions and cleanup.
- Exercised retries, permanent failures, child invocation, early/missed events, timeout, cancellation, batching and fixture experiment variants against real local services.
- Resolved SDK documentation drift, declaration type leakage, tracing peer ranges and a batch-ordering assumption through measured checks.
- Added import-boundary checks, focused regression tests and a prepared read-only CI workflow.
- Incorporated independent review findings on deadlines, unexpected effects and startup cleanup.
- Recorded fixture mode, lifecycle policy and deferred Cloud/publication gates in decision records and the P0 evidence report.

## 2026-12-01 — P0 local verification complete

- Committed the implementation through `S51` and verified a fresh archive with a frozen dependency install and the full local gate: seven contract tests and eleven real workflow scenarios passed.
- Made incomplete cleanup retryable, preserving unfinished resources and avoiding repeated completed operations.
- Caught a real interrupt cleanup failure, replaced the CLI wrapper with Node's TypeScript loader integration, and verified that Ctrl+C stops the app, Dev Server and Postgres and removes the owned data directory.
- Independent narrow reviews found no remaining blocker in the cleanup and signal fixes.
- Restarted the local workbench. Kept all commits local with a clean tracked working tree and no remote.
- Cloud scoring/Connect, remote CI execution and P1 onward remain deferred. The Cloud command explicitly returned exit code 2 without a network call.

## 2026-12-01 — P1 domain and transactional commands

- P1 began from the P0 baseline in a local checkout.
- Implemented pure state policies, trusted session ownership, command/effect receipts, atomic audit/outbox intent and the first checksum-verified migration. Kept the transport, relay and product workflows for P2.
- Verified duplicate and conflicting commands, both terminal-race orderings, both signature/expiry orderings, the clock-after-lock rule, rollback and lost HTTP responses against real Postgres.
- The independent review found no correctness blocker and requested explicit signature/expiry race coverage; added and passed both orderings.
- A fresh archive of implementation `S35` passed frozen install and the aggregate gate: 13 unit/contract tests, 20 real-Postgres integration tests and 11 P0 workflow scenarios.
- Added a reproducible complexity proxy and fixed evidence rubric. Scores: complexity 8→9, architecture 3→8, software engineering 9→9, agentic AI readiness 3→3. Unchanged scores retain material remote/agent integration gaps.
- Recorded remaining limits in `docs/p1-evidence.md`. No remote, push, publication, deployment, Cloud workflow or model call was made.

## 2026-12-01 — P2 durable local desk

- Continued from P1 `S52`, with local commits only.
- Added the working request/assessment/signature/reflection/completion desk, native Inngest orchestration, private browser session transport, shared admission and an additive migration.
- Implemented leased outbox delivery, fenced acknowledgements, retained attempts, bounded blocking, audited local redrive and bounded application recovery.
- Independent reviews led to consistent outbox lock order, recovery readiness that recognizes late progress, an actual operator CLI, and command admission after receipt replay.
- Real execution exposed an early scheduler wake and a too-short local restart retry envelope. Completion now makes bounded distinct deadline observations; P2 runs the compiled worker with five-second retry spacing and the same three-attempt limit.
- Added eleven delivery/Postgres tests and eleven Dev Server/Chromium scenarios, including worker crash after commit, early/missed signals, lost acknowledgement, browser response loss at capacity, native sleep cancellation, retry exhaustion and early completion receipt recovery.
- Preserved the P0/P1 gates, added Chromium installation to the prepared CI workflow, and documented local recovery and deferred release boundaries.
- Retained rubric v1: complexity 9→9, architecture 8→10, software standards 9→9, agentic AI readiness 3→3. Architecture scores refer to five evidenced local criteria, not production readiness or completion of P3–P6.
- Aggregate local gate passed: 13 unit/contract tests, 31 Postgres tests and 22 workflow/browser scenarios, plus strict types, Biome and import boundaries.

## 2026-12-01 — P2 committed-source verification

- Implementation `S16` passed a fresh-archive frozen install and the full local gate: all 66 named tests/scenarios passed, with no skipped local tier.
- Retained local trace/sleep/screenshot evidence and the fresh-check log under ignored `.local/`; this follow-up changes verification documentation only.
- Kept the repository without a remote, with `push.default=nothing` and the local pre-push guard. Cloud, model calls, remote CI, publication and deployment remain deferred.

## 2026-12-01 — P3 departments and native controls

- Implemented additive workflow v2 with retained v1 handlers/step history; migration 0003 preserves earlier receipts and outbox IDs. New intake has fixed, versioned fixture profiles.
- Added separate departmental fan-out, bounded authoritative join, consultant invocation with three actual attempts, keyed stamp concurrency/priority, permit throttle, inquiry debounce and per-report dossier batching.
- Persisted work claims use leases and a shared application→attempt lock order for acquisition/completion. Abandoned attempts consume budget; stale completion is fenced. Inquiry intents, limits, original-command replay and outbox publication remain atomic.
- Added shared versioned demo/CI definitions with machine-checkable outcomes, private shortened-deadline fixtures, native trace evidence and one owned service/database namespace per case. The minimal browser now selects profiles and submits inquiries.
- Review prompted duplicate-claim protection, report-wait progress refresh, native overall-expiry coverage, stronger duplicate/effect replay assertions, structured expected counts and cleanup isolation. A follow-up success/reclaim race is covered with real transaction contention.
- Intermediate failures were diagnostic: strict parsing initially rejected SDK invoke metadata; a running development suite detected an edited migration checksum; a retained boundary test still treated v2 as an unsupported input. These were corrected without weakening stored version checks or migration drift detection.
- Retained rubric v1: complexity 9→9, architecture 10→10, software standards 9→9, agentic AI readiness 3→3. The aggregate local gate passed 96 named tests/scenarios with zero skips, plus types, Biome and boundaries. Fresh committed-source verification is recorded below. No remote, push, publication, Cloud or live model call.

## 2026-12-01 — P3 committed-source verification

- Tested implementation `S37` from a fresh Git archive with frozen dependencies and the pinned Chromium engine. All **96 named tests/scenarios** passed with zero skips, plus types, Biome and import boundaries.
- Evidence is retained locally in `.local/p3-verified-S37/`, with `.local/p3-fresh-check.log` and `.local/p3-verification.json`. The temporary checkout and owned test databases/processes were removed after evidence capture.
- Reconfirmed rubric v1 scores: complexity **9→9**, architecture **10→10**, software standards **9→9**, agentic AI readiness **3→3**. Runtime max is 15 with zero functions above 15; no new tooling hotspot was introduced.
- This follow-up records verification only. P4 clerk/evaluation work, Cloud, remote CI and publication remain deferred. No remote exists and nothing was pushed or published.

## 2026-12-01 — P4 local clerk and evaluation implementation

- Continued from P3 `S11`, with no remote, pushing, publication or Cloud/model calls.
- Added a completion-sidecar workflow, narrow text-only clerk port, two fixture prompt versions and additive migration 0004. Persisted facts, assignment and original experiment/run attribution survive retries without granting authority over the application.
- Added shared call reservations, bounded retries/timeouts, uncertain-call handling, duplicate-safe clarity feedback and atomic score-outbox intent. Same-command receipt replay and equivalent-rating deduplication retain the existing session/application authority.
- Added native experiment and follow-up score consumers plus a minimal plain-text clerk panel. Fixture, missing-feedback, provider-failure and unconfirmed-delivery states remain explicit.
- Independent review prompted visible attribution failures, separate feedback replay audit entries and closure of interrupted reserved attempts. Real local tests exposed a pinned Dev Server run-list/trace discrepancy; the harness preserves both and verifies native terminal traces.
- Focused contracts, PostgreSQL and Dev Server/browser checks passed during implementation. The aggregate committed-source result and fixed-rubric scores will be recorded after the fresh-archive gate below.

## 2026-12-01 — P4 committed-source verification and scorecard

- Core implementation `S36` passed a fresh-archive frozen install and the entire local gate in 502.2 seconds: **119 named tests/scenarios**, zero skips, plus types, Biome and import boundaries.
- Visual review found a saved-rating dropdown reset after reload. Follow-up `S12` fixes it and adds an assertion; a separate fresh archive passed frozen install, static checks and the clerk browser scenario in 33.7 seconds. That follow-up also allows 15 minutes for the prepared CI job. The remote CI workflow remains unexecuted.
- Independent review found no remaining substantive issue. Evidence and screenshots are retained under ignored `.local/p4-verified-S36/` and `.local/p4-ui-verified-S12/`; verification manifests/logs sit alongside them. Both temporary checkouts and all their owned services/databases were cleaned up.
- Kept rubric v1: complexity **9→9**, architecture **10→10**, software standards **9→9**, agentic AI readiness **3→8**. AI authority, output validation and context/recovery integration now have executable evidence; Cloud quality/attribution and live provider pricing/billing remain partial or deferred. Runtime max remains 15 with zero hotspots above 15.
- Replaced the previous owned preview with the P4 local desk. Health and readiness passed. No remote, push, publication, Cloud or live provider call was made; P5/P6 remain outside this phase.

## 2026-12-01 — P5 playable desk and coherent dossier

- Continued locally from `S31`, retaining the course pin, toolchain, business authority and native v1/v2 histories.
- Added a guided responsive desk, department stamps, bounded timeline, receipt-derived printable certificate and honest twelve-primitive evidence panel. No UI framework or provider dependency was added.
- Added one owner-scoped repeatable-read dossier projection and additive migration 0005 polling indexes. Recorded the intentional pre-publication `/evidence` DTO change in decision 0007.
- Browser commands retain validated retry identity; reads are serialized and fenced. Review prompted initial restoration gating, definite admission-rejection recovery, indexed counts and same-version late-error coverage.
- Focused PostgreSQL/browser and unit/static checks passed during development. Desktop/mobile screenshots were inspected; five concurrent fixture visitors met the proposed target. The aggregate committed-source result and final timings will be recorded after the fresh-archive gate.
- No remote, push, publication, deployment, Cloud or live-model call. Rubric v1 remains the score baseline; test volume alone earns no points.

## 2026-12-01 — P5 committed-source verification and scores

- Implementation `S24` passed a fresh-archive frozen install and complete local gate in **547.9 seconds**: **132 named tests/scenarios**, zero skips, plus types, Biome and import boundaries.
- Five concurrently started fixture visitors completed with certificate and ready attributed clerk in **11.861–11.870 seconds**, including **50–51 ms** automated approval reaction. Each had exactly one completion receipt and rejected cross-session dossier/certificate reads.
- The guided browser regression also confirms that an old 401 cannot clear the file after successful same-version feedback. Keyboard navigation, mobile layout, reduced motion, reload, cancellation and print output passed. Parent inspected desktop/mobile screenshots and a rendered one-page A4 certificate; independent final review found no remaining material findings.
- Retained rubric v1: complexity **9→9**, architecture **10→10**, software standards **9→9**, agentic AI readiness **8→8**. Runtime max remains 15 with no functions above 15; existing probe/tooling hotspots remain. Scores do not increase solely for additional UI or tests.
- Evidence/logs/manifests remain ignored under `.local/p5-verified-S24/` and adjacent P5 files. Removed the fresh checkout and its owned services/databases; stopped the task-owned preview. No remote, push, publication, Cloud or live provider call. P6 remains unstarted.

## 2026-12-01 — P6a local release preparation

- Continued from verified P5 `S53`. Split local preparation from the original public P6 exit condition under decision 0008; publishing remains unauthorized.
- Extracted shared runtime composition and added an explicit Cloud Connect entrypoint, verified-TLS configuration, migration verification/operator commands, closed-by-default intake, worker/job readiness and coordinated drain. Domain authority and existing function/step histories remain intact.
- Added standalone packaging, a pinned non-root container recipe, operations/recovery guide and submission draft. No host or Cloud environment was created; Docker daemon availability prevents an actual image build here.
- Focused validation found and fixed container config omission, an external pnpm workspace link, wire-level Host test handling and package-test failure cleanup. New checks cover configuration, real roles and dump/restore, paused receipt replay, native local Connect recovery and isolated browser assets.
- The complete committed-source gate and score comparison will be recorded after execution. No push, publication, deployment, Cloud or model-provider call was made.


## 2026-12-01 — P6a committed-source verification and scores

- Implementation `S27` passed a fresh archive/frozen install and complete local gate in **597.6 seconds**: **146 named tests/scenarios**, zero skips, plus Biome, types and inward boundaries. All P0–P5 regression tiers and 14 new P6 contracts/scenarios passed.
- Native local Connect resumes a signature wait and preserves completion/certificate identity after graceful restarts, with observed code-0 exits and no Serve route. Real PostgreSQL proves paused receipt replay, restricted runtime writes without DDL/migration-receipt mutation, checksum/missing-migration failures and dump/restore preservation. The copied standalone package passes outside the checkout and handles closed intake without an uncertain retry.
- Exact Docker COPY inputs also pass host-side frozen install and release packaging in a separate clean directory. No daemon is available, so no Docker image was built or executed. Independent runtime/package/docs reviews were assessed, their findings fixed, and the final desk screenshot visually inspected.
- Rubric v1 remains **9→9 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime max remains 15/no hotspots; the local service startup helper now measures 17, an explicit additional tooling hotspot. Public/Cloud/image/provider gaps remain open, so test volume does not increase scores.
- Five concurrent fixture visitors complete in **11.818–11.827 seconds**, including **49–65 ms** automated approval reaction. Local performance is not a public capacity claim.
- Evidence and the SHA-stamped release artifact remain ignored under `.local/`. Temporary verification directories and owned services were removed. No remote, push, publication, deployment, Cloud/model call or submission occurred. P6a local preparation is complete; P6b public acceptance is deferred.

## 2026-12-01 — Closing P6 local tooling and container gaps

- Extracted owned database startup and local workflow startup from `LocalServices.start`; the public startup coordinator retains signal, failure and cleanup ownership. Existing startup-failure/cleanup contracts and the native Connect restart scenario pass.
- Added `pnpm check:container`: require a clean checkout and local Unix Docker context, build a Git archive at the exact SHA, inspect the image configuration, then check its package and default failure behavior with networking disabled, non-root execution and a read-only filesystem. The check removes only its own containers and temporary archive and retains the local image/evidence.
- Actual container-build and final aggregate results will be recorded after execution. No push, publication or Cloud call is authorized by this follow-up.


## 2026-12-01 — P6 local gap closure verified

- Local implementation commits `S42` and `S29` separate database/workflow startup and add an explicit clean-archive Docker gate. `LocalServices.start` measures **17→3**; its helpers measure 4 and 12. TypeScript tooling hotspots fall **2→1**; the old AST visitor and P0 probe remain documented.
- At **`S29`**, actual Docker build and three offline image checks pass on Linux ARM64 / Moby 29.5.2. The image runs Node 22.23.5 as UID 1000 and verifies 144 packaged hashes/internal dependency links under read-only/no-network restrictions. Default unconfigured startup fails closed as expected.
- The same commit passed a fresh frozen install and complete aggregate in **602.0 seconds**: **146 tests/scenarios**, zero skips, plus types, Biome and import boundaries. Independent diff review found no substantive issues; context/endpoint evidence was added following its suggestion before final validation.
- Rancher Desktop was started temporarily with Kubernetes disabled. After validation, task-owned containers/build archives were removed and the prior settings, default Docker context and stopped VM state restored. Local images remain available; no pre-existing containers/images were deleted.
- Scores remain **9→9 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**, with explicit criterion-level gaps in the scorecard. Docker/build readiness improved; remote CI, Cloud/public release and live AI quality remain unverified.
- Logs, verified artifacts, metrics and image metadata are retained under ignored `.local/`; the temporary verification checkout/services were removed and the working package updated to the verified SHA. No push, publication, deployment, Cloud/model call or submission occurred.

## 2026-12-01 — Refactoring the retained AST and P0 hotspots

- Continued locally from `S07`. Separated AST traversal, module-reference recognition and boundary policy; extracted P0 signature reconciliation using the existing native step tools and a narrow store interface. No dependency, durable step ID, retry setting or business behavior changed.
- Five boundary characterization tests pass against the original and refactored checker. The original P0 runtime traces establish exact native step names, operations and ordering for early signals, listener-gap recovery and timeout; shared scenario assertions now enforce those sequences and retain traces as local evidence. All 29 unit contracts and 11 native P0 scenarios pass after extraction, along with types.
- The unchanged complexity proxy measures the old AST visitor at 23, replaced by traversal 7, module recognition 9 and policy callback 11. The P0 handler falls 17→12; signature reconciliation measures 7. Runtime source remains max 15; all measured TypeScript source/tooling now has zero functions above 15.
- Characterization exposed a pre-existing boundary-checker blind spot: Babel 8 represents `TSImportType` with `source`, while the legacy lookup uses `argument`. Preserved it to honor the behavior-only scope; correcting it needs a separate behavior change. The architecture baseline will be corrected from 10 to 9 under the existing rubric, for both before and after this refactor.
- Independent review and the final fresh-archive aggregate result will be recorded after execution. Local commits remain authorized; no push, publication, Cloud or model call.

## 2026-12-01 — Repairing readiness publication exposed by the aggregate gate

- The first committed-source aggregate at `S05` stopped after 407.8 seconds: P3 `signature-before-listener` read an empty readiness file while its JSON was still being written. The unchanged `DeskHooks.pause` writer and `P3Harness.ready` reader establish this pre-existing test-fixture publication race; all new boundary/P0 checks passed.
- Changed only the local test hooks to write a sibling pending file and rename it onto the ready path after the write completes. Applied the same publication contract to the acknowledgement-loss hook. Final paths/payloads, arming, timeouts, simulated failures, durable histories and production behavior remain unchanged; malformed JSON is not suppressed by the reader.
- Retained the failed log, verification manifest and scenario evidence under `.local/`. Focused native validation and a new committed-source aggregate follow; the failed run is not reported as passing.


## 2026-12-01 — Retained-hotspot refactor verified

- Local refactor `S05` separates AST traversal/recognition/policy and P0 signature reconciliation. Follow-up `S15` atomically publishes local fixture readiness after the first aggregate exposed an existing partial-file read race. Independent reviews found no substantive issue; the previously failing native scenario passed in focused and aggregate runs.
- Final implementation `S15` passed frozen installation, pinned Chromium installation and the full fresh-archive gate in **625.1 seconds**: **151 named tests/scenarios, zero skips**, plus Biome, strict types and import boundaries. The earlier failed run (407.8 seconds at `S05`) is retained and documented separately, not counted as a pass.
- AST visitor **23→7/9/11** across traversal/recognition/policy; P0 handler **17→12**, with signature reconciliation **7**. The unchanged metric has **zero functions above 15** in all measured TypeScript scopes. Runtime remains 59 files / 427 functions / max 15; all source is 67 / 478 / max 15, and scripts are 26 / 307 / max 13.
- Fixed rubric v1: complexity **9→10**, corrected architecture **9→9**, software standards **9→9**, agentic readiness **8→8**. Architecture was previously reported as 10; characterization demonstrated a pre-existing type-import checker gap, deliberately preserved under the behavior-only scope. No current domain/application type-import expression was found.
- Final evidence is retained under `.local/complexity-verified-S15/` and adjacent logs/metrics/manifests; failed evidence remains under `.local/complexity-failed-S05/`. Removed the temporary checkout and owned services; updated the working standalone package to the verified SHA and rechecked all 144 manifest hashes. The previous package is retained locally.
- No push, publication, deployment, Cloud/model call or submission. Docker was not started or rebuilt; its prior Linux ARM64 result remains scoped to `S29`. Cloud attribution, live model quality, remote CI and public acceptance remain unverified.


## 2026-12-01 — Capability-preserving engineering simplification review

- Reviewed clean `S50` with the engineering-review skill and three independent read-only traces. Recorded [the review](docs/reviews/2026-12-01-simplification-review.md), measured LOC/complexity and a staged recommendation; no implementation was changed.
- Measured 5,585 runtime lines, 7,389 lines of tooling/tests/probes and 325 SQL lines. The unchanged TypeScript proxy still reports zero functions above 15. Defensible small cleanup is estimated at 15–30 net LOC before new tests; no large reduction is claimed.
- Identified redundant replay/score/certificate reads, inconsistent legacy clerk clock sourcing, and incomplete scenario deadline/evidence boundaries. Stubbed-I/O probes reproduced a P4 passing report at 90,005 ms against 90,000 ms, missing P3 setup-failure evidence, clock-skew-dependent clerk output and the known AST type-import gap.
- Reran 29 unit contracts successfully. The prior 151-case fresh-archive gate at `S15` remains the executable baseline; the full gate was not rerun for this read-only assessment. Preserved explicit transactions, outbox/receipt authority, workflow histories, DTO/privacy boundaries and scenario-specific verification. No push, publication, Cloud or model call.


## 2026-12-01 — Review recommendations implemented locally

- Implemented C1–C3 and I1–I3 from the simplification review, retaining conditional deferral of the optional integration-wrapper extraction. Deadline/report ownership, database clock/read consolidation, boundary syntax enforcement and narrow fixture/client seams preserve existing public/native contracts.
- Added failure/report/drain regressions and real Postgres query-count, clock-skew and HTTP certificate checks. Original lifecycle/authority/compatibility assertions remain. Typecheck/Biome, 37 unit cases and 21 command database cases pass. A fresh archive of `S21` passed frozen installation (6.6 s), pinned Chromium (2.4 s) and the complete 162-test/scenario gate (621.4 s), zero failures/skips. Final amendments contain Markdown evidence only.
- Fixed rubric v1: complexity 10→10, architecture 9→10, standards 9→9, agentic readiness 8→8. LOC 13,299→13,881; runtime +31, tooling +162, tests +389. No measured function exceeds 15. [Implementation evidence](docs/reviews/2026-12-01-simplification-implementation.md) explains the net growth and measured read reductions.
- Retained the exact tested archive, verification logs/manifest and artifact evidence under ignored `.local/`; refreshed the working standalone package from the verified artifact and checked all manifest hashes, preserving the previous package. Removed the temporary checkout and owned services.
- Single local commit; no push, publication, remote, Cloud or model call. Docker's prior result is not relabeled as validation of this code.

## 2026-12-01 — Illustrated Ministry and twelve-primitive board

- Audited all twelve native mechanisms against the challenge and shared scenario definitions. All already existed; added an executable-AST/scenario mapping contract and corrected stale documentation scenario names.
- Added an original SVG pixel office, six explorable rooms, a visible twelve-primitive board, room inspector, saved-state file marker and truthful approval/receipt/outcome counters. Preserved the native workflows, command authority, session/reload fences, certificate and fixture-clerk controls.
- The focused real-browser guided flow and 40 unit cases pass. Desktop/mobile screenshots inspected; independent review prompted horizontal room-navigation edge coverage and found no remaining actionable issues. A fresh archive of `S41` passed frozen install (6.7 s), pinned Chromium (3.3 s) and the aggregate gate (612.0 s): **165 tests/scenarios, zero failures/skips**. Final amendments change Markdown only; [game evidence](docs/illustrated-ministry-evidence.md) records scope and measurements.
- No new runtime dependency. Complexity remains max 15 in source / 13 in scripts, zero hotspots. Rubric scores unchanged: 10 complexity, 10 architecture, 9 standards, 8 agentic readiness. This is local implementation, not Cloud or live-model validation; no push, publication or deployment.
- Retained local verification evidence/screenshots and relocated the verified standalone package to `.local/release-app`, checking all 155 manifest hashes and preserving the previous package. Removed the temporary checkout; all 97 recorded service ports are closed and no owned verification process remains. Single local commit; no remote configured.


## 2026-12-01 — Simplified three-screen desk

- Implemented the approved arrival, signature and completion papers over the existing subdued office. The menu holds Case file, Other cases and How it works; all twelve native primitives, six rooms, five profiles, inquiry, timeline, printable certificate, feedback and recovery remain accessible.
- Added pure presentation mapping and native dialog navigation; preserved canonical state, commands, stable retry identities, session ownership and response fences. File/session changes close dialogs and clear private certificate/evidence content. No dependency, workflow, database or API-contract change.
- Focused guided/rejection/inquiry/feedback-loss browser flows and 42 unit cases pass. Actual desktop/mobile screenshots inspected; strict types and Biome pass. Independent read-only review found no substantive issues. A fresh archive of `S03` passed frozen install (7.4 s), pinned Chromium (3.3 s), and the complete 167-test/scenario gate (654.4 s), zero failures/skips, finishing 2026-12-02. A previous candidate was deliberately interrupted for a print-only focus-outline fix; its evidence is retained separately. The final amendment changes Markdown only.
- Fixed rubric v1 scores remain 10/10 complexity, 10/10 architecture, 9/10 standards and 8/10 agentic readiness. Runtime LOC −28; total +138; complexity maxima remain 15/13 with zero hotspots. See [desk evidence](docs/simplified-desk-evidence.md). All work remains local.
- Retained exact-source verification evidence and desktop/mobile/print previews under ignored `.local/paper-*`; refreshed the standalone package and rechecked all 159 hashes/internal links, preserving the previous package. Removed the temporary checkout; 101 recorded service ports are closed and no owned verification process remains. Single local commit; no push, publication or remote.

## 2026-12-07 — Session recovery and adaptive dossier polling

- Fixed authentication loss from both reads and commands: clear private views and retries, confirm a replacement session, then unlock intake. Failed confirmation/admission keeps intake locked; startup cannot override failed restoration. Stable-ID retries remain available within the same identity.
- Added one serialized visibility-aware scheduler, active/settled polling intervals, command/visibility wake-ups, bounded failure backoff and explicit pending clerk/score/certificate/delivery policy. Domain and native workflow capabilities are unchanged.
- Added five policy contracts and two shared real-browser scenarios. Focused recovery and traffic checks pass; the 2.2-second settled-file observation falls from four full dossier reads to zero. A test-helper serialization failure was corrected and its failed evidence retained. Final committed-source aggregate validation follows.
- Fixed rubric v1 remains complexity 10→10, architecture 10→10, standards 9→9 and agentic readiness 8→8. See [the evidence report](docs/session-polling-evidence.md). No push, publication or Cloud/model call; the pre-existing AGENTS.md edit is preserved outside this change.
- The first fresh aggregate at `S28` failed after 630.4 seconds: both new scenarios passed, but immediate startup reconciliation exposed an existing guided-browser route-removal race. Its helper now drains intercepted requests before unregistering; no assertion or runtime behavior is weakened. The failed source archive, logs and manifest are retained under `.local/recovery-first-*` and scenario evidence under `.local/recovery-failed-S28/`. Independent read-only review found no supported runtime regression. Focused guided validation and a complete rerun follow.
- Corrected guided scenario passed in focused execution. Final fresh archive `S26` passed frozen install (7.3 s), pinned Chromium (4.5 s) and the full aggregate (725.4 s): **174 tests/scenarios, zero failures/skips**. All five desk scenarios, native workflows, database/ownership checks, local Connect recovery and standalone package execution pass. Final amendments change Markdown evidence only.
- Runtime/source/script maxima remain 15/15/13, with zero functions above 15. Runtime LOC increases by 95 and the full established inventory by 558, primarily new regression scenarios/tests. No score increase is claimed under unchanged rubric v1.
- Retained final evidence under `.local/recovery-verified-S26/` and its verification manifest. Five fixture visitors completed in 11.357–11.407 seconds. Refreshed the local standalone package, preserving the previous package, and checked all 161 file hashes and 942 internal dependency links. Removed the temporary checkout; all 211 recorded service ports from final/failed/focused runs are closed. No process references the final checkout. Single local commit; no push, publication, remote or Cloud/model call. The user's AGENTS.md edit remains uncommitted.

## 2026-12-07 — Admission-query scalability

- Replaced history-wide admission aggregation with indexed reads capped at the existing thresholds, retaining shared locking, receipt replay and atomic budgets. Count statements sample database time after acquiring the guard. Readiness keeps exact counts while restricting reads to relevant outstanding work.
- Added index-only migration 0006, registered it in the runtime/package and updated both package probes to expect six migrations. Historical migration fixtures now exclude all later versions from their declared baseline. Documented transactional index-build impact, statistics/vacuum assumptions and retained backlog costs.
- The new retained-history regression fails the original queries and passes the change. Seven focused database cases and the existing delivery/dossier tiers pass, along with strict types/Biome. Independent read-only review found no remaining correctness/concurrency/migration finding. Full committed-source validation follows.
- At 100,000 retained records, focused buffer accesses fall 4,001→7 for application admission, 2,176→9 for session admission and 6,045→9 for readiness. Fixed scores remain 10/10 complexity, 10/10 architecture, 9/10 standards and 8/10 agentic readiness; runtime LOC +12, total inventory +420, no measured function above 15. [Evidence](docs/admission-scalability-evidence.md) distinguishes local query-plan proof from production capacity claims.
- Baseline plans/source and focused results are retained under ignored `.local/admission-*`. No push, publication, managed migration or Cloud/model call. Preserve the user's existing AGENTS.md edit outside the commit.
- Final fresh archive `S49` passed frozen install (4.9 s), pinned Chromium (2.4 s) and the complete gate (681.9 s): **181 tests/scenarios, zero failures/skips**. This includes all seven new admission cases, the existing browser/workflow/database suites, local Connect recovery, backup/restore and the standalone package with six migrations. Final amendments change Markdown evidence only.
- Committed-source plans reproduce the focused buffer-access results. Final evidence is retained under `.local/admission-verified-S49/` and adjacent manifests/plans/logs. Five fixture visitors completed in 11.786–12.024 seconds. Refreshed the local standalone package, preserving the previous package, and checked all 162 file hashes and 942 internal dependency links. Removed the temporary checkout; all 100 recorded service ports from final and retained-history focused runs are closed, with no process referencing the final checkout. Single local commit; no push, publication, remote or Cloud/model call. The user's AGENTS.md edit remains uncommitted.

## 2026-12-07 — Default twelve-primitive journey

- Implemented the approved arrival/signature/completion sequence with two required actions, paper vignettes and clerk dialogue. Native runtime receipts drive the How it works proof panel; certificates remain independent of diagnostics and explanations.
- Added the versioned default scenario and migration 0007. Preserved legacy functions/step IDs, five legacy profiles, office exploration, withdrawal, inquiries, feedback, operator/recovery paths and release packaging.
- Real native probes identified SDK scheduling hazards: request-scoped observation flushing, timestamp-ordered debounce and a scoped coordinator parallelism setting are documented. Review fixes cover fresh recovery after stamping, bounded early-completion retries, scenario-owned failure handlers and settled incomplete-evidence presentation.
- Main browser/native all 12 path passed with worker/browser restart; fresh resumed-review scenario passed. Missing-signal recovery reached saved completion; its final terminal-conflict assertion was corrected to expect the existing 409 contract. Pure/static gates pass; committed-source aggregate validation follows.
- Fixed scores remain 10/10 complexity, 10/10 architecture, 9/10 standards and 8/10 agentic readiness. See [evidence](docs/default-journey-evidence.md). No push, publication, Cloud or model-provider call. Preserve the user's AGENTS.md edit outside this commit.

- Final fresh archive `S48` passed frozen install and the full aggregate in **896.5 seconds: 190 tests/scenarios, zero failures/skips**. All twelve default-case proofs pass after worker/browser restart (68.8 s); lost-signature recovery (61.1 s) and fresh resume after four saved stamps (62.3 s) pass. Legacy browser, native workflow, database, local Connect, restore and standalone-package checks pass. Earlier candidates prompted explicit legacy-profile selection and a dialog-close focus wait in test helpers, retaining all original assertions.
- Inspected final desktop/mobile renders and retained exact tested source, native traces, score wire receipts and logs under `.local/journey-verified-S48/`. Refreshed the local standalone package, preserving its predecessor, and verified 191 hashes plus 942 internal links after relocation. Removed the final temporary checkout; all 109 recorded ports are closed and no final verification process remains.
- Runtime LOC 6,638→8,239; full established inventory 16,167→18,335 (+2,168). Complexity maxima remain 15/13, zero hotspots. Final amendments change Markdown only. Single local commit; no push, publication, remote or Cloud/model-provider call. The user’s existing AGENTS.md edit remains uncommitted.

## 2026-12-12 — P7 evidence integrity

- Separated the latest scene, signature eligibility and notice cancellation from the 800-row diagnostic limit. Preserved transaction authority, native listener registration, all workflow step IDs and the existing schema.
- Correlated receipts by run, step and attempt. Distinguished pending and unavailable evidence, automatic and visitor replies, report times and queue stamps. The catalog describes twelve primitives before filing. Only a file with the corresponding receipts earns badges.
- Six new regressions failed on the baseline. The expanded focused suite passed 30/30. [P7 evidence](docs/p7-evidence.md) records the cases, measurements and fixed engineering scores. No Docker, Cloud, deployment, live model or publication action.
- Fresh archive `S46` passed frozen offline installation and `pnpm check` in 912.4 seconds, with 189 Node tests and 11 compatibility scenarios passing and no failures or skips. The default case earned 12/12 after restart. Missing-signal recovery completed without a wait badge. Standalone package checks passed despite the development binary warning documented in the report. Final amendment changes Markdown only.

## 2026-12-12 — P8 visual queue experience

- Reused the stamp query in the authorized dossier. The paper now shows two clerks and four tickets, with visible order derived from contention and actual starts. Checkmarks require saved job effects. The lit office, dialogue, live region and reduced-motion poses follow the same snapshot.
- Preserved the workflow, stable step IDs, three screens, two required actions and legacy profiles. Added projection, database and controlled browser coverage and strengthened the native default journey. No new dependencies, queries, migrations or delays.
- The first archive caught missing decorative SVG annotations. Corrected both instances. A later guided browser failure exposed a shared attribute between the backdrop and interactive rooms. Separated their attributes without weakening the six-room check. See [P8 evidence](docs/p8-evidence.md) for measurements and verification limits.
- Fresh archive `S38` passed the frozen offline install and all 204 local tests and scenarios in 867.9 seconds. The native browser earned 12/12 after restart and the controlled browser showed both ticket orders. The standalone runtime passed despite the development binary warning. Post-relocation verification covered 191 hashes and 942 internal links. Final amendment changes Markdown only.

## 2026-12-12 — P9 paperwork and receipts

- Kept the two actions and three screens. Pending and saved poses now follow departmental registration, the consultant, permits, inquiries, filing, the matched notice, duplicate denial and accepted fixture scores. The proof drawer includes the outcome, count, receipt, run and source.
- Focused tests passed 23/23, including a zero score and unrelated cancellation. All six prompt sessions saw 12/12. The restart rehearsal completed once but stopped at 11/12 when Compliance finished too late for the independent interval. Kept the assertion and carried the race into P10. See [final review](docs/final-review.md).

## 2026-12-12 — P10 timing, bounded contention and request writes

- Added one- and five-visitor prompt regressions and retained independent restart and fault scenarios. Preserved all workflow IDs, the signature listener and native controls. Batched only buffered returns, shortened reading pauses, and waited for the matching Compliance work inside the active Records step.
- The [paired measurements](docs/final-review.md) show 51.6–52.7 seconds to a visible tick and 57.8–59.5 to settlement after tuning. Six of six completed once with 12/12. The restart and all twelve card inspections passed. Database tests passed 14/14 and contracts 8/8. Controlled startup failure exposed a second cleanup hiding the original error. Fixed and reproduced the original registration timeout cleanly. The historical cause remains unknown.

## 2026-12-12 — P11 first-visit rehearsal

- Recorded fresh muted Chromium journeys at 1360 × 940 and 390 × 844. Both earned 12/12. The rehearsal exposed narrow API labels and an unchanged reflection screen. Gave the phone cards more room, connected cancellation to the signature in the dialogue and showed time remaining from each new server snapshot. No client timer or new action.
- The controlled browser test passed for the mobile cards and a skipped reflection deadline without an invented tick. Full archive, image and final rehearsal evidence are tracked in the [final review](docs/final-review.md). Recordings remain in ignored local storage.
- A second recording caught a one-poll flash of evaluation when completion preceded the next workflow scene. Kept the saved tick visible and deferred that dialogue. Extended the polling regression and restarted candidate validation from a fresh archive.
- Candidate `S43` passed the desktop and phone rehearsals with 12/12. Both 65.6-second local videos play in the offline review page. All three image checks passed on Linux ARM64. Standalone package checks passed 3/3 on an unchanged retry after the first copy timed out. Post-relocation verification covered 191 hashes and 942 internal links with the previous package preserved. No public or live evaluation action.

## 2026-12-13 — Final local verification

- The frozen offline archive of `S43` passed `pnpm check` with 199 Node tests and 11 compatibility scenarios, no failures, cancellations or skips. A previous attempt hit timeouts during host sleep and a subsequent run was interrupted. The successful run used unchanged deadlines and assertions. The [final review](docs/final-review.md) records the package result, image, comparison and remaining limits.
- Six prompt visitors completed once each with 12/12, 49.66–53.09 seconds to tick and 55.91–59.35 seconds to settlement. Restart earned 12/12 independently. The test services and temporary Docker engine are stopped. Follow-up commits after the tested candidate are Markdown only.

## 2026-12-13 — Office map marker

- Doubled the desktop FILE HERE text from 11.2 to 22.4 px and gave it a bright green background with a dark outline. The badge scales with the map on smaller screens. Biome and the guided desk regression passed. Checked badge fit and clearance against all six room labels at eight widths from 320 to 1360 px.

## 2026-12-13 — Main-screen office map

- Moved the six departments beside the paper on desktop and above it at 880 px and below. The moving green badge, highlighted room and accessible text use one saved location, independent of the selected inspector. Intake handles the copies before the consultant enters Review. The main map adds no actions, timers or data requests.
- Biome, typechecking, 11 unit tests and three focused browser regressions passed. The native restart run completed once with 12/12. Controlled checks covered inspector independence, skipped reads, mobile placement and reduced motion. A separate local layout check verified marker travel and clearance at 14 widths from 320 to 1600 px. No function exceeded complexity 15.
- The full gate, package, image and recordings from the earlier final review describe that earlier revision. They were not rebuilt for this layout change. The local development desk serves the new layout.

## 2026-12-13 — Clerk handoffs

- Added six pixel-art delivery clerks to the main map. Each walks a short route while idle. Two clerks carry one folder through the doors for adjacent department changes in the same file. The paper, room highlight and accessible location follow saved state immediately. No workflow, API or polling changes.
- Typecheck, Biome, 12 game and polling tests, and three focused browser regressions passed, including the native 12/12 restart journey, visual queue and guided desk. Maximum runtime complexity stayed at 15. The queue regression checks reload, a repeated read during delivery and cancelling motion mid-walk.
- A separate local browser preview with controlled reads exercised all five transfers. Checked interruption by a skipped room on mobile and reduced-motion badge fit at 14 widths from 320 to 1600 px. The full aggregate gate and release artifacts were not rerun for this UI change.

## 2026-12-13 — Corridor dialogue

- Added two short speech bubbles to each handoff. The clerks pause while speaking, with a 4.4-second total exchange. The recorded consultant recovery, ticket order and automatic reply determine the punchlines. A generic exchange covers missing evidence. The UI adds no commands, workflow delays or model calls.
- Biome, typecheck, 13 game and polling tests and three focused browser regressions passed. The native restart journey completed with 12/12. The queue fixture checked the observed joke and clearing both bubbles when reduced motion interrupts the exchange. Maximum runtime complexity remained 15.
- A local preview with controlled reads exercised all five transfers at six viewport widths from 320 to 1680 px. Both lines fit the stage and cleared each other and the folder. The full aggregate gate and release builds were not rerun for this presentation change.

## 2026-12-22 — P12 local release preparation

- Added an MIT license for the original work. Kept Inngest’s notice and included both documents in the release manifest, standalone package and image checks.
- Updated the first-run instructions, fixture disclosure, public handoff checklist and [submission draft](docs/submission.md). The release remains local. See [release evidence](docs/p12-evidence.md) for scope and verification limits.
- Changed the production entrypoint to validate configuration before loading the worker. The missing-configuration test now requires exit code 1 and a redacted error within the existing five-second limit.
- Tested `S19` locally. All three package tests, four release database and HTTP tests, and three image probes passed. Verified 192 manifest hashes. The aggregate gate timed out in the department suite. Focused retries left startup, upgrade, restart and local Connect checks open. The 12/12 restart pass belongs to `S34`.

## 2026-12-22 — P12 startup and local acceptance

- Measured a cold app load spending 13.03 seconds on imports. [Updated the local runner](docs/decisions/0001-p0-local-runtime.md#local-worker-startup) to prepare workers once and share a disposable PostgreSQL cluster across isolated schemas. Added sibling cleanup and workbench checks. Preserved all previous tests, assertions and deadlines.
- Verified `S22` in one uninterrupted run. All 202 tests and 11 compatibility scenarios passed. The two-action restart journey completed with 12/12 observations in both the aggregate run and a separate unbundled run. A second pack reproduced the manifest. All three container checks passed on the same source revision.
- [P12 evidence](docs/p12-evidence.md) records the timings and earlier failures. Local verification took 15 minutes 11 seconds. The CI job has a 15-minute budget and was not run. Cloud and public acceptance remain open.

## 2026-12-22 — P13 local preparation

- Bound the packaged server and closed-intake preflight to the manifest revision. Rejected migration credentials in the worker. Added a revision-aware deployment probe and an offline comparison for the original clerk run, variant and three scores. See [decision 0010](docs/decisions/0010-cloud-verification.md).
- On `S39`, 72 unit tests, nine release tests and a local fixture rehearsal passed. All seven migrations ran over disposable PostgreSQL TLS under a separate migration role. The default journey recorded 12/12 and a 4/5 rating produced a 0.75 deferred clarity score on the original explanation run. A different run ID failed comparison.
- [P13 evidence](docs/p13-evidence.md) records the scope. Hosted verification, Cloud analytics and deployment remain open. No live credentials, model calls or publishing were involved.

## 2026-12-22 — P13 full local verification

- On clean `S44`, the full gate passed 208 tests and 11 compatibility scenarios in 15 minutes 18 seconds. The restart journey recorded 12/12. Separate local attribution and TLS rehearsals passed.
- The Linux ARM64 build passed all three container checks. All 196 file hashes matched the standalone package. Offline preflight accepted the image revision and rejected drift with a redacted error.
- No implementation, assertion or timeout changes were needed. [P13 evidence](docs/p13-evidence.md) records the packaging warnings and CI timing risk. Hosted CI and Inngest Cloud remain unverified.

## 2026-12-22 — CI timing and frozen packaging

- On `S45`, two local runs took 11m 08s and 11m 02s against the prior 15m 18s. Both retained all 208 tests, 11 scenarios and 12/12 restart evidence. The 15-minute job budget and individual deadlines are unchanged.
- Shared the workflow test lifecycle, overlapped two independent groups and kept database measurements isolated. CI installs only the headless browser it uses.
- The frozen production install removed the compiler-link warning. The refreshed instrumentation graph removed glob. Two upstream deprecations remain. The local package, Docker image, TLS role checks and attribution rehearsal passed. See [measurements and limitations](docs/p13-evidence.md#ci-and-packaging-follow-up-on-22-december-2026).

## 2026-12-22 — Render release preparation

- Required the external PostgreSQL host for both Render roles. Verified the deployment identity before allowing the SDK to load. Added a local Linux AMD64 build and offline routing check under [decision 0013](docs/decisions/0013-render-release.md).
- Fixed a package copy timeout on macOS and a keyboard focus race in the browser tests. Kept all deadlines and assertions.
- On `S40`, all 209 tests and 11 scenarios passed in 11m 01s. The restart journey recorded 12/12. The AMD64 image matched 196 standalone hashes. Separate TLS and attribution rehearsals passed locally. [P13 evidence](docs/p13-evidence.md#render-preparation-on-22-december-2026) distinguishes these results from pending hosted checks.

## 2026-12-22 — First Cloud fixture and recovery fix

- A local worker connected to Inngest Production on `S40`. Legal timed out and the original workflow failed a recovered, signed case. The journey stopped at 6/12 before feedback. SIGTERM drained the worker after the failure.
- On `S06`, the scripted consultant errors request short retries. A superseded failure handler cannot fail the recovered case. Both regression tests passed after reproducing the failures. See [decision 0014](docs/decisions/0014-journey-recovery.md).
- All 211 tests and 11 compatibility scenarios passed in 10m 59s. Both the restart journey and a separate local rehearsal with a 30-second default retry interval recorded 12/12. [Cloud verification](docs/p13-evidence.md#local-worker-with-inngest-cloud-on-22-december-2026) still needs a fresh fixture run and dashboard attribution. Hosting and publication remain deferred.

## 2026-12-22 — Inngest Production verification with a local worker

- One authorized synthetic journey on `S06` completed in 66.411 seconds without recovery. [All 12 proofs](docs/p13-evidence.md#production-rerun-on-22-december-2026) matched 17 distinct Cloud runs, including the deliberate rejection and cancellation.
- The original `plain-v1` explanation showed schema validity 1 and concision 1. One 4/5 rating added clarity 0.75 on that run. The offline comparison matched all three observations.
- All four local workers drained. One delayed failure callback belonged to the prior case whose temporary database had been removed. Hosted recovery remains unverified. No model calls, hosting or publication.

## 2026-12-23 — Hosted journey and replay

- [The hosted run](docs/hosted-journey.md) on c512557 reached 12/12 and matched 17 Production runs. Updated the public demo link and submission draft.
- Added [Play again](docs/decisions/0015-replay.md) to return completed files to arrival. The browser test checks keyboard focus, a blank desk after reload, zero application writes during replay, preservation of the old proofs and a distinct next application.
- Lint, type checking, import boundaries and 73 unit tests passed. The first unbundled local journey timed out after worker restart before replay. With the CI worker bundle and unchanged deadlines, the 12/12 restart journey, session recovery and guided desk passed. This change has no new database or worker requirements.

## 2026-12-23 — Public contributions

- Added repository-wide code ownership, issue forms, a pull request template and guides for [contributors](CONTRIBUTING.md) and [private security reports](SECURITY.md).
- Protected `main` with pull requests, resolved conversations, linear history and a required GitHub Actions `local` check. The single maintainer can merge a passing change without a second reviewer. External fork workflows require maintainer approval.
- Verified the signed commits behind all three v4 Action tags and pinned them. actionlint, lint, import boundaries and issue form checks passed. The parsed workflow matches the previous one apart from the three references. No runtime or deployment changes.

## P18 · Guided application and proof progress

- Scoped alternate policies to explicit submission. Added a visible tracker, evidence count and signature return. See [local evidence](docs/jury-experience.md).
- Type check, polling tests and the local Chromium visual queue scenario passed. Full regression gate pending.

## P19 · Ministry lore

- Introduced recurring clerks and the 1987 incident. A shortcut attempt changes only the dialogue. Truncated evidence cannot trigger the duplicate-denied line.
- Type check, 73 unit tests and the bundled local Chromium guided desk passed.

## P20 · Completion and certificate

- Added a receipt from dossier facts and separated the closing line from fixture diagnostics. Kept the denied duplicate visible after evaluation.
- Type check and 74 unit tests passed, including missing timestamps and stale terminal statuses. Native browser journey under verification.

## P21 · Silent office

- Added visual feedback, an optional cabinet and compact phone layout. No audio or changes to workflow timing.
- The P20 bundled native journey passed 12/12 locally with one completion. P21 type check and Chromium visual queue passed, including reduced-motion reflection.

## P22 · Inline primitive evidence

- Kept one keyboard-accessible inspector for the cards and office. Added direct source links, distinct proof states and expandable run details. Both sets of workflow files are checked against executable TypeScript.
- Type check, boundaries, all 74 unit tests and local responsive inspection passed. Zero complexity hotspots above 15. The first aggregate lint found an extra closing tag, which was corrected before the rerun.

## P18–P22 · Local acceptance

- Aggregate `pnpm check` passed with 212 tests, zero skipped and 11 compatibility scenarios. Reran lint after temporary workers were cleaned up. No lint warnings.
- The restart journey recorded 12/12 across 17 distinct local runs and one tick. Verified all disclosures, session recovery, five visitors, local Connect, restore and release package.
- [Evidence and limits](docs/jury-experience.md#local-acceptance) include the existing SDK deprecation warning. Docker, Cloud and deployment were outside this run.

## Office and dialogue follow-up

- Made the map the main view, moved the conversation below it and added optional clerk asides. Enlarged and repositioned handoff bubbles without delaying commands or changing workflow sleeps.
- Lint, type check, import boundaries, 74 unit tests, guided desk, visual queue and the 12/12 local restart journey passed. No complexity hotspots above 15. [Local observations](docs/jury-experience.md#office-and-dialogue-follow-up).
- Focused validation only. The full aggregate, image and Cloud gates were not rerun for this presentation change.

## Signature reminder

- Made the enabled signature action green with a pixel pencil. Added a silent corridor summons and a brief pulse after 15 seconds of availability. The reminder focuses the existing action without signing.
- Lint, type check, import boundaries, 74 unit tests, the visual queue regression and the local 12/12 restart journey passed. [Browser evidence](docs/jury-experience.md#signature-reminder).
- Focused validation only. The aggregate, Docker and Cloud gates were not rerun.

## Five seconds of joy

- Added a silent office celebration and a lasting award for one completed checkbox. The saved file drives both. See [the decision](docs/decisions/0018-joy-permit.md) and [browser checks](docs/jury-experience.md#completion-celebration).
- Lint, type check, import boundaries, 74 unit tests, the visual queue regression and the local 12/12 restart journey passed. Maximum measured complexity was 15.
- Focused validation only. The aggregate, Docker and Cloud gates were not rerun.

## P23–P26 · How it works and the Operations Room

- P23 and P24 put one keyboard-accessible button below the dialogue. Twelve lights share saved proof state with the cards. The gold treatment requires a completed file and all twelve proofs.
- P25 and P26 connect the five-stage route to the inspector. Current status stays independent of exploration. See [ADR 0019](docs/decisions/0019-operations-room.md) and [browser evidence](docs/jury-experience.md#operations-room).
- Local `pnpm check` passed with 213 tests and zero skips. The restart journey verified 12/12. The one- and five-visitor journeys, local Connect, restore and release package checks passed. Complexity stayed at or below 15 in all measured groups.
- The separate Docker image gate, Cloud and live-model checks were not run for this UI change. No push or deployment.

## Engineering review after the Operations Room

- [Review, measurements and remaining risks](docs/reviews/2026-12-23-engineering-review.md) compare `ef16f8a` with clean local candidate `8c63ed3`. Reduced workflow reads, protected recovered cases from old failure callbacks and drained sibling publications. Simplified browser updates and excluded stale compiler outputs from the package.
- All 217 aggregate tests passed with no skips. The default restart journey and each of five concurrent visitors reached 12/12. The separate local evaluation rehearsal and both local image checks passed. Only documentation changed after verification.
- Fixture mode still has a lifetime limit of 100 calls per database namespace. No hosted database, GitHub, Cloud workflow or model provider was used for this review. No push or deployment.

## P27–P30 · PostgreSQL disconnect recovery

- P27 contains errors on checked-out clients and discards broken connections. P28 adds safe diagnostics for database loss and recovery, runtime startup, terminal worker closure and failed cleanup.
- P29 exercises real loopback socket failures, including loss of a successful completion reply. Replaying the same effect returned one receipt, audit entry, certificate and outbound intent. [ADR 0020](docs/decisions/0020-database-disconnects.md) explains why the adapter never retries transactions.
- P30 verified clean local commit `dd43bd4`. All 221 aggregate tests passed with no skips. The restart journey and five concurrent visitors reached 12/12. The local evaluation rehearsal and both image gates passed. See [measurements and remaining release checks](docs/p30-evidence.md).
- The original cause of the dropped connection is unresolved. No push, hosted test or deployment occurred.
