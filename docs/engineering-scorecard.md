# Engineering progress scorecard

Baseline: `S09` (P0). Comparisons: P1–P6a local implementations and the retained-hotspot refactor. These scores track evidence against a fixed rubric; they are not objective quality grades, percentages of the contest completed, or production-readiness certification. The user's example scores and hotspot counts are not this repository's measurements.

Each dimension has five criteria worth 0–2 points: **0** absent; **1** a partial implementation or explicit contract with a material verification gap; **2** executable/observed evidence for the stated criterion. Keep this rubric for later slices. Changes to criteria require a versioned rubric and a recalculated baseline. More code or more tests do not automatically improve a score; unchanged scores and regressions are valid results.

Historical evidence correction: the [retained-hotspot refactor](#retained-hotspot-refactor) discovered a pre-existing type-import blind spot in the boundary checker. Architecture was assessed at **9/10 both before and after that refactor**, superseding the earlier 10/10 assessment at that revision. The implementation section below records its subsequent correction. Historical phase results below remain a record of what was known at the time.

## Fixed rubric v1 and baseline

| Dimension | Criterion | Before | Evidence at P0 |
|---|---|---:|---|
| Complexity/manageability | Runtime branch complexity: no function above 15 | 2 | Measured maximum 5; no hotspots. |
| Complexity/manageability | Cohesive modules, including maintainable harness/tooling | 1 | Clear probe seams, but a probe handler and AST checker exceed 15. |
| Complexity/manageability | Typed and runtime-validated boundary contracts | 2 | Strict TS, local configuration and bounded scenario schemas. |
| Complexity/manageability | Navigable code, decisions and reproducible setup | 2 | AGENTS, accepted design, ADRs and fresh install evidence. |
| Complexity/manageability | Feature-level regression seams | 1 | Compatibility probes exist; business/domain seams not implemented. |
| Architecture | Pure domain and application modules | 0 | Planned, absent. |
| Architecture | Enforced inward dependency direction | 1 | AST rules tested; domain/application folders absent. |
| Architecture | Transactional business truth and atomic receipts | 0 | Probe ledger only. |
| Architecture | Explicit workflow/application boundary | 1 | Native SDK probes; no product workflow. |
| Architecture | Business recovery and idempotency | 1 | Detailed contracts; no product recovery/relay verification. |
| Software engineering standards | Pinned, reproducible toolchain | 2 | Fresh frozen install verified. |
| Software engineering standards | Aggregate static/build gate | 2 | Types, Biome and boundary checks passed. |
| Software engineering standards | Meaningful contract/regression tests | 2 | Seven P0 contracts passed. |
| Software engineering standards | Real local integration and resource cleanup | 2 | Eleven Dev Server/Postgres scenarios and Ctrl+C evidence. |
| Software engineering standards | Remote CI and release evidence | 1 | CI authored; execution, Cloud and deployment deferred. |
| Agentic AI readiness | Deterministic authority outside model output | 1 | Explicit architecture contract; no business implementation. |
| Agentic AI readiness | Model output validation | 0 | No clerk/model adapter. |
| Agentic AI readiness | Evaluation harness with attributable quality evidence | 1 | Fixture variants and score wiring; no real quality/Cloud evidence. |
| Agentic AI readiness | Agent context/recovery integration | 0 | No agent/model workflow. |
| Agentic AI readiness | Provider and cost controls | 1 | Fixture-only, zero-budget decision; no live provider budget enforcement. |

Baseline totals: **8/10 complexity**, **3/10 architecture**, **9/10 software engineering standards**, **3/10 agentic AI readiness**. The architecture number reflects missing product implementation, not a poor assessment of the already verified P0 workbench. The AI number is readiness only: no live agent/model quality has been measured.

## Reproducible complexity proxy

`pnpm metrics:complexity [optional-source-directory]` uses the pinned Babel parser. A function scores 1 plus each `if`, loop, non-default switch case, `catch`, ternary and logical-expression node. Nested functions count independently. Tests and SQL are excluded; TypeScript runtime, all source including P0 probes, and scripts are reported separately. A value above 15 is a review prompt, not proof of a defect. This is not Biome cognitive complexity.

Baseline measurements: runtime 4 files / 12 functions / max 5 / zero above 15; all source including probes 7 files / 48 functions / max 17 / one above 15; scripts 7 files / 45 functions / max 23 / one above 15. The retained hotspots are `createProbeFunctions`' probe handler and the boundary AST visitor.

## P1 result

Implementation assessed: `S35`, 2026-12-01. A fresh archive passed frozen installation and the complete local gate. The source baseline was remeasured from a Git archive using the same committed metric script; its counts matched the independent baseline assessment.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **8/10** | **9/10** | Feature regression seams improve 1→2: pure policies, an application port and real database tests. Runtime max grows from 5 to 14 as business logic arrives; neither revision has a runtime function above 15. The two existing probe/tooling hotspots remain. |
| Overall architecture | **3/10** | **8/10** | Pure domain/application 0→2, dependency direction 1→2, transactional truth/receipts 0→2. Atomic intent, ownership, terminal monotonicity and lock races are verified. Product orchestration and relay recovery remain partial (1 each) until P2. |
| Software engineering standards | **9/10** | **9/10** | The same five criteria retain their scores. Coverage now includes migration drift/rollback, command conflicts, lost responses and real races. Remote CI, Cloud and deployment evidence remain at 1; more local tests do not close that gap. |
| Agentic AI engineering readiness | **3/10** | **3/10** | The deterministic domain is a useful authority foundation, but a clerk/model integration has not demonstrated the complete boundary. Output validation, live quality/attribution, agent recovery and provider budgets remain P4 work. Fixture scores are not model-quality evidence. |

All unmentioned criterion scores remain unchanged. AI readiness is intentionally kept separate from AI-system quality; using an AI coding assistant does not raise this score.

Measured P1 source: runtime **14 files / 79 functions / max 14 / zero above 15**; all source including probes **17 / 115 / max 17 / one above 15**; scripts **9 / 54 / max 23 / one above 15**. The unchanged hotspots remain in `testing/probe-functions.ts` and `scripts/boundaries.ts`. No score-driven refactor was made to hide those functions.

Validation: **13 unit/contract tests** (including a 63-case transition matrix), **20 real-Postgres integration tests**, and **11 real Dev Server workflow scenarios** passed, with types, Biome and import boundaries. [P1 evidence](p1-evidence.md) records the guarantees and practical limits. Reviewers inspected implementation and race coverage; the parent ran the checks and assessed their findings.

## P2 result

Baseline: `S52` (P1), 2026-12-01. Assessed implementation: `S16`, verified from a fresh archive with frozen installation and the complete local gate. The P1 source was remeasured from a Git archive with the same unchanged parser/proxy; its counts match the recorded P1 result. These are scores against rubric v1 for the implemented local scope, not a claim of a perfect architecture or production readiness.

| Dimension | Before P2 | After P2 | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Runtime maximum 14→15; zero runtime functions above 15. Browser presentation has separate report/deadline/control functions; the workflow keeps native steps visible. The same probe and AST-tooling hotspots remain, so the maintainable-tooling criterion stays at 1. |
| Overall architecture | **8/10** | **10/10** | Workflow/application boundary 1→2 and business recovery/idempotency 1→2. Real worker crash, lost acknowledgement, missed signal, deadline recheck and cancellation scenarios exercise the established transactional authority. All five local architecture criteria now have evidence; Cloud and deployment continuity remain release gaps, scored below. |
| Software engineering standards | **9/10** | **9/10** | Frozen toolchain, strict static checks, real Postgres/Dev Server/Chromium scenarios and owned cleanup. Additive migration and actual operator-redrive coverage. Remote CI and release evidence stays at 1: the workflow is authored but has not executed remotely, and Cloud is deferred. |
| Agentic AI engineering readiness | **3/10** | **3/10** | Deterministic state authority is now used by a durable product workflow. There is still no clerk/model boundary, validated model output, quality evaluation, agent recovery or provider-budget enforcement. Fixture workflow correctness does not demonstrate model quality. |

Only the two specified architecture criteria change. Other criterion scores retain the P1 values. New test volume does not itself earn points.

Measured P2 source: runtime **25 files / 190 functions / max 15 / zero above 15**; all source including probes **29 / 232 / max 17 / one above 15**; scripts **10 / 57 / max 23 / one above 15**. The domain transition dispatcher grows by one case for guarded failure. Existing hotspots remain `testing/probe-functions.ts` and `scripts/boundaries.ts`.

Validation: **13 unit/contract tests** (72 state/action cases), **31 real-Postgres integration tests** (20 P1 + 11 P2), **11 P0 workflow scenarios**, and **11 P2 Dev Server/Chromium scenarios**, plus types, Biome and boundaries. [P2 evidence](p2-evidence.md) explains the runtime failure cases, review fixes and practical limits. P3–P6 are not included in this completion claim.

## P3 result

Baseline: `S04` (verified P2), 2026-12-01. Assessed implementation: `S37`, verified from a fresh Git archive with frozen installation and the complete 96-test/scenario local gate. Rubric v1 is unchanged; the comparison applies to the implemented local scope.

| Dimension | Before P3 | After P3 | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Runtime maximum remains 15 with zero functions above 15. Departments, native controls, input contracts and ancillary persistence are separate modules. Shared scenario assertions and per-case resource ownership keep the new harness navigable. Existing probe/AST-tooling hotspots retain the partial tooling score. |
| Overall architecture | **10/10** | **10/10** | All five local criteria remain evidenced: compatible v1/v2 handlers, independent reports with authoritative joins, shared claim/finish lock ordering, fenced leases, natural-key effects and existing terminal guards. The maximum is against this limited rubric, not architectural perfection or production readiness. |
| Software engineering standards | **9/10** | **9/10** | Same pinned toolchain and aggregate gate, now including real deadline/lease races, observed queue contention/backlog, debounce, batch flush, old in-flight runs and Chromium. Remote CI and release evidence stays partial: no remote execution, Cloud or deployment. |
| Agentic AI engineering readiness | **3/10** | **3/10** | Bounded deterministic consultant fixtures do not establish an agent/model boundary, validated model output, quality evaluation or provider/cost controls. Those remain P4; local score wiring is not evidence of live-model quality. |

No criterion changes. The increase in capability and regression evidence does not independently earn points under the fixed rubric. Neither an AI coding assistant nor a workflow called “consultant” implies an agentic AI implementation.

The P2 baseline was remeasured from a Git archive using the unchanged metric: runtime **25 files / 190 functions / max 15 / zero above 15**; all source **29 / 232 / max 17 / one above 15**; scripts **10 / 57 / max 23 / one above 15**. P3 measures runtime **32 / 263 / max 15 / zero above 15**; all source **37 / 306 / max 17 / one above 15**; scripts **17 / 180 / max 23 / one above 15**. The unchanged hotspots remain the P0 probe handler and AST boundary visitor.

The [P3 evidence report](p3-evidence.md) records scenario assertions, review fixes, compatibility decisions and deferred gates. This closes P3 locally at the implementation commit above; later documentation records that evidence without changing runtime behavior.

## P4 result

Baseline: `S11` (verified P3 runtime `S37`), 2026-12-01. Implementation: `S36`. The fresh-archive aggregate passed all 119 named tests/scenarios with zero skips. Follow-up `S12` restores the saved rating dropdown after reload and has separate fresh-archive static/browser verification; its CI timeout change is unverified remotely. The [evidence report](p4-evidence.md) distinguishes those verification scopes. Rubric v1 is unchanged and evaluates the implemented local scope.

| Dimension | Before P4 | After P4 | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Runtime maximum remains 15; zero functions exceed 15. Clerk generation, feedback, persistence, native orchestration and presentation have explicit seams. The existing P0 probe and AST-tooling hotspots remain; more code does not earn points. |
| Overall architecture | **10/10** | **10/10** | All five local criteria remain evidenced. The sidecar cannot change deterministic completion; persisted context, fenced calls, atomic feedback/outbox intent and immutable score targets preserve authority through retries. Exhausted clerk work remains visible for diagnosis, with no automatic post-budget repair. This is a limited rubric maximum, not architectural perfection. |
| Software engineering standards | **9/10** | **9/10** | Same pinned toolchain and aggregate gate, now including real PostgreSQL, native experiment/scorer execution and Chromium feedback recovery. Remote CI and release evidence stays partial: no Cloud, remote CI execution or deployment. |
| Agentic AI engineering readiness | **3/10** | **8/10** | Deterministic authority 1→2, output validation 0→2 and context/recovery integration 0→2. The real workflow exercises strict text-only output, immutable input/variant/run context, timeout uncertainty and crash recovery. Evaluation evidence stays at 1: repeated fixture attribution is verified locally, but Cloud and model quality are unverified. Provider/cost controls stay at 1: global call reservations and fail-closed zero-cost admission work, but live token/pricing/billing enforcement is absent. |

Only those three AI-readiness criteria change. A score of 8 reflects the verified integration foundation; no live agent or model performance has been measured, and fixture samples cannot establish prompt superiority.

The P3 baseline was remeasured from a Git archive with the unchanged proxy: runtime **32 files / 263 functions / max 15 / zero above 15**; all source **37 / 306 / max 17 / one above 15**; scripts **17 / 180 / max 23 / one above 15**. P4 measures runtime **43 / 346 / max 15 / zero above 15**; all source **50 / 396 / max 17 / one above 15**; scripts **21 / 228 / max 23 / one above 15**. The unchanged hotspots remain the P0 probe handler and AST boundary visitor.

See [P4 evidence](p4-evidence.md) for scenario claims, review fixes, the pinned Dev Server display limitation and deferred gates.

## P5 result

Baseline: `S31` (verified P4). Implementation: `S24`, 2026-12-01. A fresh archive passed frozen installation and all **132 named tests/scenarios**, zero skips, plus types, Biome and import boundaries. Rubric v1 is unchanged and evaluates the implemented local scope.

| Dimension | Before P5 | After P5 | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Runtime max remains 15; zero functions exceed 15. Dossier projection, presentation, evidence and validated retries have separate responsibilities. Existing P0 probe and AST-tooling hotspots remain, keeping the tooling criterion partial. |
| Overall architecture | **10/10** | **10/10** | A real repeatable-read race verifies coherent owner-scoped projections; certificates derive from the completion receipt and prerequisites. Additive indexes preserve canonical records; workflow histories and deterministic authority are unchanged. The score is the maximum of five limited local criteria, not architectural perfection. |
| Software engineering standards | **9/10** | **9/10** | Full committed-source gate, migration replay, browser recovery/session isolation, keyboard/mobile/reduced-motion/print checks, and five concurrent fixture visitors below 60 seconds. Remote CI, Cloud and deployment remain unverified, so release evidence stays partial. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Text-only fixture clerks retain validated output, bounded calls, immutable context and score attribution. The UI distinguishes observed facts from verification. Cloud comparison, actual model quality and live provider pricing/billing remain open; UI work does not close those criteria. |

No criterion changes. Stronger evidence and a playable experience do not automatically earn additional points. The existing AI readiness criterion values remain 2/2/1/2/1; deterministic fixture performance is not live AI quality.

The P4 baseline was remeasured from a Git archive with the unchanged metric: runtime **43 files / 346 functions / max 15 / zero above 15**; all source **50 / 396 / max 17 / one above 15**; scripts **21 / 228 / max 23 / one above 15**. The verified P5 archive measures runtime **52 / 389 / max 15 / zero above 15**; all source **60 / 439 / max 17 / one above 15**; scripts **24 / 297 / max 23 / one above 15**. The retained hotspots are the P0 probe handler and AST visitor.

The fresh-archive five-visitor scenario completed in **11.861–11.870 seconds per session**, including **50–51 ms** of automated approval reaction. It used isolated browser contexts against local PostgreSQL/Dev Server, with a ready attributed fixture clerk and receipt-derived certificate required for each visitor. See [P5 evidence](p5-evidence.md) for precise timings, environment, verification scope and limitations.


## P6a result

Baseline: `S53` (verified P5 runtime `S24`). Implementation: **`S27`**, 2026-12-01. A fresh archive passed frozen installation and all **146 named tests/scenarios**, zero skips, plus types, Biome and import boundaries, in **597.6 seconds**. This assesses local release preparation only; P6b retains the original public acceptance criteria. Rubric v1 is unchanged.

| Dimension | Before P6a | After P6a | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Runtime max stays 15 with zero functions above 15. Shared runtime composition separates HTTP, configuration and lifecycle from entrypoints. The existing probe/AST hotspots remain; local service startup now measures 17, adding a tooling hotspot. Cohesive/maintainable tooling remains partial at 1. |
| Overall architecture | **10/10** | **10/10** | Existing domain authority, atomic receipts, native workflow histories and recovery remain evidenced. Real pause/replay, restricted-role migration verification, dump/restore and local Connect restart strengthen the same five local criteria. This limited rubric maximum is not production-readiness certification. |
| Software engineering standards | **9/10** | **9/10** | Fresh aggregate gate plus isolated package/browser execution and verified Docker source inputs. Remote CI, actual image build, managed TLS/recovery, Cloud and public acceptance remain unverified, so release evidence stays partial at 1. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Fixture clerks retain validated bounded outputs, immutable context and attributed scores. No model capability was added; Cloud evaluation attribution, live quality and provider pricing/billing remain open. Local Connect execution does not close those criteria. |

No criterion changes: complexity remains 2/1/2/2/2, architecture 2/2/2/2/2, software standards 2/2/2/2/1 and agentic readiness 2/2/1/2/1. This phase improves operational preparedness without erasing unverified release or AI-quality evidence.

The P5 baseline was remeasured from a Git archive with the same unchanged parser/proxy: runtime **52 files / 389 functions / max 15 / zero above 15**; all source **60 / 439 / max 17 / one above 15**; scripts **24 / 297 / max 23 / one above 15**. The verified P6a archive measures runtime **59 / 427 / max 15 / zero above 15**; all source **67 / 477 / max 17 / one above 15**; scripts **25 / 297 / max 23 / two above 15**. The added tooling hotspot is `LocalServices.start` (17), alongside the retained AST visitor (23); the retained probe handler is 17. No score-driven complexity refactor was made.

[P6 evidence](p6-evidence.md) records exact validation scope, independent review fixes, package provenance, local restart/restore behavior and deferred public gates. The five concurrent fixture visitors remain below the accepted 60-second target at **11.818–11.827 seconds**, including automated approval; this is one local observation, not a production benchmark.


## P6 local gap closure

Baseline: **`S32`** (initial P6a). Implementation: **`S29`**, 2026-12-01. The same SHA passed an actual Linux ARM64 Docker build plus three offline container checks, and a fresh-archive aggregate gate with **146 named tests/scenarios, zero skips, 602.0 seconds**. Rubric v1 and its criterion weights are unchanged.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **9/10** | Startup coordinator **17→3**, with database/workflow helpers at **4/12**. TypeScript tooling hotspots **2→1**. The pre-existing AST visitor (23) and P0 probe (17) retain the partial tooling criterion; runtime remains max 15 with no hotspots. |
| Overall architecture | **10/10** | **10/10** | Resource ownership and failure cleanup remain centralized, with unchanged public options, business authority and workflow behavior. All regression tiers pass. The score continues to describe the five local criteria, not architectural perfection. |
| Software engineering standards | **9/10** | **9/10** | Docker build is now observed; exact source/image identity, UID 1000, read-only package execution, hashes/links and fail-closed startup pass. Remote CI, configured Cloud/managed services and public acceptance still keep release evidence at 1. |
| Agentic AI engineering readiness | **8/10** | **8/10** | No model or evaluation behavior changed. Fixture controls remain covered; Cloud attribution, live model quality and provider billing remain unverified. |

Concrete progress is **two requested local gaps closed**, not an automatic numerical increase. Criterion vectors remain complexity 2/1/2/2/2, architecture 2/2/2/2/2, software standards 2/2/2/2/1 and agentic readiness 2/2/1/2/1.

The unchanged proxy reproduces the baseline: runtime **59 files / 427 functions / max 15 / zero above 15**; all source **67 / 477 / max 17 / one above 15**; TypeScript scripts **25 / 297 / max 23 / two above 15**. Afterward runtime/all-source counts are unchanged; scripts measure **26 / 301 / max 23 / one above 15**. Extracted startup methods encapsulate database ownership and workflow startup; they do not introduce a framework or alter cleanup order. The `.mjs` image probe is outside this TypeScript metric, as are the existing tests and SQL.

[P6 evidence](p6-evidence.md#local-gap-closure-startup-complexity-and-docker-validation) records the engine, verification scope, cleanup and restoration of the previously stopped container runtime. No source or image was published.


## Retained-hotspot refactor

Baseline: **`S07`** (verified implementation `S29`). Refactor: **`S05`**; final implementation including the test-fixture publication repair: **`S15`**, 2026-12-01. Rubric v1 and its weights are unchanged. The final fresh archive passed **151 named tests/scenarios, zero skips**, plus static checks, in **625.1 seconds**. [P6 evidence](p6-evidence.md#retained-hotspot-refactor) separately records the first failed aggregate and the test-fixture fix it prompted.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **9/10** | **10/10** | Cohesive/maintainable tooling 1→2. AST traversal, module recognition and policy now have separate responsibilities, scoring 7/9/11 instead of one visitor at 23. P0 orchestration falls 17→12; signature reconciliation is 7. Characterization and native trace assertions preserve observable behavior. All measured TypeScript functions are at most 15. |
| Overall architecture | **9/10*** | **9/10** | Inward dependency enforcement is corrected 2→1 for both revisions: the pinned Babel parser exposes `TSImportType.source`, but the legacy checker reads `argument` and misses type-import dependencies. That pre-existing behavior is deliberately retained; no current domain/application type-import dependency was found. Domain authority, transactions, workflow seams and recovery are unchanged. |
| Software engineering standards | **9/10** | **9/10** | Boundary diagnostics and exact early/gap/timeout native histories gain regression coverage; an exposed test-fixture readiness publication race is repaired. Remote CI, configured Cloud/managed services and public acceptance remain unverified; release evidence stays partial. This revision makes no new Docker-image verification claim. |
| Agentic AI engineering readiness | **8/10** | **8/10** | No model, prompt, evaluation or provider behavior changed. Cloud attribution, live model quality and provider billing remain unverified. |

*The before architecture score was previously reported as 10. This is a correction based on newly observed baseline evidence, not a regression introduced by extraction and not a change to the rubric. Empty literal paths and indirect `module.require` inspection also retain their existing limits. The checker is a development convention guard, not a security sandbox. Fixing syntax coverage is a separate behavior change.

Criterion vectors are now complexity **2/2/2/2/2**, architecture **2/1/2/2/2**, software standards **2/2/2/2/1** and agentic readiness **2/2/1/2/1**. The complexity maximum describes five bounded local criteria, not perfect software or a complete release.

The unchanged proxy reproduces the archived baseline: runtime **59 files / 427 functions / max 15 / zero above 15**; all source **67 / 477 / max 17 / one above 15**; TypeScript scripts **26 / 301 / max 23 / one above 15**. Afterward runtime is unchanged; all source is **67 / 478 / max 15 / zero above 15**, and scripts are **26 / 307 / max 13 / zero above 15**. Tests, SQL and the `.mjs` container probe remain outside the established metric scope. No threshold or metric algorithm was changed.


## Capability-preserving review implementation

Baseline `S10`; [implementation evidence](reviews/2026-12-01-simplification-implementation.md) records validation, query counts and the unchanged metric. Under fixed rubric v1:

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **10/10** | **10/10** | Runtime/all-source/script maxima remain 15/15/13, with zero functions above 15. Deadline ownership and focused reads improve without changing rubric points. |
| Overall architecture | **9/10** | **10/10** | Inward dependency enforcement 1→2: the documented Babel type-import blind spot is fixed, with allowed/forbidden regressions; empty paths and direct module.require are also checked. This convention guard is not a security sandbox. |
| Software engineering standards | **9/10** | **9/10** | Targeted failure, clock, query-count and HTTP proof regressions; remote CI and public release remain partial. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Original-run attribution and bounded deterministic authority are retained; live model/Cloud/provider evidence stays open. |

Vectors are 2/2/2/2/2, 2/2/2/2/2, 2/2/2/2/1 and 2/2/1/2/1 respectively. Physical LOC is 13,299→13,881 (+582): runtime +31, scripts +162, tests +389; source probes and SQL unchanged. No net LOC reduction is claimed. Runtime functions 427→431; all source 478→482; scripts 307→352. Additional functions/tests do not themselves earn points.


## Illustrated Ministry

Baseline `S13`, 2026-12-01. The [game and primitive audit](illustrated-ministry-evidence.md) adds six explorable offices, saved-state projection and a twelve-primitive catalog without changing workflow/business authority. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**; new presentation capabilities do not earn extra rubric points. Source maximum remains 15, scripts maximum 13, with zero functions above 15. The evidence report records source growth, structural mapping tests, browser checks and the final aggregate gate separately from deferred Cloud/public/live-model acceptance.


## Three-screen desk

Baseline `S47`, 2026-12-01. The [desk evidence](simplified-desk-evidence.md) records the approved arrival/signature/completion implementation and preserved secondary capabilities under Case file, Other cases and How it works. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime/script maxima remain 15/13, with zero functions above 15; no backend authority or model behavior changes. Runtime physical LOC is 6,559→6,531; total unchanged inventory scope is 15,051→15,189 because navigation and regression probes add source. The evidence report distinguishes focused validation and committed-source aggregate results from deferred Cloud/public/live-model acceptance.

The final fresh archive `S03` passed all **167 tests/scenarios, zero skips/failures**, in **654.4 seconds**. Five concurrent fixture visitors completed in 11.391–11.397 seconds. Final print/desktop/mobile renders were inspected; the final evidence amendment changes Markdown only. These observations strengthen evidence within the same rubric and do not close Cloud, public or live-model criteria.

## Session recovery and polling

Baseline `S17`, 2026-12-07. [Recovery evidence](session-polling-evidence.md) records automatic confirmed session replacement, private-state/retry isolation, active/settled/hidden polling and bounded failure backoff. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. The baseline bug fixes and additional regression evidence do not automatically add points to these bounded criteria. Remote CI, public acceptance, Cloud attribution and live-model/provider validation remain open.

Final fresh archive `S26` passed **174 tests/scenarios, zero failures/skips**, in **725.4 seconds**. The first aggregate exposed a guided-test route cleanup race, now corrected without weakening assertions; its failed result is retained separately. Complexity maxima remain **15 runtime / 13 scripts**, zero functions above 15. Runtime LOC is **6,531→6,626**; the full established inventory is **15,189→15,747**, mostly additional regression probes/tests. Final evidence amendments contain Markdown only.

## Admission-query scalability

Baseline `S20`, 2026-12-07. [Scalability evidence](admission-scalability-evidence.md) records bounded indexed admission reads, exact selective readiness counts and the additive 0006 index migration. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. With 100,000 retained records, observed shared buffer accesses fall **4,001→7** for application admission, **2,176→9** for session admission and **6,045→9** for readiness. Runtime LOC grows by 12; existing complexity maxima and zero-hotspot counts are unchanged. Managed build/lock impact, production backlog/load behavior, remote/public and Cloud/live-model gates remain open.

Final fresh archive `S49` passed **181 tests/scenarios, zero failures/skips**, in **681.9 seconds**, including the retained-history plan regressions, old-schema upgrades, all browser flows and the standalone six-migration package. The final amendment changes Markdown evidence only.

## Default twelve-primitive journey

Baseline `S33`, 2026-12-07. [Journey evidence](default-journey-evidence.md) records the approved two-action experience, native proof predicates and preserved legacy capabilities. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime/script maxima remain 15/13, zero functions above 15. More primitives in the default path strengthen evidence within these criteria; they do not earn automatic score increases. Cloud/public/live-model gates remain open.

Final fresh archive `S48` passed **190 tests/scenarios, zero failures/skips**, in **896.5 seconds**, including all three new journey scenarios and every previous local tier. Runtime LOC is **6,638→8,239**; total established inventory is **16,167→18,335**. Native evidence and regression coverage expand while maximum complexity remains **15 runtime / 13 scripts**. Final amendments change Markdown only.

## P7 — Evidence integrity

Baseline `S14`, 2026-12-12. [P7 evidence](p7-evidence.md) records independent signature readiness, run and attempt correlation, bounded proof states and the player-facing distinction between activity and outcomes. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime LOC grows by 145 and test LOC by 230. Maximum complexity remains 15 in runtime and 13 in scripts, with zero functions above 15. Remote CI, public acceptance, Cloud attribution and live model quality remain open.

## P8 — Visual queue experience

Baseline `S25`, 2026-12-12. [P8 evidence](p8-evidence.md) records the office scene, exact job stamps, observed service order and browser checks. Fixed rubric v1 remains **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime LOC grows by 351, including styling and markup, and test LOC by 191. Maximum complexity remains 15 in runtime and 13 in scripts with zero functions above 15. Public acceptance, remote CI and Cloud and live model validation remain open.

## P9–P11 — Paperwork, timing and first-visit rehearsal

P8 `S23` to candidate `S43` on 2026-12-12. [Final review](final-review.md) records prompt and restart results, measurements and verification limits. Rubric v1 stays at **10→10 complexity**, **10→10 architecture**, **9→9 software standards**, **8→8 agentic readiness**. Runtime LOC grows by 378 and test LOC by 160. Runtime and script maxima remain 15 and 13 with no functions above 15. Remote CI, public acceptance, Cloud attribution and live quality remain open.
