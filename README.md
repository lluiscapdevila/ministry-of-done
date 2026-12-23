# The Ministry of Done

**One checkbox. Six departments. Twelve Inngest primitives.**

You want to tick a box. Legal hires a consultant who disconnects twice. A minister cuts the stamp queue. Five inquiries get one reply. When the Ministry finally ticks the box, it tries to tick it again.

**[Play the Ministry of Done](https://ministry-of-done.onrender.com/)** · [Run locally](#run-locally) · [Follow the workflow](#follow-a-file-through-the-code) · [Inspect the hosted results](docs/hosted-journey.md)

![The pixel-art office and two stamp desks. The minister has jumped ahead of A2 while Compliance has already stamped B1.](docs/images/stamp-queue.png)

## Two things you have to do

1. Choose **Mark as done**. Follow the green **FILE HERE** sign as clerks pass the file from desk to desk. Tap a portrait for a bit of office gossip.
2. Choose **Sign approval** when the paper arrives. Your signature cancels a reminder. The Ministry observes a mandatory period of reflection before ticking the box.

Open **How it works** below the clerk dialogue to enter the **Operations Room**. The mint stage follows your file. Select a stage to inspect its primitives in turn, or pick any card to see its receipt and source links. Expand **Run IDs and verification** for the native run IDs and local command. If the signature becomes available while you’re reading, **Return to sign** takes you back to the form.

The tick can arrive before the last receipts. The counter shows how many primitives this file exercised. **Collect certificate** opens the printable receipt first. The clerk’s explanation and optional clarity rating are further down.

To return to the opening screen, choose **Play again** below **Collect certificate**. Print the certificate first if you want a copy. Your next click on **Mark as done** opens a new file.

**Earlier hosted run on Render with Inngest Cloud.** One signed-out browser journey exercised all 12 primitives across 17 distinct Cloud runs. The clerk’s explanation received both objective scores and a later clarity rating. The clerks use deterministic fixtures. No model key is required.

## Follow a file through the code

The [journey](packages/ministry/src/workflows/journey.ts) coordinates the departments. PostgreSQL owns the decision to tick the box. The [office map and dialogue](docs/decisions/0009-office-handoffs.md) follow recorded events, so the file will still be in the right place after a refresh.

| # | Primitive | What happens to your file | Code |
|---|---|---|---|
| 1 | Durable steps | The consultant registers once across three attempts. | [`step.run`](packages/ministry/src/workflows/journey-review.ts) |
| 2 | Fail fast | A second request to tick the same box fails permanently. | [`NonRetriableError`](packages/ministry/src/workflows/journey-controls.ts) |
| 3 | Invoke and retry | Legal waits for the consultant to succeed on the third attempt. | [`step.invoke`](packages/ministry/src/workflows/journey-review.ts) |
| 4 | Wait for an event | Only the matching signature releases your file. | [`step.waitForEvent`](packages/ministry/src/workflows/journey-approval.ts) |
| 5 | Sleep and cancel | Signing cancels the [reminder](packages/ministry/src/workflows/journey-controls.ts). Reflection still runs. | [`step.sleepUntil`](packages/ministry/src/workflows/journey-completion.ts) |
| 6 | Keyed concurrency | Records handles one ticket at a time while Compliance can stamp B1. | [`concurrency`](packages/ministry/src/workflows/journey-controls.ts) |
| 7 | Throttle | Permit starts are spaced three seconds apart. | [`throttle`](packages/ministry/src/workflows/journey-controls.ts) |
| 8 | Debounce | Five inquiries arrive in a burst. Only the last gets a reply. | [`debounce`](packages/ministry/src/workflows/journey-controls.ts) |
| 9 | Fan-out | Records, Compliance and Legal each receive a copy. | [`step.sendEvent`](packages/ministry/src/workflows/journey-flow.ts) |
| 10 | Priority | The minister gets a chance to overtake A2 while A1 occupies the desk. | [`priority.run`](packages/ministry/src/workflows/journey-controls.ts) |
| 11 | Batching | The archive files three reports in one invocation. | [`batchEvents`](packages/ministry/src/workflows/journey-controls.ts) |
| 12 | Agent Evals | Schema validity, brevity and optional clarity feedback belong to the same explanation. | [`group.experiment` and scoring](packages/ministry/src/workflows/clerks.ts) |

[Run receipts](packages/ministry/src/workflows/journey-observer.ts) feed the [proof checks](packages/ministry/src/adapters/journey-proof.ts). The [presentation model](packages/ministry/src/ui/journey-model.ts) chooses the dialogue and the [view](packages/ministry/src/ui/journey-view.ts) renders the latest paper. **Case file** contains reports, the timeline, inquiries, feedback and your printable certificate. **Other cases** includes five additional scenarios.

## Run locally

Use Node **22.23.5**, pnpm **9.15.0**, and PostgreSQL **16** (`initdb`, `pg_ctl`, `pg_config`, `pg_dump` and `pg_restore` on PATH). The verified server is 16.8. No Cloud or model credentials are required.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

If the pinned Node/pnpm versions are not already active, this bootstrap uses the pinned tools without changing global installations:

```sh
npm exec --yes --package=node@22.23.5 --package=pnpm@9.15.0 -- pnpm install --frozen-lockfile
npm exec --yes --package=node@22.23.5 --package=pnpm@9.15.0 -- pnpm dev
```

`pnpm dev` prints the desk and Inngest URLs. It starts isolated loopback services on available ports and creates a temporary database. Ctrl+C shuts down those services and removes that database. It does not start Docker or modify an existing Postgres cluster. Open the printed **localhost** desk URL so Chromium accepts the local Secure cookie. Set `PG_BINDIR` when Postgres binaries are outside PATH. Linux CI installs the headless shell and system dependencies with `pnpm exec playwright install --with-deps --only-shell chromium`.

`pnpm check` [builds the local workers once](docs/decisions/0001-p0-local-runtime.md#local-worker-startup) and starts one temporary PostgreSQL cluster for the integration suites and shuts it down on exit. The runner [overlaps two independent workflow groups](docs/decisions/0012-bounded-workflow-checks.md) and runs the timed journey separately. Each scenario keeps its own schemas and app processes. For CI or an existing disposable local test database, set `MINISTRY_TEST_DATABASE_URL` to a loopback Postgres URL. The runner creates and removes only its own random schema. Do not supply a production database. No `.env` file is loaded automatically.

## Verification

Run the full suite separately from the interactive desk.

```sh
pnpm exec playwright install chromium
pnpm check
```

`pnpm check` runs Biome, strict typechecking, import boundaries, unit/contracts and all local P0–P6 PostgreSQL, Dev Server, Connect, Chromium and standalone-package scenarios. The [desk evidence](docs/simplified-desk-evidence.md) records the current verification scope. It verifies worker-crash recovery, early signatures, lost event acknowledgements, original-command retry after browser reload, cancellation during a real durable sleep, version-scoped cancellation, guarded workflow failure and recovery from an early deadline observation.

Focused commands: `pnpm check:unit`, `pnpm check:postgres`, `pnpm check:scenarios` (P0), `pnpm check:delivery`, `pnpm check:desk`, `pnpm check:departments`, `pnpm check:clerks`, `pnpm check:playable`, `pnpm check:journey`, and `pnpm check:boundaries`. `pnpm metrics:complexity` reports the documented TypeScript branch-complexity proxy. The [retained-hotspot evidence](docs/p6-evidence.md#retained-hotspot-refactor) records the behavior-preserving refactor and the checker’s existing type-import coverage gap. Logs, trace evidence and a completed-desk screenshot are written under ignored `.local/` directories. Tests stop their app, Dev Server and database and remove owned schemas; evidence remains local.

The desk uses hashed anonymous credentials, an HttpOnly/Secure/SameSite cookie, same-origin commands and private snapshots. Database admission limits are shared across processes and sessions. Committed-command retries return their original receipt even when new-command capacity is exhausted. No browser route exposes workflow execution, fault injection, redrive or database reset.

Admission checks use indexed reads capped at their decision thresholds, under the same shared lock. Readiness reads exact outstanding-work counts without scanning sent history. Migration 0006 supplies the supporting indexes. `pnpm check:admission` exercises retained-history query plans, concurrent caps, expiry after lock waits, rollback and migration replay; see [the scalability evidence](docs/admission-scalability-evidence.md).

See [P5 evidence and limits](docs/p5-evidence.md), [P4 evidence and limits](docs/p4-evidence.md), [P3 evidence and limits](docs/p3-evidence.md), [P2 evidence](docs/p2-evidence.md), the [engineering scorecard](docs/engineering-scorecard.md), and the [delivery decision](docs/decisions/0004-p2-durable-desk.md). The desk remains deterministic fixture mode, with no live model calls. The [Cloud run](docs/p13-evidence.md#production-rerun-on-22-december-2026) verified original-run attribution and delayed scoring. Fixture results do not measure live model quality.

## Run a P3 demonstration

The demo command and CI use the same versioned definitions, assertions, isolated database and real Dev Server. Each case records its expected and observed outcomes, run IDs and traces under `.local/`, then removes its owned processes and database.

```sh
pnpm demo department-review
pnpm demo flaky-consultant
pnpm demo stamp-contention-and-minister
pnpm demo impatient-applicant
pnpm demo archive-dossier
pnpm demo --all
```

The browser offers six fixed application profiles under Other cases and an inquiry button in Case file. The default journey creates its own queue contention. Arbitrary queue jobs, worker crashes and shortened deadline fixtures remain local-runner controls; browser commands cannot supply them. See the [scenario catalogue](packages/ministry/src/testing/department-scenarios.ts) and [P3 decision](docs/decisions/0005-p3-departments.md).

## Run a P4 demonstration

```sh
pnpm demo:clerks clerk-experiment
pnpm demo:clerks clerk-browser-feedback
pnpm demo:clerks
```

The shared [clerk scenarios](packages/ministry/src/testing/clerk-scenarios.ts) exercise both variants three times, transient/permanent/invalid output failures, timeout uncertainty, worker restart, score acknowledgement loss, exhausted attribution/delivery and browser feedback retry. Each uses an isolated owned namespace. Objective scores describe schema validity and text length; visitor clarity feedback is separate and missing feedback stays missing. Fixture success does not measure live-model quality.

A completed v2 application receives one immutable explanation. Its variant, original run, facts and successful output survive retries. The clerk has no state-changing tools. A strict schema accepts text only, and the browser renders it as text. First clarity feedback wins; conflicting edits are rejected, and equivalent retries share one score intent. Live generation is disabled: only zero-cost fixtures are admitted, with two attempts per explanation, a one-second call timeout and a shared lifetime limit of 100 calls per local namespace. Restart and cookie churn do not reset it.

## Run a P5 demonstration

```sh
pnpm demo:desk guided-desk
pnpm demo:desk withdraw-and-reconnect
pnpm demo:desk five-visitors
pnpm demo:desk
```

The shared [desk scenarios](packages/ministry/src/testing/desk-scenarios.ts) exercise keyboard completion, reload, cancellation, stale reads, session isolation, reduced motion, mobile layout and print output. Five visitors run concurrently in separate browser contexts with automatic prompt approval; their request-to-certificate-and-clerk times, approval reaction times and environment are saved locally. This is a local fixture target, not a production capacity claim.

An expired session clears private state and old retries, then confirms a new session before enabling intake. Dossier reads remain serialized: active work polls every 500 ms after each response, settled files every 10 seconds, and hidden tabs pause. Commands and returning to the tab request a fresh read; outages use bounded backoff. Run `pnpm demo:desk session-recovery` and `pnpm demo:desk adaptive-polling` for the focused regressions; see [their agreement and evidence](docs/session-polling-evidence.md).

The browser reads one owner-scoped dossier snapshot. Its certificate requires the stored completion receipt, approved departments and signature; it is never generated by a browser timer. Only the latest 50 audit receipts are displayed, with explicit truncation. The evidence panel names the current application scenario and separate verification commands; saved effects alone do not prove all twelve primitives. The default journey adds bounded native execution receipts and explicit proof predicates; use `pnpm demo:journey` for its complete browser/native verification. The pre-publication `/evidence` response now uses a `schemaVersion: 1` dossier DTO; existing snapshot, clerk and command endpoints are unchanged. Migration 0005 adds indexes for application-scoped polling without changing business records.

Before you start, **12 primitives in this workflow** describes the catalog. In a default file, **How it works** counts only verified primitives. Missing receipts show as pending while evidence arrives, then unavailable. More than 800 execution observations withhold all badges. The latest scene, signature readiness and certificate remain independent of that limit. See [P7 evidence integrity](docs/p7-evidence.md).

## Prepare a release locally

```sh
pnpm check:release
```

Both `pnpm check` and `pnpm check:release` build and test the package. Run `pnpm release:pack` only for a standalone rebuild. The [local package](docs/decisions/0011-frozen-package.md) lives in ignored `.local/release-app`. Its production install uses the frozen lockfile offline. P6 adds verified-TLS configuration, native Connect, separate migration/runtime roles, intake pause, readiness and graceful shutdown. Local tests exercise Connect against the Dev Server, real dump/restore and the package outside the checkout. The Docker image has been built and smoke-tested locally on Linux ARM64. With a clean checkout and a running local Docker engine, `pnpm check:container` repeats the clean-archive build, non-root/read-only package checks and fail-closed startup check.

For Render, run `pnpm check:render` on a clean commit with a local Docker engine that can run Linux AMD64. It builds and tests the image locally and checks Inngest routing with synthetic metadata. See the [Render configuration](docs/operations.md#render-configuration) and [local verification results](docs/p13-evidence.md#render-preparation-on-22-december-2026).

Read the [operations guide](docs/operations.md), [P6 evidence](docs/p6-evidence.md), [submission draft](docs/submission.md) and [release decision](docs/decisions/0008-p6-local-release.md). Managed restore, hosted image digest verification and challenge submission remain open. No live model provider is configured.

## Local recovery

The relay retains blocked messages after three claim attempts. `/readyz` reports blocked/stalled delivery and exhausted recovery. The private `.local/<run>/runtime.json` manifest enables a local operator command while `pnpm dev` is running:

```sh
pnpm operator p0_<namespace-printed-in-the-log-path> status
pnpm operator p0_<namespace-printed-in-the-log-path> redrive <original-message-uuid>
```

Use the exact run namespace printed by `pnpm dev`. Restore the local event service before redriving. Redrive retains the message ID and attempt history and records an operator audit row; it does not reset an application. A periodic pass recovers stalled execution up to five times and expires overdue applications. It never works around blocked delivery by inventing a replacement event.

Clerk generation, attribution and score uncertainty are visible in the clerk panel. The score deadline is an unconfirmed-delivery marker, not proof the remote write failed. Exhausted attribution is retained for diagnosis; automated repair after retry exhaustion is not implemented. A new application is required for a new explanation; duplicate events cannot steal attribution. No automatic retry resets a model budget.

Run `pnpm check:cloud:local` for the [local attribution rehearsal](docs/p13-evidence.md). It exercises a fixture journey, a 4/5 feedback rating and the original run’s three scores using the local Dev Server. `pnpm check:cloud` without arguments exits **2** without making a request. The [private verification procedure](docs/operations.md#p13--private-cloud-verification) covers the explicit readiness probe and offline evidence comparison. The [Production results](docs/p13-evidence.md#production-rerun-on-22-december-2026) include a comparison with the original run’s Scores tab.

The [GitHub Actions workflow](.github/workflows/ci.yml) runs the local checks with read-only permissions. Both workspace packages are private to prevent npm publication.

## Design and provenance

This source snapshot includes the development records. In historical reports, labels such as `S01` distinguish private development snapshots. The labels are local references and have no chronological meaning. Original Git revisions and image IDs are retained privately. Use the commit you checked out for local builds.

- [Design index](docs/design/README.md), [default journey](docs/design/default-journey.md), [queue contract](docs/design/default-journey.md#p8-visual-queue) and [engineering instructions](AGENTS.md)
- [Three screens](docs/design/simplified-desk.md), [browser evidence](docs/default-journey-evidence.md) and [primitive audit](docs/illustrated-ministry-evidence.md)
- [Simplification review](docs/reviews/2026-12-01-simplification-review.md), [implementation](docs/reviews/2026-12-01-simplification-implementation.md) and [review results](docs/final-review.md)
- [Architectural agreements](docs/design/architecture-agreements.md)
- [P0–P6 implementation sequence](docs/design/implementation-plan.md)
- [Course standards and adaptations](docs/design/upstream-standards.md)
- [Runtime decision](docs/decisions/0001-p0-local-runtime.md) and [fixture/lifecycle policy](docs/decisions/0002-fixtures-and-retention.md)
- [P1 transaction decision](docs/decisions/0003-p1-transactional-commands.md), [P1 evidence](docs/p1-evidence.md) and [engineering scorecard](docs/engineering-scorecard.md)
- [Build log](BUILD_LOG.md), [MIT license](LICENSE) and [upstream MIT notice](THIRD_PARTY_NOTICES.md)

Based on Inngest's [12 Days of Workflows](https://github.com/inngest/12-days-of-workflows/tree/636d9b5114cc48c9c83d5949df39b573b96c672c). The code makes the native workflow primitives visible and keeps business state separate from the disposable compatibility probe ledger.
