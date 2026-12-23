# Engineering review after the Operations Room

Compared `ef16f8a` with local candidate `8c63ed3`. Both use one deployable application, seven migrations and the same dependency graph.

**Keep the modular monolith.** The most valuable design choice is that a completed file, a delivered event and a demonstrated workflow primitive are three separately verifiable facts. A visitor can finish the game after a lost wake-up. The Ministry must still withhold the wait badge when the original event never arrived. A single “done” flag would lose that distinction.

## Findings and changes

| Priority | What could go wrong | What changed and where to verify it |
| --- | --- | --- |
| High | When writing a retry failed, the relay could return while a sibling was still publishing. Shutdown could close the pool too early. | [The relay](../../packages/ministry/src/adapters/outbox-relay.ts) waits for every claimed item, then surfaces the first rejected result. [The regression](../../tests/delivery.integration.ts) reproduced the early return and checks the sibling's committed acknowledgement. Publication remains at least once. |
| High | A delayed v1 or standard v2 failure could close the file after recovery had started a successor. | [All failure callbacks](../../packages/ministry/src/workflows/work.ts) supply the triggering receipt. [The application lock](../../packages/ministry/src/application/commands.ts) protects the comparison and write. The existing failure names stay stable. [Database tests](../../tests/departments-postgres.integration.ts) cover stale, current, repeated and conflicting triggers and exact replay of the old payload. |
| Medium | Every stamp, permit or archive check read all seven diagnostic datasets. Report polling also reread its application. | [Journey checkpoints](../../packages/ministry/src/workflows/journey-flow.ts) read [specific facts](../../packages/ministry/src/adapters/postgres/workflow-ledger.ts), reuse the report snapshot and require the intended desk to have started. The full history remains available to probes. Transaction settings share one parameterized call. |
| Medium | A late response could delete another tab's retry. A transient reconnect notice could survive a successful poll. A queued dialog close could steal a new keyboard selection. | [The client](../../packages/ministry/src/ui/client.ts) checks command ownership before clearing storage and keeps read notices separate. [Navigation](../../packages/ministry/src/ui/navigation.ts) gives the browser a visible opener. [Guided desk](../../scripts/p5/game.ts) and [polling](../../scripts/p5/recovery.ts) exercise these races. One shared storage slot still cannot retain two simultaneous unconfirmed commands. |
| Medium | An incremental build could ship deleted modules. Manifest failure could discard the last usable package. | [The packer](../../scripts/release-pack.ts) copies outputs for existing source files and finishes the manifest in staging. An isolated archive with two seeded orphans produced 182 compiled files and 196 manifest entries. A deliberately invalid revision left the prior package intact. Directory removal and rename are still separate operations. |

## Where each responsibility belongs

A static scan of relative TypeScript imports and re-exports, including type edges, found no cycle among the 91 application modules. The five entry points reached 87. The remaining four define clerk, department, desk and journey scenarios imported by scripts and tests. All three TypeScript projects passed additional unused-local and unused-parameter checks. This accounts for files, without claiming that every exported symbol is necessary.

| Area under `packages/ministry/src` | Purpose and constraint |
| --- | --- |
| [domain](../../packages/ministry/src/domain) | Own transitions, deadlines and department policy. Keep the explicit exhaustive switch. Its branches correspond to real actions that are easy to audit together. |
| [application](../../packages/ministry/src/application) | Coordinate visitor commands, worker effects, explanation budgets and feedback. Keep replay before admission and preserve the session then application lock order. |
| [adapters](../../packages/ministry/src/adapters) and [migrations](../../migrations) | Authenticate visitors, enforce durable uniqueness, project owner-only dossiers and recover stalled work. The certificate comes from the canonical completion receipt. Shared session resolution leaves authorization inside the queries. |
| [workflows](../../packages/ministry/src/workflows) | Own orchestration, event validation and native step identities. The default journey and compatibility functions share mechanics, while their replay histories remain distinct. Retire a version only after checking outstanding runs and retained replay requirements. |
| [ui](../../packages/ministry/src/ui) | Present arrival, signature, completion, replay, alternative cases and the Operations Room. Selecting a room now updates the inspector without replaying motion or rebuilding the proof panel. The same receipt rows drive the detailed list and inspector. |
| [runtime](../../packages/ministry/src/runtime) and entry points | Compose dependencies and handle readiness, drain, local Serve, Cloud Connect and operator commands. Keep credentials and network mode outside domain code. |
| [testing](../../packages/ministry/src/testing), [scripts](../../scripts) and [tests](../../tests) | Share scenario definitions and exercise faults against real local services. Boundary and complexity checks now share one traversal. Scenario setup, browser assertions and deadlines account for much of the tooling size. |

## Measurements

| Measure | Before | After |
| --- | ---: | ---: |
| Runtime TypeScript lines, excluding `src/testing` | 8,226 | 8,214 |
| Desk CSS lines | 2,628 | 2,612 |
| All application TypeScript including probes | 9,074 | 9,062 |
| Scripts TypeScript lines | 4,396 | 4,430 |
| Tests TypeScript lines | 6,431 | 6,520 |
| All tracked TypeScript lines | 19,901 | 20,012 |
| Runtime functions | 752 | 760 |
| Runtime branch points | 1,086 | 1,065 |
| Runtime functions scoring at least 10 | 28 | 26 |
| Runtime functions scoring 15 | 4 | 1 |
| Maximum runtime complexity | 15 | 15 |
| Tooling branch points / maximum | 353 / 14 | 358 / 14 |

Physical lines include comments and blanks. Branch points sum each function's score minus its starting point using [the existing proxy](../../scripts/complexity.ts), which skips nested function bodies when measuring the parent. The two traversals gave identical baseline summaries. No function exceeded 15 in either revision. Submission went from 15 to 11, refresh from 15 to 13 and database configuration from 15 to 12. Most new lines exercise regressions. The small runtime reduction understates the reduction in database work.

For a queued default file in an isolated PostgreSQL database, the [query counter](../../tests/query-counts.ts) measured both revisions against the same rows. Session resolution plus dossier projection fell from **19 to 15** client calls, including transaction control. Both returned the same dossier apart from capture time. Stamp progress fell from **12 to 4** calls, including a drop from **7 to 1** data statements. These are counts for specific reads. End-to-end latency includes the intentional waits and scheduler behavior.

## Remaining work in priority order

1. **Make fixture headroom visible before wider use.** [The fixture cap](../../packages/ministry/src/application/clerk-contracts.ts) is 100 calls per database namespace across all files and attempts. Completion can still succeed after exhaustion, but the evaluation proof requires two acknowledged objective scores. Report remaining calls in operator status, keep the budget intact and agree on its lifetime before increasing traffic. Hosted headroom is unknown.
2. **Measure queue reliability across repeated concurrent runs.** Priority evidence requires actual order and overlap. The timing probe now reports the missing proof summary and queue lead. Separate an unexpected scheduling order from incomplete timing evidence before changing the workflow. Preserve strict proof requirements.
3. **Plan for retained history.** [Clerk cleanup](../../packages/ministry/src/adapters/postgres/clerks.ts) runs every two seconds. A local PostgreSQL 16 experiment copied the table definition into a temporary table, inserted settled failed rows with attribution plus one overdue pending row and ran both explanation updates under `EXPLAIN (ANALYZE, BUFFERS)` with rollback. At 100 settled rows each scan touched three local buffers with or without candidate indexes. At 10,000, each sequential scan discarded 10,000 rows and touched 205 buffers. Partial deadline indexes for pending and unattributed rows reduced each to two buffers in this synthetic distribution. Check retained volume and selectivity on representative data before adding a migration. No production table or index was changed.
4. **Keep the UI easy to change.** The browser client still coordinates storage, identity, commands and polling. If another cross-tab feature is needed, define a per-command persistence contract first. Keep native controls and the existing desktop, mobile, keyboard and reduced-motion checks. Avoid introducing a framework for six rooms and twelve cards.

## Verification

The clean candidate passed `pnpm check` with 217 tests, zero failures and zero skips. The full local run included PostgreSQL, the Inngest Dev Server, Chromium, local Connect, restore and the standalone package. The default journey survived worker and browser restart, recorded a single completion and proved all twelve primitives across 17 distinct cited runs. The visual suite checked queue order, skipped polls, reduced motion and celebration. An initial keyboard change failed the menu return test. Focusing a visible opener before opening the dialog corrected it without extending the deadline.

One prompt visitor saw the tick after 47.4 seconds and all twelve proofs after 49.5 seconds. All five concurrent visitors had their own certificate and all twelve proofs after 52.7–53.3 seconds. These timings describe one local sample.

The separate `pnpm check:cloud:local` rehearsal tied both objective scores and a 4/5 visitor rating to the original run. The two local image gates, `pnpm check:container` and `pnpm check:render`, each passed three checks on Linux ARM64 and AMD64 respectively. Both verified 196 manifest entries. The standalone package and the deliberately contaminated incremental build produced identical file hashes. No push, hosted check, deployment or live model call was performed.

## Engineering scores

These are judgments for a bounded workflow demonstration. A score of 9 requires demonstrated recovery and independently verifiable evidence. A 10 would require stronger operational evidence under sustained load.

| Dimension | Before | After | Evidence and limit |
| --- | ---: | ---: | --- |
| Code complexity and manageability | 7/10 | 8/10 | Less repeated read, navigation and policy logic. Browser coordination and the large stylesheet remain the main maintenance costs. |
| Overall architecture | 8/10 | 9/10 | Failure fencing is consistent across versions and workers drain claimed work. Retained history and the global admission lock still constrain scaling. |
| Software engineering standards | 8/10 | 9/10 | New regressions cover real database and browser boundaries, plus release contents. Local verification cannot establish hosted reliability. |
| Agentic AI engineering standards | 7/10 | 7/10 | The clerk has no approval authority, validated outputs, bounded attempts and attributed scoring. The deterministic fixture provides no evidence of live model quality or semantic accuracy. |
