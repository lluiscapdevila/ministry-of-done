# 0020 · Contain lost PostgreSQL connections at the transaction boundary

Accepted locally for P27–P30. Applies to the desk, Cloud runtime and management commands.

## Failure mode

A socket can close while a transaction is waiting for a query or between statements. The pinned pg-pool removes its idle error listener at checkout. An unhandled client error can then terminate the entire HTTP and worker process, even when the caller catches the rejected query. The [local reproduction](../p30-evidence.md) isolates the process failure. The reason for the original network interruption remains unknown.

## Decision

[The PostgreSQL adapter](../../packages/ministry/src/adapters/postgres/connection.ts) owns the listener for each lease. It records the first disconnect, rejects work that loses its connection before commit, detaches its listener and discards the failed client. Normal application and SQL errors still attempt rollback. A failed rollback discards the client and preserves the original error. Idle client errors remain the pool's responsibility.

Never replay a transaction inside the adapter. A missing COMMIT reply can mean the write succeeded. Use the same command or effect identity through the existing application boundary. Its receipt, audit record and outbox intent share one transaction. Outbound delivery remains at least once.

The process can serve healthy traffic again after a later transaction succeeds. A terminal Connect closure outside an intentional drain still requires a bounded shutdown and nonzero exit so a supervisor can replace the worker. No global exception handler, new service, migration, retry policy or timeout change is required.

## Consequences

The affected caller can still see an error. A recovery log describes one successful transaction. Readiness separately checks the worker and background jobs. The [runbook](../operations.md#investigate-a-disconnect) explains how to distinguish these signals. Keep the loopback failure tests in the release suite when upgrading pg or pg-pool.
