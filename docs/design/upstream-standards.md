# Ministry of Done upstream standards

Baseline: [`inngest/12-days-of-workflows` at `636d9b5114cc48c9c83d5949df39b573b96c672c`](https://github.com/inngest/12-days-of-workflows/tree/636d9b5114cc48c9c83d5949df39b573b96c672c). Status: adopted baseline; compatibility findings and deliberate deviations are recorded in the P0 evidence report. This records explicit rules, observed configuration and deliberate adaptations separately.

The inspection covered README, CLAUDE, SPEC, package/workspace/TypeScript/Biome/CI configuration, license, the shared runtime and selected success, failure, cancellation and evaluation paths. No AGENTS.md or CONTRIBUTING.md appeared in the inspected tree. The course was inspected, not installed or executed during this planning task.

## Source precedence

Upstream's [SPEC](https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/SPEC.md#L834) identifies current code and READMEs as authoritative where its earlier examples differ. Use its explicit contribution rules and scenario contracts, the pinned implementation for API examples, and current SDK documentation to resolve compatibility questions. Record differences; do not silently combine examples from different versions.

This is adoption of the course repository's standards, not a claim about all of Inngest's internal engineering policies.

The [P0 runtime decision](../decisions/0001-p0-local-runtime.md) records installed compatibility findings and implementation adaptations. The [evidence report](../p0-evidence.md) separates measured local behavior from deferred Cloud checks.

## Rules and configuration to adopt

| Area | Source and status | Ministry agreement |
|---|---|---|
| Runtime and package management | Observed [package configuration][package] and [workspace configuration][workspace]: Node `>=22`, pnpm `9.15.0`, ESM and workspace packages. | Use the same baseline; record the exact supported Node patch in the toolchain. Commit the lockfile and install frozen in CI. |
| TypeScript | Observed [base configuration][tsconfig]: TypeScript `7.0.2`, ES2022, NodeNext, strict mode, `verbatimModuleSyntax`, composite project references. | Inherit the settings; verify exact tool compatibility in P0. Keep frontend-specific compilation settings isolated. |
| SDK version | Root declares Inngest `^4.8.0`; [lockfile][lock] resolves `4.26.1`. | Start from the resolved version, not an unconstrained new resolution. Upgrade intentionally with scenario evidence. |
| Formatting and lint | Observed [Biome configuration][biome]: Biome 2, two spaces, 100 columns, double quotes and recommended rules. | Carry the configuration forward; use the existing formatter rather than adding a second one. |
| Readability | Explicit [CLAUDE rules][claude]: straightforward code, descriptive names and short concept comments. | Keep code readable, place long explanations in docs, and explain the purpose of consequential boundaries. Avoid clever abstractions that obscure native primitives. |
| Typed SDK contracts | Explicit [v4 instructions][sdk-rules]: triggers in function options; `eventType` with `staticSchema<T>()` and a type alias; payloads in `event.data`; function/reference-based invocation. | Adopt these conventions and keep all event definitions in `workflows/events.ts`. Add runtime validation at trust boundaries because static typing alone cannot reject hostile payloads. |
| Steps and effects | Explicit [code rules][code-rules], illustrated by [Day 01][day1]. | Stable kebab-case verb step IDs; individual observable side effects in durable steps; avoid one retryable step around a loop of external effects. Keep checkpointing enabled. |
| Environment selection | Explicit [SDK rules][sdk-rules] and observed [runner][runner]. | Cloud is the normal application mode; only the local runner sets `INNGEST_DEV`. Require and validate Cloud keys at startup; never silently send development traffic to Cloud. |
| Deterministic fixtures | Explicit [code/timing rules][code-rules] and [shared-service contract][shared-contract]. | Seed fixture behavior, record actual calls/effects, keep fixture interfaces stable and run without paid provider keys. Use runtime configuration to shorten demo waits. |
| Scenario acceptance | Explicit [SPEC scenario contract][scenario-contract], implemented in [check runner][checks]. | One scenario definition powers demos and tests. Assert run outcomes, effect counts and relevant outputs/order; compilation alone cannot establish completion. |
| One aggregate gate | Observed [CI][ci] runs frozen installation and `pnpm check`; [check runner][checks] includes typechecking, Biome and real local workflow scenarios. | Preserve one aggregate local/CI command. Add Postgres, import-boundary and browser tiers where needed; expose smaller commands for iteration without weakening the aggregate gate. |
| Scenario lifecycle | Explicit [SPEC lifecycle][scenario-contract] and observed check cleanup. | Create an isolated fixture namespace, run until a bounded deadline, inspect evidence and tear down test processes. Cancel residual test runs. Never clear another visitor's or a shared production ledger. |
| Visible proof | Explicit [ledger-wall specification][wall]. | The desk displays current state, actions, trace/effect evidence and a clear outcome. Its verdict is computed from stored facts and assertions. |
| UI/runtime shape | Observed [shared Express runtime][serve] and [studio][studio]. | Express plus HTML/CSS and a small browser module; local Serve and Cloud Connect modes. Introduce a UI framework only after a concrete maintenance need is demonstrated. |
| Fast demonstration | Explicit [timing guidance][timing]: viewer scenarios finish within a minute, ideally much faster. | Target a sub-minute guided flow with short real durable waits; keep arbitrary human think time separate in measurements. |
| Documentation and change reporting | Explicit [build-log rules][build-log] and [SPEC phase gates][phase-gates]. | Keep setup, scenario behavior, phase outcomes and API differences synchronized with code. Add a concise build log entry for each completed slice and report which gates passed or failed. |
| Licensing | [MIT license][license] with Inngest copyright. | Retain applicable copyright/permission notices for copied or substantially reused code and assets. Attribute the course in the public README. |

## Explicit adaptations

These are proposed agreements for our application, not changes to the teaching repository.

| Upstream constraint or shortcut | Adaptation and reason |
|---|---|
| Separate package, before-version and starter for each day; lesson imports restricted to Inngest and the shared package. | Keep one coherent application with internal modules and named scenarios. Twelve teaching packages do not correspond to twelve deployment or business boundaries. |
| Small classroom dependency whitelist, including Zod only for Day 12. | Retain dependency restraint. Extend runtime validation to public inputs, add a Postgres driver for transactional invariants, and a browser test tool for the public journey. Record each addition's purpose and pin it. |
| Shared fake services and test/reset routes. | Keep deterministic test adapters. Production business state uses Postgres; administrative resets remain test-only, and public visitors can only create a new application in their own session. |
| Dev Server launched using `inngest-cli@latest`. | Pin a tested CLI version. The lockfile cannot otherwise reproduce the server used by scenario tests. |
| Batch example uses a larger classroom batch. | Configure at or below the deployed account's limit. Current docs list five on the Free plan; verify this in Cloud before making the demo depend on it. |
| Course phases, one phase per session, specific Notion synchronization and teaching-story screens. | Use our P0–P6 slices and local versioned documentation. Preserve reviewable phase gates and contract-change records. Do not copy lesson bookkeeping or write to the upstream Notion workspace. |
| Spec leaves the contest deployment template undecided. | Select an always-running Node host plus managed Postgres in P0; the course does not establish a hosting standard for us. |

The production-oriented changes above add obligations: transaction tests, ownership checks, a working relay, migrations and deployment recovery. They should be implemented as small slices rather than an extensibility framework.

## Verification caveats that affect implementation

- [Day 12][day12] uses beta scoring APIs and says the local Dev Server lacks experiment-result display. Its SPEC reports a Connect-gateway check rather than a live Cloud verification. Our Cloud smoke test must establish actual scoring and presentation behavior in the chosen account.
- The course's fixed fixture identifiers are safe only within its controlled scenarios. Public application and signature identifiers must be unique and scoped; an event may resume multiple matching waits.
- Persistent step results do not make a database or model side effect atomic with its acknowledgement. Our receipt/transaction contract covers the local effect; uncertain external billing remains uncertain.
- Scoring APIs, flow controls and account limits can change. P0 records the tested versions and any differences from this pinned baseline.

[package]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/package.json
[workspace]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/pnpm-workspace.yaml
[tsconfig]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/tsconfig.base.json
[lock]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/pnpm-lock.yaml
[biome]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/biome.json
[claude]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/CLAUDE.md
[sdk-rules]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/CLAUDE.md#L17-L30
[code-rules]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/CLAUDE.md#L32-L45
[day1]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/days/01-survive-failure/README.md#L43-L46
[runner]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/scripts/lib.ts#L73-L94
[shared-contract]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/SPEC.md#L146-L216
[scenario-contract]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/SPEC.md#L273-L321
[checks]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/scripts/check.ts#L210-L350
[ci]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/.github/workflows/ci.yml#L19-L25
[wall]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/SPEC.md#L218-L255
[serve]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/packages/shared/src/serve.ts#L1-L43
[studio]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/studio/README.md#L27-L41
[timing]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/CLAUDE.md#L63-L69
[build-log]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/CLAUDE.md#L47-L61
[phase-gates]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/SPEC.md#L777-L819
[license]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/LICENSE#L1-L13
[day12]: https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/days/12-measure-what-works/README.md

## P3 implementation notes

The pinned upstream course revision and toolchain remain unchanged. Named native functions implement departments, consultant invocation, stamp concurrency/priority, permit throttle, inquiry debounce and dossier batching. Batch controls stay separate from incompatible priority/debounce/cancellation settings. Stable v1 functions and step IDs remain registered alongside v2; migration 0003 is additive. Private hooks and persisted short-deadline fixtures support repeatable demonstrations without exposing runtime tuning or event publication through HTTP.

The installed SDK's native invoke envelope adds `_inngest` metadata. Strict business parsing explicitly removes that metadata instead of accepting arbitrary extra business fields. Explicit retry counts avoid relying on SDK default drift. Local queue scenarios use the pinned CLI's observed queue states and execution intervals; they do not infer scheduling from event acceptance or assert absolute FIFO. See [P3 evidence](../p3-evidence.md) and [decision 0005](../decisions/0005-p3-departments.md). The Agent Evals demonstration is still the explicit P4/Cloud dependency, so P3 does not claim twelve completed contest primitives.

## P4 implementation notes

The course pin and toolchain remain unchanged. Two versioned fixture prompts use native `group.experiment` with a persisted fixed selection. Follow-up scorers use `client.score.experiment` inside `step.run`, with the original run ID and returned experiment reference loaded from Postgres. Immediate schema/conciseness and later visitor clarity scores have immutable natural keys and atomic outbox intent. These are local API/attribution assertions, not a Cloud-quality comparison.

The installed SDK 4.26.1 accepts run-scoped experiment scores and rejects `stepId` for that API. Its experiment reference contains the experiment name and variant but not the run ID; those are persisted together. Two metadata writes are not remotely atomic or exactly-once, so ambiguous acknowledgements retry identical values. The [pinned Day 12 README](https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/days/12-measure-what-works/README.md) documents Dev Server limitations around deferred scores. Our observed run-list/trace discrepancy is recorded in [P4 evidence](../p4-evidence.md); Cloud remains an explicit gate.

## P5 implementation notes

The course pin, native workflow functions, step IDs and toolchain remain unchanged. The static desk uses native forms and text-only rendering without adding a UI framework. Shared versioned definitions power `demo:desk` and the aggregate browser gate, with deadlines, local evidence and owned cleanup. A coherent private read projection and additive indexes support the desk without moving business authority into the browser. The pre-publication evidence DTO change is recorded in [decision 0007](../decisions/0007-p5-playable-desk.md).

Configuration and application observations remain separate from scenario verification. The UI lists twelve primitive demonstrations but never labels all twelve verified by one successful application; Cloud and live-model claims remain deferred. [P5 evidence](../p5-evidence.md) records the local browser and concurrent-visitor measurements. This local extension does not alter the upstream scenario rules or imply contest-release readiness.

## P6 local release notes

The course pin and dependency/toolchain versions remain unchanged. Production preparation uses native `connect` with the installed SDK 4.26.1 interface: signing keys belong to the Inngest client, `appVersion` carries the source SHA, and `handleShutdownSignals: []` leaves coordinated draining to the application. The local default remains Express Serve; an explicit local Connect rehearsal exercises the same function registry without Cloud credentials. Pinned upstream instructions and the [current Connect reference](https://www.inngest.com/docs/durable-execution/deploying-functions/connect) inform configuration; they are not Cloud execution evidence.

Unlike the course studio's key-presence mode inference, the release entrypoint requires explicit Cloud mode, verified database TLS and canonical HTTPS origin; it rejects ambient endpoint/dev/branch overrides. This is a deliberate credentials and environment boundary. No new workflow abstraction or UI framework is introduced.

Packaging uses [a frozen offline production install](../decisions/0011-frozen-package.md) with the pnpm store of dependency links inside the movable app. A copied-package test checks every dependency symlink. The Docker context includes the complete TypeScript build configuration and excludes local evidence/secrets. Original-code publication licensing remains undecided; the upstream MIT notice is retained. Container build and public contest eligibility/acceptance remain unverified. See [operations](../operations.md) and [submission draft](../submission.md).
