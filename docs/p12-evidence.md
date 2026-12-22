# P12 — Local release preparation

The candidate builds on the [local packaging decision](decisions/0008-p6-local-release.md). The default journey and workflow definitions are unchanged. The package now carries the original MIT license alongside Inngest’s notice. The standalone regression compares both files against the checkout and requires their hashes in the manifest. The container probe verifies both entries in the final image.

The [operations guide](operations.md) describes the checks. The [submission draft](submission.md) omits participant details. Generated evidence and release records stay outside Git. A local pass cannot verify Cloud score attribution, managed database recovery, public access or submission.

## Preflight

The frozen offline installation and pinned Chromium setup succeeded. Publication requires a separate decision about Git identity and history. No remote, host, Cloud credentials or live model calls are needed for the local workflow.

## Uninterrupted verification on 22 December 2026

**Local gate passed on `S22`.** One clean `pnpm check` completed in 15 minutes 11 seconds. The 202 Node tests included every original test by name and a new database isolation regression. All 11 compatibility scenarios passed. No test was skipped, cancelled or marked as pending.

| Check | Result |
|---|---|
| Departments | All 19 passed in 268.94 seconds, including the overall-expiry join, queue contention and in-flight upgrade. The suite retained its 600-second limit. |
| Two-action journey | Passed with worker and browser restart in 59.34 seconds. A separate unbundled run on a fresh database passed in 62.97 seconds. Times include test setup and teardown. |
| Evidence | Each application completed with a recorded signature and 12 distinct exercised primitives, each linked to at least one run. Neither record had pending or truncated evidence. |
| Concurrency | All five simultaneous visitors reached the tick in 51.79–51.81 seconds and saw complete proof in 54.35–54.37 seconds. |
| Release | Local Connect completed and drained. Database recovery, HTTP checks and all three standalone package tests passed. Recomputed all 194 hashes from a clean fixture manifest. A second package build produced an identical manifest. |
| Container | Three checks passed against a clean Git archive of the same revision. The Linux arm64 image ran as a non-root user, verified 194 entries and rejected incomplete startup configuration. |

### Startup investigation

A reduced probe reproduced the health timeout twice without Chromium or a visitor. On a successful 13.88-second cold start, module loading consumed 13.03 seconds, migrations took 0.63 seconds and the health check followed listener startup by about 0.20 seconds. On the same host, creating a temporary PostgreSQL cluster and initializing the probe ledger took up to 36.48 seconds in the recorded diagnostic run. Database setup occurred before the app health timer.

Sharing a disposable cluster across the integration suites reduced setup work. The probe still timed out with the full SDK loaded from separate files. The [local runtime decision](decisions/0001-p0-local-runtime.md#local-worker-startup) explains how the runner now prepares the probe and desk once per invocation while retaining fresh processes, isolated schemas and native Inngest execution. The release package stays unbundled. All health, scenario and suite deadlines are unchanged.

The original health probe also passed unbundled at the end of the run. Startup including registration took 1.57 seconds and two process restarts took 0.32 seconds each. Host load fell during verification, so these results cannot quantify the speedup attributable to the code alone. The local run exceeded the CI job’s 15-minute budget by 11 seconds. CI was not run. The separate Cloud and publication checks remain open.

## Earlier attempts

- `S34` reached the last package test. Loading the worker delayed an invalid configuration error beyond five seconds. The revised entrypoint validates configuration first. The regression retains the five-second bound and requires exit code 1 and a redacted diagnostic.
- `S19` passed the package and container checks, but the department suite timed out after 16 of 19 cases. The restart journey reached the signature screen with 8/12 observations. Those results remain separate from the successful run above.
- `S18` and `S02` still missed the probe health deadline. The final candidate includes the Serve dependencies in the local build and loads Connect only when selected.

Packing still warns about three deprecated transitive dependencies and a missing development TypeScript compiler link. Compilation happens before packaging. The isolated runtime and image checks passed without that executable.
