# Ministry of Done architectural agreements

Status: accepted baseline for implementation on 2026-12-01. Requirements are defined in the [design index](README.md). Each agreement below must be backed by implementation evidence before it is described as a guarantee.

## A1. One deployable application with explicit modules

Use a modular TypeScript application, Express, static HTML/CSS with a small browser TypeScript module, one Postgres database and Inngest for durable execution. This follows the upstream studio's simple UI/runtime approach. Departments are named workflow functions with individual flow controls; they share a deployment and codebase. This supports the public demo without introducing independent service operations.

Keep the domain model free of Inngest, HTTP, SQL and model-provider imports. Application services own transactions and use-case coordination. Adapters translate HTTP, persistence and clerk-provider details. Inngest functions coordinate time, retries and events by calling application services. Constructors or plain function parameters supply dependencies; a dependency-injection container is unnecessary.

This applies [Cockburn's ports and adapters](https://alistair.cockburn.us/hexagonal-architecture/) to the boundaries that need independent testing. Define narrow operations such as `recordSignature` and `completeApplication`; avoid a generic repository framework or an internal replacement for Inngest's step API.

```mermaid
flowchart LR
  Visitor[Browser desk] --> HTTP[HTTP adapter]
  HTTP --> App[Application services]
  Worker[Inngest workflow functions] --> App
  App --> Domain[Pure domain policies]
  App --> Store[Transactional store adapter]
  Store --> DB[(Postgres)]
  DB --> Relay[Outbox relay]
  Relay --> Inngest[Inngest execution]
  Inngest --> Worker
  Worker --> Clerk[Clerk adapter]
```

The pnpm workspace uses TypeScript project references and the following source layout.

```text
packages/ministry/src/
  domain/             state, policies, errors
  application/        command handlers, store contracts, queries
  adapters/           http, postgres, clerk, outbox relay
  workflows/          client, events, function definitions, scoring
  ui/                 desk and presentation state
  runtime/            dependency wiring, configuration and process lifecycle
  testing/            deterministic fixtures and scenario support
migrations/
scripts/              dev, send, check, scenario runner
tests/                domain, postgres, workflows, browser
docs/                 agreements, scenarios, decisions, operations
```

Dependencies point inward; UI and scenario code may share serialized contracts, not server implementations. Start with one workspace package. Add a package only when an independently consumed boundary warrants it. Use native browser modules and the existing TypeScript build where sufficient. The always-running Node deployment hosts HTTP, the Cloud connect worker and the outbox relay; local execution uses the upstream Express/Dev Server path. Verify that composition in P0. Covers R4 and R8.

## A2. The application record owns business truth

Use `Application` for one checkbox-completion request. Its ID is independent of the Inngest run ID. A visitor session owns applications; a new demonstration creates a new application. Terminal applications are never reset in place.

| State | Meaning and allowed next transitions |
|---|---|
| `queued` | Durable request accepted; may become `reviewing`, `withdrawn`, `expired` or `failed`. |
| `reviewing` | Department work in progress; may become `awaiting_signature`, `rejected`, `withdrawn`, `expired` or `failed`. |
| `awaiting_signature` | Required reports exist; may become `reflecting`, `withdrawn`, `expired` or `failed`. |
| `reflecting` | Authorized signature stored and reflection deadline fixed; may become `completed`, `withdrawn`, `expired` or `failed`. |
| `completed`, `withdrawn`, `rejected`, `expired`, `failed` | Terminal. Later messages may add diagnostics but cannot change the business outcome. |

The checkbox is derived from `status === 'completed'`; do not maintain a second mutable `checked` flag. Completion requires the configured department reports, an authorized signature, elapsed reflection time and an unexpired overall deadline. Store the policy/workflow version with the request so deployments do not silently change its requirements.

Postgres owns application state, signatures, department reports, command receipts, audit entries, pending outbound messages and evaluation attribution. Inngest owns execution position, memoized step results, scheduling and retries. The UI is a projection. None of those latter representations overrides a stored terminal state.

Use ordinary state tables and a diagnostic audit trail. Rebuilding business state from an event log is not a requirement, so event sourcing and a separate read-model database add no useful capability here. Covers R1, R4 and R5.

## Public command contracts

All mutation requests carry a stable command ID. The server derives ownership from the session, validates payloads at runtime and returns a receipt plus the current application version. Clients may safely retry an uncertain response with the same command ID. Wrong-session application identifiers return a non-disclosing not-found result.

| Endpoint | Contract |
|---|---|
| `POST /api/applications` | Return `202` only after application, command receipt and launch outbox message commit. The input selects an allow-listed scenario, not arbitrary event names or code. |
| `GET /api/applications/:id` | Return the authorized stored snapshot, prerequisites and deadline timestamps. Polling is sufficient for the first UI; reload reconstructs the desk from this snapshot. |
| `POST /api/applications/:id/signature` | Accept only while awaiting signature and before the database deadline; return the persisted signature receipt and reflection deadline. Premature or late signatures return a typed conflict. |
| `POST /api/applications/:id/withdrawal` | Commit withdrawal when nonterminal; report a typed conflict if already completed. A repeat of the original accepted command returns its receipt. |
| `POST /api/applications/:id/inquiries` | Persist an inquiry event for debounce; accept only within session/workload limits. |
| `POST /api/applications/:id/feedback` | Record one effective rating per original explanation, with database uniqueness on `(application_id, explanation_id, feedback_kind)`. Duplicate delivery is harmless; a different rating for the same key is rejected even with a new command ID. Store original run and variant attribution server-side. |
| `GET /api/applications/:id/evidence` | Return sanitized effect receipts and demonstrated primitives; omit signing secrets, internal payloads and private Cloud links. |

Use typed error codes for invalid input, unauthorized ownership, conflicting command reuse, invalid state and exhausted limits. Transport code maps domain errors to responses; domain code does not know HTTP status codes. The browser never publishes trusted workflow events directly.

## A3. Make local effects idempotent and terminal races explicit

For every command, identify the caller, command ID, application ID, command kind and normalized payload digest. Scope uniqueness to `(session_id, command_id)`. Reusing an ID with the same input returns the recorded receipt; reusing it for different input returns a conflict. An intentional new action uses a new ID.

Inside one short Postgres transaction: lock the visitor session where applicable, authorize and lock the target application for non-request commands/effects, then check the receipt. Return a valid replay before admission or new-transition validation; reuse the already-authorized locked application only when it matches the receipt. Request replays instead load and lock the application named by the receipt. For new work, validate admission and current state, mutate it, append uniquely identified audit effects and enqueue outbound messages, then persist the receipt in that transaction. Preserve session→application lock order. Never hold a row lock during a model call, event publish or durable sleep.

Completion and withdrawal compete under the same row-lock protocol. The first valid terminal transition that commits wins. If withdrawal commits first, completion is forbidden; if completion commits first, withdrawal returns an explicit already-completed result. A double-click with the same command ID returns the same receipt. A new completion attempt on an already completed application is a permanent business rejection.

Workflow effects use identities such as `(application_id, workflow_version, effect_name, department_id)`, independent of retry attempt. A receipt and its mutation commit together. Retain deduplication records with the application through the supported replay window; cleanup must first disable old runs and preserve expired-ID tombstones long enough to reject late messages. Choose and test the retention window in P0 rather than relying on a provider's deduplication window.

[AWS's idempotent API guidance](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) motivates explicit caller intent and atomic effect receipts. [Postgres locking semantics](https://www.postgresql.org/docs/current/explicit-locking.html) provide the local serialization mechanism. The claim is one committed local completion effect; remote execution and model billing may still repeat. Covers R5 and R6.

After recovery, a failure callback must match the latest request or resume receipt under the application lock. A superseded callback records an invalid-state outcome. Existing failure receipts that predate this guard remain replayable only for the exact prior payload and effect identity. See the [recovery regressions](../../tests/departments-postgres.integration.ts).

## A4. Persist outbound intent before publishing

HTTP commands that both commit business state and wake Inngest have a real dual-write failure window. Store an outbox message in the same transaction, then let a relay publish it using a stable message ID. The HTTP response means accepted durably, not executed successfully.

The relay runs with the Node deployment, claims messages using a short database lease and publishes outside the claim transaction. An expired lease can be reclaimed after a restart. Mark sent only after acknowledgement. A crash after publication but before marking sent may produce a duplicate; receivers must tolerate it. Validate the lease/reclaim protocol with two relay instances even if the first deployment has one.

A relay tick waits for all claimed publications and their acknowledgement or retry writes before reporting a storage failure. This lets shutdown drain the entire batch before closing the pool.

Track attempt count, next attempt time and last error. After a bounded automatic retry budget, retain the message as visibly blocked and support redrive with its original ID. Readiness reports stalled delivery; records are never silently dropped. A periodic recovery pass rechecks pending application work. Out-of-order messages are hints to reread current state; handlers do not rely on global publication order.

This is the narrow use case for a [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html). It adds a table and relay, which are justified by the crash between accepting an application and starting its workflow. Use Inngest's durable event APIs for workflow-internal dispatch where there is no coupled database mutation. Covers R3 and R5.

## A5. Treat wake-up events and cancellation as signals

`waitForEvent` demonstrates human interaction, but the event is not the signature record. `recordSignature` verifies ownership, state and deadline under the application lock, then stores the signature, changes the state to `reflecting`, fixes `reflection_due_at` and queues a wake-up event.

The workflow reads authoritative state before waiting. If a valid signature is already present, it continues. Otherwise it waits for a correlated event with a bounded timeout, then rereads the database. Repeat only until the stored approval deadline, using a distinct step/wait ID for each iteration so a memoized read does not conceal new state. A signature arriving between the read and listener registration is recovered on the next timeout. Exact timeout granularity and SDK behavior are P0 verification items.

Withdrawal first commits `withdrawn` and emits a cancellation signal through the outbox. Inngest cancellation reduces further work; it does not roll back a running effect. Every mutating handler checks the authoritative state, including the final completion transaction. Late signatures, reports and failure callbacks cannot overwrite a terminal outcome.

All event correlations include application identity and workflow/policy version; HTTP derives session ownership server-side. The database clock determines acceptance deadlines. A final locked check resolves approval versus expiry. Covers R5 and R6.

## A6. Keep orchestration explicit and resource use bounded

Use native Inngest primitives with stable, descriptive step IDs. Place side effects and nondeterministic work inside durable steps. Long waits use Inngest sleep/wait operations, never an in-process timer holding a request open. Pure decision logic stays in the domain module.

Keep separate functions for inquiry debounce, main processing, department work, prioritized stamp issuance, batched archiving and scoring. Batching cannot share a function with priority, cancellation, debounce, rate limiting or function idempotency. Keyed concurrency limits active execution; it does not lock an entire application while a run sleeps. Business serialization remains in A3. The current [batching documentation](https://www.inngest.com/docs/durable-execution/flow-control/batching) lists a Free-plan maximum batch size of five; begin within that limit and verify the actual account in P0.

Fan-out publishes one typed event per required department through a durable `step.sendEvent` call, matching the course's event-per-recipient approach. The department set and policy version are fixed when the application is created. Each child commits its uniquely keyed report and report-ready outbox message in the same transaction. The consultancy invocation remains a separate child operation demonstrating `step.invoke`.

The join reads the stored report set, then waits for a correlated report-ready hint with a bounded timeout. It rereads after every wake-up or timeout using distinct durable step IDs, as in A5. A report published before the wait or after a lost signal is found in storage. Each join decision locks the application and checks, in order: retain an existing terminal state; mark `expired` if the overall deadline has been reached; advance to `awaiting_signature` if all required reports were accepted on time; mark `failed` if the join deadline has been reached with reports missing; otherwise keep waiting. Children acquire that same application lock and must accept a report before both deadlines; a late result is diagnostic only. This defines the final-report/deadline race and allows prompt progress when all reports are ready. Missing-report failures identify the absent department.

| Failure | Required behavior |
|---|---|
| Invalid input or permanently invalid domain action | Record the reason; map to a terminal response or `NonRetriableError` at the workflow boundary. |
| Demonstration consultancy transient failure | Retry under the child's explicit bounded policy; the fixture records the actual attempts. |
| Database/network transient failure | Retry only through the defined effect identity and transaction contract. |
| Child exhausts retries | Record a guarded failure outcome; prove the parent does not unintentionally multiply the child attempt budget. |
| Model timeout after possible provider acceptance | Record uncertainty; do not claim exactly-once billing. Respect a hard attempt/cost budget. |
| Approval or overall deadline expires | Persist `expired`; late signals cannot reopen the request. |

Store retry/timeout/step-count limits centrally and show budget exhaustion as an outcome. Values must be measured in P0 and P2; the initial five-minute approval window and sub-minute guided-demo target are proposed product settings. Covers R2, R5 and R6.

Verified SDK constraints informing A3–A6: [step/event idempotency](https://www.inngest.com/docs/durable-execution/guides-and-advanced/idempotency), [future-event waiting and null timeout](https://www.inngest.com/docs/durable-execution/primitives/step-waitforevent), [cancellation between steps](https://www.inngest.com/docs/durable-execution/guides-and-advanced/cancellation/events), and [active-step concurrency](https://www.inngest.com/docs/durable-execution/flow-control/concurrency). Current event/function deduplication has a 24-hour window and event-ID deduplication is ignored for batching, debounce and paused functions. Application receipts must therefore remain authoritative beyond that facility.

## A7. Clerks may write explanations; software decides authority

A clerk returns bounded, validated presentation content. It cannot approve an application, sign for a visitor, change state or choose arbitrary tools. The completion decision remains deterministic. A fixture clerk and an optional live model adapter implement the same narrow interface.

The Agent Evals experiment assigns one of two versioned explanation prompts per run and stores a stable explanation ID, original experiment reference and run ID. Score objective properties in code, such as valid output shape and length. Attribute an optional later clarity rating to the original variant. Insert the uniquely keyed feedback and its score-notification outbox message in the same transaction; an equivalent new command references the existing feedback, while a conflicting rating is rejected. Missing feedback is missing data, not a negative score. Show sample counts and label fixture results; a small contest sample cannot establish prompt superiority.

Keep workflow correctness tests separate from explanation-quality evaluations. This follows the distinction between transcripts and actual outcomes in [Anthropic's evaluation guide](https://www.anthropic.com/research/demystifying-evals-for-ai-agents). Cloud scoring is verified before it becomes a release claim. Covers R2, R6 and R7.

## A8. Public access has a small, explicit authority model

Issue an opaque anonymous session in a Secure, HttpOnly cookie; keep a hashed server-side credential and authorize every application read/write. A public application ID confers no write authority. Same-origin mutation checks and appropriate cookie policy protect browser commands. Private API responses use `Cache-Control: no-store`; a shared screenshot view, if added, exposes only a separate sanitized representation.

Use runtime schemas for incoming HTTP bodies, events and model results. Static TypeScript event typing alone is not validation. Bound body sizes, generated text, fan-out width, inquiry bursts, concurrent sessions and provider attempts. Anonymous users can replace cookies, so per-session limits are only one control: enforce deployment-wide admission and active-work budgets in shared storage, including session creation. Secrets stay in server environment configuration. Escape all generated text before rendering; no arbitrary HTML, URLs, code execution or user-selected tools.

Admission retains the shared guard and existing transaction/receipt ordering. It reads only enough qualifying rows to reach each cap, using indexes on active applications, creation time and credential expiry; it does not aggregate all retained history. Sample time with `statement_timestamp()` in the count statement after the guard is acquired, so a lock wait cannot preserve an obsolete transaction-start window. Credential resolution and business deadlines retain their existing database-clock contracts. Readiness reports exact blocked/stalled/active-recovery counts through selective reads; these diagnostics are not capped admission counts. Migration 0006 adds indexes only. See [the admission evidence](../admission-scalability-evidence.md) and [operational rollout limits](../operations.md#database-roles-and-additive-rollout).

Fault injection is an allow-listed scenario setting scoped to the visitor's application. It must not reset shared data, terminate infrastructure or inspect another visitor's run. Fixture mode is the default for CI. A live provider requires configured limits and a deployment-wide spending cap. Reserve a conservative maximum per outbound attempt atomically before issuing it; uncertain timeout/crash costs keep their reservation until reconciled. Disable live calls when that upper bound cannot be determined. Tests must exercise cookie churn and concurrent attempts against the global budget. Covers R6 and R7.

## A9. Evidence and evolution belong beside the code

Use structured logs with application, command, event, workflow, step and deployment identifiers, excluding credentials and full free-text payloads by default. Generate UI counters from persisted receipts and clearly separate business actions from execution attempts. Track outbox age, stuck applications, terminal outcomes and model usage when reported by the provider.

A primitive is configured when present in code, exercised when it actually runs, and verified when its scenario assertions pass. Store that evidence in a scenario manifest. Avoid a 12/12 badge inferred only from function names.

Use additive event/schema changes with versioned workflows. Preserve old handlers for active runs; a deployment does not rewrite saved step histories. Database migrations must support both the old and new application version during rollback. Stop new intake and drain or explicitly terminate demo runs before an incompatible change. Do not recover by clearing the shared database.

Keep short decision records containing context, decision, consequences and status, following [Nygard's ADR guidance](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions). Each behavior change updates its relevant contract and scenario in the same pull request. CI enforces types, lint, import boundaries and meaningful tests. Covers R4, R7 and R8.
