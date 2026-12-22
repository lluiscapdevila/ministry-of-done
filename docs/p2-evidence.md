# P2 local evidence

Date: 2026-12-01. Baseline: `S52` (verified P1). Scope: the durable local vertical slice. No remote, push, publication, deployment, Cloud execution or live model call is authorized or performed.

## Reproducibility

Implementation `S16` passed frozen installation and the complete aggregate gate from a fresh Git archive. The pinned Chromium installation was checked, and the compiled worker ran against newly isolated PostgreSQL and Dev Server processes. All 66 named tests/scenarios passed with zero skips; the separate Cloud gate remains deferred. The follow-up commit only records this verification. Local evidence is retained in `.local/p2-verified-S16/` and `.local/p2-fresh-check.log`.

## Implemented behavior

The browser requests one application, three deterministic assessments are recorded, the visitor signs, a native durable sleep enforces reflection, and a guarded transaction completes the application. The checkbox is a projection of stored `completed` state. Reload uses the same opaque cookie and rereads Postgres. Receipt retries survive response loss, including at the new-command rate limit.

An additive migration preserves existing P1 receipts/outbox IDs and adds credential hashes, shared admission, delivery attempts/leases, redrive history and bounded recovery progress. Inngest carries execution; Postgres carries authority. See [decision 0004](decisions/0004-p2-durable-desk.md) for budgets, interfaces and recovery operations.

## Acceptance evidence

| Contract | Observed assertion |
|---|---|
| Working desk | Real Chromium requests, reloads while waiting, signs, sees completion and reloads the same completed application. Three reports, one launch effect and one completion effect are stored. |
| Worker restart | Harness kills only the application process after the first assessment commits but before the SDK step acknowledgement. The same Dev Server and Postgres survive. The runner executes the compiled worker, with the same three-attempt budget and a five-second retry interval. Restart produces three distinct reports, one records receipt and one completion. |
| Early/missed signature | The workflow pauses after reading `awaiting_signature` but before listener registration. HTTP stores the signature and the relay obtains real event acceptance before release. The event may still match if asynchronous delivery finishes after registration; acceptance is not proof of signal consumption. A separate application-scoped fixture makes signature publication unavailable, verifies an actual null timeout, and proves the next fresh read completes from the stored signature. |
| Lost publication acknowledgement | A private hook throws after real SDK event acceptance and before DB acknowledgement. The original outbox ID is sent again; history shows unconfirmed then accepted. Local business effects remain single. |
| Native sleep and cancellation | Trace captures `wait-for-reflection-deadline-0` with `stepOp=SLEEP`, `status=WAITING`. Withdrawal commits while reflecting; the original run becomes cancelled and completion count stays zero. Wrong policy/workflow-version signals cannot cancel a valid run. |
| Early scheduler wake | The aggregate run exposed `not_due` before the database reflection timestamp. A focused regression records that early receipt, then proves a later observation completes once while the original rejection receipt remains unchanged. |
| Exhausted execution retries | Three actual failed assessment attempts (initial attempt plus two retries) invoke `onFailure`, recording one guarded `workflow_failed` effect and no completion. |
| Two relays / leases | Independent pools claim disjoint batches. A one-connection pool proves publishing holds no transaction. Stale tokens cannot acknowledge or fail a reclaimed lease. Expiry cleanup skips locked messages before touching history. |
| Delivery operations | Three unconfirmed claims block delivery; health exposes it. The actual operator CLI redrives the original ID, preserves attempt counts and records a redrive audit. |
| Bounded recovery | Pending/blocked delivery prevents replacement launch events. Five stalled recovery generations are emitted; the next blocks. A late healthy worker clears the indicator without resetting the budget. A missed overall deadline expires exactly once without a workflow worker. |
| Session isolation | Secure/HttpOnly/Strict cookie verified in Chromium; `document.cookie` cannot read it. Foreign reads and writes return 404, missing credentials 401, unsafe origins 403, unknown/extra body fields 400, oversized bodies 413; worker mutation routes are absent. Credential storage contains hashes and expiry is enforced. |
| Shared admission | Concurrent requests through independent pools enforce twenty globally active applications and two per owner. Cookie churn cannot bypass session-issuance or global command budgets. Receipt replay bypasses new-command admission without consuming another token. |

## Verification tiers

The aggregate `pnpm check` includes:

- 13 unit/contract tests, including the expanded **72-case** state/action matrix and all terminal/failure combinations.
- 20 retained P1 real-Postgres integration tests.
- 11 retained P0 real Dev Server compatibility scenarios.
- 11 new P2 real-Postgres delivery/session/admission/recovery tests.
- 11 new P2 real Dev Server/Chromium scenarios, with trace and stored-effect assertions.
- Strict TypeScript builds, Biome and import-boundary checks.

Each runner creates its own schema/processes and cleans them up. The desk suite writes `desk-evidence.json`, `reflection-sleep.json` and `completed-desk.png` under its ignored `.local/<run>/` directory. They contain local fixture evidence, not publication artifacts or live-model results. The scenario and browser code share the versioned standard desk definition; private failure cases remain local test fixtures.

Independent reviews identified and led to fixes for expiry lock inversion, stale recovery readiness, missing operator redrive and admission before receipt replay. The parent assessed the changes and ran integration checks. Native trace inspection caught a test-query error; the full gate then exposed the real early-wake bug. A later restart run showed that one-second retries exhausted before the worker returned; the compiled-worker/five-second local retry envelope retains the attempt bound. An accepted event can still be matched after registration while asynchronous ingestion finishes, so missed-signal fallback is verified separately with an application-scoped transport fault. Failed runs were not treated as passing gates.

## Limits

This completes the P2 local slice, not all twelve contest demonstrations. Separate departments, fan-out/join signaling and the remaining primitive scenarios are P3; clerk output/evaluation/provider budgets are P4; the polished accessible evidence desk and five-session performance target are P5. No live model quality is measured.

The worker-restart scenario retains the same Dev Server process and database. Dev Server persistence across its own restart, Cloud retry/cancellation behavior, production HTTPS/proxy security, remote CI execution and deployment rollback remain unverified. Only the pinned Chromium engine is tested. Local dev intentionally removes its temporary database on shutdown; it is not production retention.

The [scorecard](engineering-scorecard.md) uses the unchanged rubric and distinguishes local architectural evidence from production readiness.
