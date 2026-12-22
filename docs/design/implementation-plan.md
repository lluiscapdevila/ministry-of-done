# Ministry of Done implementation plan

Status: accepted sequence. P0–P5 have passed their local gates, with P5's complete 132-test/scenario gate verified from a fresh archive. Cloud compatibility/evaluation attribution remain deferred. P6a local release preparation passed the fresh-archive 146-test/scenario gate, with results in [P6 evidence](../p6-evidence.md). P6b retains the original public exit condition below and is not authorized by the user's local-only request. Read the [architectural agreements](architecture-agreements.md) before starting.

## Delivery order

The parent implementer owns contracts, integration and final validation. Once implementation starts, bounded independent tests or adapter work can be delegated with explicit file ownership. Each slice produces a working increment and evidence; do not advance across an unresolved correctness gate.

| Slice | Deliverable and likely files | Acceptance and exit condition |
|---|---|---|
| P0 — Reproducible baseline and compatibility | Pin the course revision, Node/pnpm/TS/SDK/CLI versions, CI and Biome. Establish workspace, runtime config, a versioned scenario-definition contract and short architecture decisions. Verify Cloud experiments, flow-control composition, event timing, retry budgets and chosen UI/runtime integration in a disposable spike. | Clean frozen install; type/lint checks; observed SDK signatures match the pin. A real Cloud experiment receives a score. Resolve hosting/runtime, model mode and retention policy; document remaining credential-dependent gates explicitly. |
| P1 — Domain and transactional commands | `domain/`, `application/`, Postgres adapter and first migration. Implement request, signature, withdrawal, completion and expiration policies, session ownership and atomic receipts. | Pure transition tests and real-Postgres tests prove duplicate commands, payload conflicts, ownership, terminal monotonicity and completion/withdrawal races. A lost HTTP response followed by retry returns the original receipt. |
| P2 — Durable vertical slice | Outbox relay, Inngest client/events/functions, minimal HTTP desk. Implement request → recorded assessment → signature → reflection → completion. | Real Dev Server execution survives worker restart, early signature and relay response loss. Withdrawal during reflection never ticks the checkbox. The browser reconnects to stored state. |
| P3 — Departments and all primitives | Separate department, stamp queue, inquiry debounce and archive functions; fixed fan-out/join contracts; allow-listed fault fixtures; shared demo/test scenario runner. | Each primitive in the matrix below has a real execution scenario. The same versioned definition powers its demo and CI assertions, with isolated state, a bounded deadline, evidence capture and cleanup. Show backlog before claiming priority, multiple events before claiming batching, and contention before claiming concurrency. No scenario depends on arbitrary process sleeps for correctness. |
| P4 — Clerks and evaluations | Narrow clerk port, deterministic fixture, optional live adapter, two prompt variants, score/feedback attribution. | Output schema and budget tests pass. Cloud results attribute both immediate and later scores to the original run/variant. Missing feedback and provider failures are visible. Fixture results are never presented as live-model performance. |
| P5 — Playable desk and evidence | Forms, stamps, timeline, accessible controls, primitive evidence panel and completion certificate. | Browser tests cover the guided tour, cancellation, reload and separate sessions. Reduced motion and keyboard operation work. Five concurrent fixture-mode sessions meet the proposed demo target or produce an explicit target/design revision. |
| P6 — Public deployment and submission package | Container/deployment config, managed database migrations, Cloud configuration, operations guide, public README, trace screenshots and pitch. | Fresh public-browser walkthrough succeeds at the release SHA; full release gates below pass; source is public and the preview works without organizer credentials. Prepare the exact submission fields and evidence. |
| P7 — Evidence integrity | Independent scene and listener reads, run-scoped verification and truthful case evidence in the existing three screens. | A valid listener beyond the display limit enables signing. Overflow, mixed runs and replay cannot inflate evidence. The two-action journey still earns twelve proofs. See [P7 evidence](../p7-evidence.md). |
| P8 — Visual queue | Use the same dossier for the active office, two clerks, four tickets, order and dialogue. | A late minister, reverse order, reload and missed poll yield the observed scene. Only a saved effect earns a stamp. Preserve both actions, keyboard focus and reduced motion. See [P8 evidence](../p8-evidence.md). |
| P9 — Paperwork and receipts | Show pending and saved poses across all three screens. | Two actions suffice. Each card exposes the receipt, source and run when available. |
| P10 — Prompt visitor timing | Measure one and five visitors independently of restart and failure tests. | Each file completes once and earns twelve proofs privately. Report the visible tick and settlement separately. |
| P11 — Local rehearsal | Review fresh desktop and phone journeys, record a muted demo and link scenes to code. | Check the standalone package and image at the same candidate revision. See the [final review](../final-review.md) for human and public acceptance limits. |

P6 is split into **P6a local preparation** (package/container/configuration, migration/restore rehearsal, operations and submission draft) and **P6b public acceptance** (Cloud/managed infrastructure, published source/preview and fresh public walkthrough). This scope adaptation preserves the original public acceptance criteria and the explicit prohibition on publishing. Decision 0008 records the runtime contract.

P0 is a bounded compatibility exercise, not a second framework. P4's Cloud spike starts in P0 because a local success cannot establish Cloud experiment behavior. P5's visual exploration may begin after P2, while durable contracts remain stable.

## Shared scenario runner contract

A scenario definition contains an ID/version, input seed, allowed fault configuration, semantic actions, timing overrides, expected outcomes/effect counts and a deadline. The demo and CLI test consume that same definition; scenario behavior must not be reimplemented independently in the UI. Human interaction can replace a scripted action while retaining its preconditions.

Each automated execution creates its own application namespace, records SDK/run identifiers, waits on observed readiness rather than guessed delays, collects evidence and evaluates assertions. Cleanup runs in `finally`, cancels remaining test runs and tears down owned app/Dev Server processes. Test namespace cleanup is unavailable through public routes. Verify that a failed scenario cannot contaminate the next one before accepting P3.

P3–P5 runners enforce one absolute deadline across setup, actions, outcome assertions and required native trace settling. An async-local tooling scope carries that budget through nested service polling and HTTP calls; it does not affect production business clocks. Owned browser/native work is interrupted and drained on failure. Evidence collection has a separate 15-second start/acceptance budget; it awaits already-started bounded I/O instead of abandoning promises. PostgreSQL statements can therefore settle after that collection budget. Interruption always runs with a separate 10-second network budget, and original errors remain primary when reporting also fails. Reports distinguish work/drain time from finalization time. Outer process/test guards allow 45 seconds for failure teardown; scenario deadlines themselves are unchanged. These guards remain the last resort for non-cooperative I/O.

## Twelve primitive scenarios

| Primitive | Ministry behavior | Scenario and observable evidence |
|---|---|---|
| Durable steps | Record each completed desk action. | `resume-after-assessment`: restart the worker after a committed assessment; one report and one business effect remain. |
| Fail fast | Reject a new attempt to complete an already completed application. | `already-done`: permanent rejection is recorded and that operation does not retry. Replaying the original command remains idempotent success. |
| Invoke | Outsource an assessment with its own failure policy. | `flaky-consultant`: invoke the child, inject the specified failures, recover within budget; completed unrelated steps are not repeated. |
| Wait for event | Wait for the visitor's signature. | `signature-arrives` and `signature-before-listener`: scoped signal wakes the wait; stored signature survives a missed signal. |
| Sleep and cancel | Enforce reflection; allow withdrawal. | `withdraw-during-reflection`: actual sleep and cancellation execute; terminal DB state is withdrawn and completion count is zero. |
| Concurrency keys | One executing stamp action per department and session. | `stamp-contention-and-minister`: record execution intervals for competing jobs; same-key work respects the limit and another key can progress. |
| Throttling | Issue permits at a controlled rate. | `permit-burst`: record admission/start times against the configured window and burst allowance. |
| Debounce | Coalesce repeated status inquiries. | `impatient-applicant`: several same-key inquiries produce the latest inquiry after the quiet period; another session is independent. |
| Fan-out | Request independent departmental reports. | `department-review`, `report-before-listener` and `report-signal-lost`: the bounded join finds persisted reports without relying on signal delivery. Race the final report against the join deadline; wake the join after the overall deadline with all reports present and assert `expired`. Duplicate reports do not count twice. |
| Priority | Prefer ministerial requests in a shared queue. | `stamp-contention-and-minister`: create backlog, enqueue a higher-priority request, inspect eligible queued ordering. Running work is not preempted; priority does not assert absolute completion order. |
| Batching | Archive several reports as one dossier. | `archive-dossier`: verify a real multi-event batch, timeout flush and duplicate-safe per-report persistence; keep incompatible controls on other functions. |
| Agent Evals | Compare explanations by two clerks. | `clerk-experiment`: both variants run across repeated trials and Cloud shows attributable scores; later feedback retains original run/variant. |

The full demonstration suite spans success, rejection and cancellation runs. An individual successful application cannot also demonstrate its own cancellation. The UI must identify which scenario supplied each piece of evidence.

## Tests by boundary

- **Domain:** explicit transition table, missing prerequisites, exact deadline boundary, terminal immutability and bounded input. Table-driven tests can exercise every command in every state without external services.
- **Postgres:** real transactions and unique constraints; concurrent duplicate command IDs; conflicting payloads; signature/expiry and withdrawal/completion races; receipt/effect atomicity; unauthorized session access. A fake database cannot prove these guarantees.
- **Relay and workflow:** kill after commit/before publish, after publish/before acknowledgement, and after effect/before step acknowledgement. Reclaim expired leases; redeliver the same event; recover early/lost signature and report wake-ups; race the final report against the join deadline; expire a never-signed request; exhaust a child retry budget. Assert stored outcomes and observable attempts.
- **Public interface:** invalid runtime payloads, private-response caching, cross-session reads/writes, unsafe generated text, workload limits and forbidden fault scenarios. Repeatedly replace the session cookie and issue concurrent requests to prove shared admission and provider-budget limits cannot be bypassed.
- **Browser:** request/sign/complete, cancel, reload while waiting, two simultaneous visitors, accessible controls and honest primitive status.
- **Evaluation:** fixture/live separation, schema validity, original attribution, duplicate feedback, missing feedback and explicit provider cost uncertainty. Concurrent conflicting ratings with different command IDs must produce one effective rating and one score-notification intent. No text-snapshot test for creative prose.

The planned `pnpm check` runs formatting/lint, typechecking, boundary checks, deterministic tests and the local integration/scenario suite against real Postgres and the pinned Inngest Dev Server. Subcommands may run a smaller tier during development, but CI runs the aggregate command. A separate Cloud smoke command checks experiments and deployment behavior using explicitly configured credentials. CI must report which tiers ran; skipped Cloud checks cannot appear as a green full release gate.

## Release gates and recovery

1. Reproduce from a clean checkout with a committed lockfile, fixed tool versions and documented environment variables. CI uses frozen installation and reads no model secrets for ordinary pull requests.
2. Record the tested commit, dependency versions, database migration level, workflow version and scenario results. A failure at any mandatory gate keeps the release unverified.
3. Apply an additive migration, deploy compatible handlers, then enable new intake. Exercise old in-flight runs across deployment. Rollback retains schema and handlers needed by those runs; destructive cleanup happens only after the drain/replay window.
4. On relay or database failure, stop admitting work if it cannot be durably recorded. Keep accepted applications visible. Recover retained messages with original IDs and rerun the incident scenario before reopening intake.
5. On model outage or budget exhaustion, use an explicitly labeled fixture/degraded explanation only if the selected product mode allows it. Never fabricate a provider response or evaluation score.
6. Publish only the application's source, sample configuration and synthetic fixtures. Verify the public preview and repository from an unauthenticated browser. Complete the submission pitch, URLs and participant details before the December 23 deadline.

## Architectural pre-mortem

The most consequential failure is a withdrawn checkbox becoming ticked after an in-flight workflow resumes. The mitigation is the final guarded transaction, not faith in cancellation delivery; P1 and P2 must prove both race orderings.

The most likely delivery trap is building a polished desk before discovering incompatible controls or Cloud-only evaluation behavior. P0 retires those risks first. A small public demo can still incur unbounded work if inquiry buttons or model retries are unlimited, so workload and cost limits ship with their features.

## Definition of done for the entry

R1–R8 have evidence; all twelve primitive scenarios pass; no unresolved failure can violate a terminal-state invariant; the release is tryable at its published commit; the README explains setup, architecture, trade-offs, scenario commands and recovery. The judges should be able to understand the joke immediately and inspect the engineering behind it without reverse-engineering the codebase.
