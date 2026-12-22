# P0 compatibility evidence

Historical P0 report. The subsequent domain/transaction increment is recorded in [P1 evidence](p1-evidence.md).

2026-12-01. Scope: local workbench, toolchain and disposable workflow probes. Full P0 closure still requires the deferred Cloud gate. P1 business persistence, public session security and the finished demo have not been implemented.

## Verified locally

| Check | Evidence and limit |
|---|---|
| Toolchain | Node 22.23.5, pnpm 9.15.0, TypeScript 7.0.2, Biome 2.6.3, Inngest 4.26.1, CLI 1.53.0 and PostgreSQL 16.8. Exact package resolutions are in `pnpm-lock.yaml`. |
| Aggregate gate | Biome, strict composite builds, import boundaries, seven contract tests and eleven real Dev Server/Postgres scenarios. |
| Reproducibility | A fresh archive of implementation commit `S51` passed `pnpm install --frozen-lockfile` and the complete `pnpm check`, without copying installed dependencies or generated output. |
| Local lifecycle | The workbench health/page and Dev Server registration returned HTTP 200. A real `pnpm dev` Ctrl+C check confirmed all three service ports closed and the owned temporary Postgres directory was removed. The workbench was then restarted. |
| Memoization | A transient operation executes three times; the preceding durable effect and final effect each occur once. This does not claim atomicity between a business database commit and an SDK acknowledgement. |
| Child retries | The invoked consultant succeeds on its third attempt. A separate exhausted case records three child attempts and a failed parent, without multiplying the child's budget. |
| Permanent rejection | One rejection, failed run, no completion or unexpected effects. |
| Signature timing | An already stored signal proceeds; a signal injected into the read/listen gap is recovered from Postgres after an observed null wait result. |
| Bounded wait | Three null one-second waits terminate with a timeout outcome and no completion. Product approval windows are a later application contract. |
| Cancellation | A reflection-stage cancellation produces a cancelled Dev Server run with no completion effect. Database completion/withdrawal races remain P1/P2 tests. |
| Flow controls | Distinct archive and prioritized/throttled/concurrency-limited stamp functions register. Two report events produce one archive batch. Batch membership is checked without assuming arrival order. Full fairness, priority and throttle timing tests remain P3 work. |
| Experiment compatibility | Both fixed fixture variants execute, return their expected variant identity, and accept a local score step. No claim is made about persisted Cloud scores or statistical superiority. |
| Harness correctness | One overall deadline, exact effect counts, isolated namespaces, failed-start and retryable-cleanup regressions, and JSON evidence marked passed/failed. Temporary database state is removed after checks. |

Raw per-run evidence is written to `.local/p0_*/results.json` and is intentionally untracked. The tracked report describes the observed contracts without embedding private logs or machine-specific run IDs.

## Compatibility findings resolved

1. Indexed current documentation did not match the pinned retry API; the implementation uses the installed integer retry option.
2. Score middleware initially exposed an unexported SDK type through inferred declarations. Explicit public return types fixed declaration emit while retaining project references.
3. TypeScript 7 no longer exports the old compiler parser API at the default entry point. The boundary check uses a pinned development-only parser.
4. Fresh dependency resolution selected an OpenTelemetry API outside tracing peers' supported range. The documented 1.9.0 override is within Inngest's declared range and removed the peer mismatch.
5. Real batching changed event order. The scenario now asserts exact batch membership, which is the intended contract.
6. Independent review identified deadline accumulation, incomplete effect-count assertions, failed-start cleanup and non-retryable cleanup. The implementation and focused regressions address these findings; the narrow re-review found no blocker.
7. A real Ctrl+C check exposed early termination during the `tsx` CLI's signal forwarding. Scripts now use `node --import tsx`, and the service runner retains signal handlers through cleanup and deduplicates interrupts. The repeated lifecycle check confirmed complete shutdown.

## Deferred and unverified

- Inngest Cloud Connect authentication, account-specific limits, experiment dashboards and immediate/deferred score attribution. `pnpm check:cloud` exits 2 without a network call.
- Live LLM behavior and spending controls: fixture mode has a zero model budget; a real provider is not configured.
- GitHub Actions execution, deployment hosting, public access and challenge submission. The workflow file is prepared but no remote exists.
- Retention enforcement, business idempotency/outbox/terminal-state races, multi-user access and all twelve product scenarios. Their contracts remain in the accepted plan for P1 onward.

## Reproduce

Follow the pinned-tool bootstrap in the [README](../README.md), then run `pnpm check`. A successful local gate reports Cloud as deferred. A skipped or failed Cloud gate must not be relabeled as a completed release check.
