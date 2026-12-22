# P1 domain and transaction evidence

2026-12-01. Tested implementation: `S35`. P1's local acceptance gate passed. No remote, push, publication, deployment, Cloud workflow or model call was made.

## Implemented

- Pure request, review/report, signature, withdrawal, completion and expiration policies. Only stored `completed` status means checked.
- Application services over a narrow transaction port; runtime-validating visitor/worker adapters; a real Postgres implementation with one connection per transaction.
- Server-created session ownership, atomic command/effect receipts, audit entries, immutable policy/deadlines and durable outbound intent.
- An additive first migration with checksum verification, serialized application, transition constraints, signature ownership and a unique completion audit effect.
- Database-only local test setup and a separate `pnpm check:postgres` tier in the existing aggregate gate. Root development dependencies now explicitly declare the already pinned pg driver/types used by the integration harness; application dependencies and SDK pins are unchanged.

See [decision 0003](decisions/0003-p1-transactional-commands.md) for identity, rejection, lock ordering and deadline semantics. No ORM, generic repository framework, event sourcing or additional service was introduced.

## Observed checks

| Contract | Evidence |
|---|---|
| Pure transitions | Six P1 domain tests include all 63 state/action pairs, terminal immutability, missing prerequisites, exact deadline boundaries and inclusive reflection completion. The seven P0 contract tests continue to pass. |
| Duplicate intent | Eight concurrent duplicate requests produce one receipt, application, audit effect and launch intent. Concurrent signatures and completion effects likewise retain one effective mutation. UUID case and object-key order normalize. |
| Conflicting intent | Reusing an identity for changed operation/payload conflicts; concurrent conflicting commands have one winner. A new completion attempt on an already completed application gets a permanent domain rejection. |
| Rejection replay | An authorized premature signature gets a durable rejection receipt. Its replay remains the original rejection after state advances, while the returned snapshot is current. A new command ID may then sign. |
| Ownership | Foreign and unknown identifiers give the same not-found error for reads and mutations. Visitor payloads cannot select ownership, policies, timing or worker actions. This is an application boundary check, not public cookie-authentication evidence. |
| Terminal races | Real lock-controlled completion/withdrawal races prove both winners. Explicit signature/expiry races prove both orderings. Late messages cannot reopen a stored terminal application. |
| Deadline under contention | A signature transaction is observed to start before expiry and wait on the application lock; after release beyond the deadline it persists `expired`, without a signature. The database clock is read after locking. |
| Atomic rollback | Injected outbox failure rolls back request creation and completion updates with their receipts/audits. Retrying after the injected fault commits once. |
| Lost response | A test-only HTTP server commits a request and destroys the response socket. Retrying returns the same receipt and leaves one audit/launch intent. The P2 HTTP adapter has not been built. |
| Migration | Concurrent migration calls serialize; replay preserves data; checksum drift is rejected; a failing next migration rolls back its DDL/history. Direct terminal resurrection and foreign signatures violate database constraints. |
| Retention boundary | No purge/reset operation exists. Unknown IDs are rejected; replay never recreates or reopens applications. The 7-day replay/30-day minimum retention policy remains recorded, with automatic purge disabled. No elapsed 30-day operational test is claimed. |
| Regression/reproducibility | A fresh Git archive passed `pnpm install --frozen-lockfile` and `pnpm check`: Biome, strict composite TypeScript, inward import rules, 13 unit/contract tests, 20 real-Postgres integration tests and all 11 real P0 workflow scenarios. |

The independent implementation review found no correctness blocker and requested explicit signature/expiry race coverage. Both orderings were added and passed. The parent performed the tests and final validation; review was evidence, not release approval.

## Limits and next boundary

P1 is an executable domain/persistence increment. `pnpm dev` opens the P0 compatibility workbench. P2 will connect these commands to authenticated session transport, the minimal desk, product workflows and a leased/recoverable outbox relay. The current outbox records intent and does not publish it. P1 tests create isolated disposable state; they are not a persistent public application.

Public cookie security, admission limits, browser behavior, worker-restart recovery and remote delivery acknowledgement remain unverified. Cloud experiment attribution, real clerk output/quality, model budgets, hosted migrations and GitHub Actions execution also remain deferred. Fixture results are not live-model evaluations.

Run `pnpm check:postgres` for this database boundary or `pnpm check` for the aggregate gate, using the pinned bootstrap in the [README](../README.md). Local scenarios clean their owned schema/temporary cluster after normal or failed test completion. [The scorecard](engineering-scorecard.md) records a fixed-rubric before/after comparison and complexity measurements; scores are evidence summaries, not production certification.
