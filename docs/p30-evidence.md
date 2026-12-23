# P27–P30 · PostgreSQL disconnect recovery

Local comparison of `68940a9` and `dd43bd4`. The latter includes the earlier local engineering review. [ADR 0020](decisions/0020-database-disconnects.md) records the decision. [Operations](operations.md#investigate-a-disconnect) covers the failure signals.

## Reproduction and fault tests

On Node 22.23.5 and pg 8.23.1 a loopback proxy cut the connection between statements and during a query. The earlier hosted source, exercised locally, exited with status 1 from an unhandled client error in both cases. The patched probe rejected both transactions and the following transaction succeeded in each process. The reproduction establishes how an unexpected disconnect could crash the service. It cannot explain what caused the original disconnect.

The [release tests](../tests/release-postgres.integration.ts) use a [loopback proxy](../tests/postgres-faults.ts) and disposable PostgreSQL state. They remain part of the aggregate gate.

| Injection | Required observation |
| --- | --- |
| Repeated errors on one lease | One diagnostic for the lease, the original error preserved and no broken client returned for reuse. Twelve subsequent checkouts keep one listener per active or idle client. |
| TCP loss during work | No partial session write. The failed client leaves the pool, no checkout remains queued and the next transaction works. |
| Lost rollback reply | Report the failed rollback and propagate the original operation error. |
| Lost completion COMMIT reply | The first attempt rejects once. An independent read already sees the certificate. Replay with the original effect identity returns the same receipt, one completion audit entry and one matching v2 outbox intent. |
| Idle disconnect, then connection failure | HTTP liveness stays 200. Two readiness checks return 503. Reopening the link restores readiness without a restart. Consecutive checkout failures produce one acquisition warning. |

[Lifecycle tests](../tests/release.test.ts) exercise resolved and rejected terminal worker closures, intentional drain and failed cleanup. [Package tests](../tests/release-package.integration.ts) check that invalid configuration exits with a safe phase and no supplied secret. Diagnostic assertions compare fixed fields, never raw exception text.

## Local verification

Verified on the clean application and test commit `dd43bd42a7a9e9cc7399b6a34bf7f9a4f595b63b` on 23 December 2026. Documentation followed separately.

- `pnpm check` passed 221 tests with zero failures, cancellations or skips, plus all eleven compatibility scenarios. The gate included Biome, type checking, import boundaries, browser workflows, local Connect, dump/restore and the offline release package.
- The two-action journey recovered after worker and browser restart with 12/12 proofs across 17 distinct runs and no pending evidence. One prompt visitor saw the tick at 49.56 s and all proofs at 51.71 s. Five concurrent visitors saw the tick at 47.71–48.54 s and all proofs at 50.33–50.65 s. These are individual local samples.
- `pnpm check:cloud:local` passed one additional fixture journey. Immediate scores and a deferred rating of 4/5 mapped to the original run.
- `pnpm check:container` on Linux ARM64 and `pnpm check:render` on Linux AMD64 passed three checks each. Both images validated configuration, isolated package execution and rejection of missing configuration. The AMD64 check also verified SDK routing. Neither image was uploaded.
- No hosted services or model providers were exercised. Logs and raw evidence stay outside version control.

## Engineering assessment

Scores use the previous incident assessment for the bounded fixture demo. They are judgments on a ten-point scale. Measurements use the [repository complexity proxy](../scripts/complexity.ts) on Git archives of both revisions. Physical lines include blanks and comments.

| Dimension | Before | After | Evidence and remaining limit |
| --- | ---: | ---: | --- |
| Code complexity and manageability | 8 | 8 | Runtime lines 8,214 → 8,277 across the same 82 files. Transaction complexity 4 → 10, runtime maximum 15, scripts maximum 14. No function above 15 in the measured groups. |
| Overall architecture | 8 | 9 | One adapter owns the client lease. The domain, workflow identities, schema and public API are unchanged. HTTP and worker still share a process. |
| Software engineering standards | 8 | 9 | Real TCP loss and durable state assertions in the regular gate. Test lines 6,520 → 6,758. Managed infrastructure remains untested on this candidate. |
| Agentic AI engineering standards | 7 | 7 | Fixture-based attribution remains the evaluation boundary. No new model-quality evidence. |
| Operational resilience | 6 | 8 | Local process survival, safe replay and readiness recovery verified. A sustained outage can still block work. |
| Observability | 6 | 8 | Fixed phase labels and a recovery event make triage possible. No provider-level cause or hosted alert validation. |

## Release and rollback after approval

1. Confirm the full candidate diff, including the earlier local review. Record the current hosted revision, previous image and readiness privately. Confirm a recoverable backup, healthy worker and no unresolved backlog. Rebuild and verify the exact SHA selected for release if it changes.
2. Follow the [rollout order](operations.md#database-roles-and-additive-rollout) with intake closed. No migration or pool-size change is needed for this patch. Verify revision, readiness, worker registration and existing work before reopening intake.
3. With separate approval for hosted traffic, run one fixture journey, verify all twelve proofs, a single certificate and normal backlog clearance. Watch for recurring disconnects, unexpected exits or prolonged readiness failures. Never inject faults into the hosted database.
4. For a regression, close intake, preserve diagnostic timestamps, return to the last compatible image and recheck worker and delivery health. Preserve database state and receipt identities. The old image can still exit on a lost lease. Investigate recurring infrastructure failures independently.
