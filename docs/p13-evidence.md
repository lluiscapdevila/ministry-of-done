# P13 — Private Cloud verification

**[Cloud verification passed on the fixed build](#production-rerun-on-22-december-2026). All 12 primitives and three scores were verified.** We tested a local worker against Inngest Production with a fixture clerk. No model was called and no code was published. [Render in Frankfurt](operations.md#render-configuration) remains deferred. Follow the [operator procedure](operations.md#p13--private-cloud-verification) and [decision 0010](decisions/0010-cloud-verification.md) for hosted checks.

## Reproduce the local checks

Use the [pinned toolchain](operations.md#reproduce-the-local-release) on a clean checkout. The rehearsal starts disposable local services, uses a fixture clerk and saves private evidence in the directory printed by the test. The additional scenario runs separately from the aggregate suite. Both image checks need a local Docker engine with a Unix socket. The Render check also requires Linux AMD64 execution support.

```sh
pnpm check
pnpm check:cloud:local
pnpm check:container
pnpm check:render
```

Set `DIR` to the directory printed after `Local rehearsal evidence` by `pnpm check:cloud:local`. The following comparison reads local files only. In this rehearsal, `observed.json` comes from metadata requests accepted by the local Dev Server.

```sh
pnpm check:cloud compare "$DIR/before.json" "$DIR/after.json" "$DIR/observed.json"
```

## Initial rehearsal on 22 December 2026

Tested revision `S39` with Node 22.23.5, pnpm 9.15.0, PostgreSQL 16.8 and fixture mode.

| Area | Observed locally |
|---|---|
| Baseline | Offline frozen install, Biome, TypeScript, import boundaries and 72 unit tests passed. |
| Release | All nine release integration tests passed. Local Connect completed and drained. The HTTP probe accepted a ready worker and rejected a drain. All 196 package hashes matched. |
| Preflight | The isolated package rejected revision drift, dirty source, migration credentials in the worker and prematurely open intake. The missing-config regression retained its five-second bound and checked redaction. |
| Database | An additional disposable loopback TLS rehearsal used a temporary certificate and two non-superuser roles. The packaged migrator applied 0001–0007. The runtime role checked all receipts but could neither create a table nor change checksums. Missing trust and a mismatched hostname both failed. The temporary cluster and keys were removed. |
| Attribution | The local journey reached 12/12. For `formal-v1`, the SDK sent `schema-valid = 1`, `concise = 0` and deferred `clarity = 0.75` (4/5) to the same original explanation run. Substituting another run ID failed. |

## Baseline verification on 22 December 2026

**All local gates passed on clean revision `S44`.** The frozen offline install and pinned Chromium setup succeeded. One uninterrupted `pnpm check` ran in 15 minutes 18 seconds with unchanged assertions and deadlines.

| Check | Result |
|---|---|
| Aggregate | Biome, TypeScript, import boundaries, 208 Node tests and all 11 compatibility scenarios passed. The test names include all 202 from [P12](p12-evidence.md) plus six new cases. Zero skips, cancellations or pending tests. |
| Journey | The two-action case passed in 62.11 seconds including worker and browser restarts. The signed, completed record contained 12 distinct primitives with run IDs and no pending or truncated evidence. |
| Concurrent visitors | All five reached the tick in 52.17–53.61 seconds and saw complete proof in 54.74–55.89 seconds. |
| Release | All nine release tests passed, including local Connect, restore and packaged startup. Recomputed all 196 standalone file hashes. |
| Separate rehearsals | Repeated the TLS and role checks above. The local Dev Server rehearsal matched both immediate scores and the deferred 0.75 clarity score to the original `formal-v1` run. A substituted run ID failed comparison with a redacted diagnostic. |
| Docker | Built a local image from a clean Git archive on Docker 29.5.2 for Linux ARM64. Image configuration, isolated non-root package and unconfigured startup checks passed. |

In additional network-disabled, read-only runs, all 196 image file hashes matched the standalone manifest. With synthetic settings and closed intake, `node dist/manage.js preflight` accepted the matching revision and reported `cloudVerified: false`. A different revision returned exit code 1 without leaking the settings.

The baseline aggregate took 18 seconds longer than the hosted CI job's 15-minute budget on this machine. Packaging warned about three deprecated transitive dependencies and an unavailable development `tsc` link. Compilation succeeded before packaging and both isolated runtimes passed without the compiler.

## CI and packaging follow-up on 22 December 2026

**Verified `S45` twice locally.** Both runs used `CI=true pnpm check` on the same Mac with cached dependencies, a disposable PostgreSQL cluster and the pinned Chromium headless shell. The measurements below exclude setup. Hosted Linux checkout, dependency installation and runner load can change the total job time. Hosted CI was not run.

| Measure | P13 baseline | First run | Repeat |
|---|---:|---:|---:|
| Aggregate elapsed | 15m 18s | 11m 08s | 11m 02s |
| Margin against 15 minutes | −18s | 3m 52s | 3m 58s |
| Node tests / compatibility scenarios | 208 / 11 | 208 / 11 | 208 / 11 |
| Skipped, cancelled or pending | 0 | 0 | 0 |
| Restart journey with recorded run IDs | 12/12 | 12/12 | 12/12 |

The two runs averaged 11m 05s, 27.6% below the earlier local run. Both retained the exact baseline test and scenario names. [Bounded concurrency](decisions/0012-bounded-workflow-checks.md) overlaps real waits while keeping the timing suite isolated. The test tree shrank by 20 lines including the shared lifecycle and two additional package assertions. No case, deadline or assertion was removed. In a disposable schedule check, an injected failure on either side prevented the journey stage and both sides settled before database cleanup.

The [frozen packer](decisions/0011-frozen-package.md) produced identical manifests in both runs. The lockfile was the only changed file among the 196 hashes compared with P13. The package checks now compare it with the checkout and detect a nested compiler dependency. The local package went from 147 to 119 MiB on disk. Neither the local nor Docker build emitted pnpm warnings. Two deprecated libraries remain in the dependency graph. The separate Inngest deprecation notice for [the signature recovery race](design/default-journey.md) remains visible during tests.

Docker 29.5.2 reported 93,362,219 bytes for the Linux ARM64 image, down from 102,947,935 bytes. All three image checks passed. The image matched all 196 standalone hashes and accepted only the correct revision in the offline preflight comparison. The separate TLS and role rehearsal passed. The local attribution rehearsal matched `plain-v1` with both objective scores at 1 and clarity at 0.75. Substituting another run ID failed.

## Render preparation on 22 December 2026

Verified `S40` locally using [decision 0013](decisions/0013-render-release.md). The following results use fixture clerks and synthetic provider settings.

| Check | Observed result |
|---|---|
| Full local gate | `CI=true pnpm check` took 11m 01s excluding setup. All 209 tests and 11 compatibility scenarios passed. All previous cases remained, with one additional Render database test and no skips or cancellations. |
| Browser | The two-action journey took 61.49 seconds including worker and browser restarts. All 12 primitives had recorded run IDs. Five concurrent visitors saw complete proof in 53.77–55.64 seconds. |
| Database | Applied all seven migrations over TLS on loopback PostgreSQL with synthetic Render DNS names. The runtime role could read the receipts but could neither change checksums nor execute DDL. Both roles rejected host mismatches. An untrusted certificate and an incorrect certificate hostname failed. |
| Routing | The packaged preflight accepted image metadata and a matching `main` commit. It rejected previews, a conflicting commit, forbidden branch variables and missing identity. The real SDK client reported no inferred branch in the isolated container. |
| Image | Docker 29.5.2 built a Linux AMD64 image from a clean archive. The Linux AMD64 image ran under emulation on an ARM64 Mac. All three checks passed and all 196 hashes matched the standalone package. Separate network-disabled preflights accepted the exact revision with intake closed and rejected revision drift without disclosing settings. |
| Local attribution | The original `formal-v1` run matched all three scores (schema-valid 1, concise 0, clarity 0.75). The text exceeded the 160-character concision threshold. A substituted run ID failed with a redacted diagnostic. |

The registry digest and Cloud verification remain outstanding. Rebuild for a different source revision.

Two earlier aggregate runs exposed test setup issues. On `S30`, copying the isolated package exceeded 60 seconds under load. macOS now requests a copy-on-write clone with a regular copy fallback. On `S08`, the keyboard test failed to open the certificate after closing How it works. The test now verifies that focus has returned to the expected control before continuing. Both focused checks and the final full gate passed with the original deadlines and assertions.

## Local worker with Inngest Cloud on 22 December 2026

The operator connected a local fixture worker to Inngest Production over Connect. HTTPS and a restricted PostgreSQL role over TLS stayed on loopback. Three successive worker instances authenticated, became ready and drained cleanly on SIGTERM. Intake was closed for the first two and open for one synthetic application on the third. The operator supplied keys privately for that session.

**First Cloud run on `S40` — 6/12.** Concurrency, priority, throttle, debounce, batching and the signature wait had evidence. Legal's invoke timed out after 25 seconds. The consultant took about 61 seconds to finish two scripted failures and one success. The parent exhausted its report checks. Recovery requested another review and obtained a signature. The original parent's failure handler then failed the signed application about 2.6 seconds before reflection was due to end. The shutdown followed that failure. No certificate or rating was issued.

[Decision 0014](decisions/0014-journey-recovery.md) requests a three-second retry delay for each scripted failure and checks the triggering receipt under the application lock. Both regression tests failed on the previous behavior and passed with the fix. A failure from the current trigger still takes effect. The retry count, invoke deadline and single-run proof requirements are unchanged.

**Local verification on `S06`.** The full `CI=true pnpm check` gate took 10m 59s. All 211 tests and 11 compatibility scenarios passed without skips or cancellations. The browser and worker restart journey recorded 12/12 in 56.14 seconds. The private preflight verified all 196 packaged files, seven migrations, the restricted role and loopback HTTPS.

A separate rehearsal used the packaged worker with a local Dev Server and a 30-second default retry interval. Polls observed the two consultant transitions about 3.1 seconds apart each. The journey recorded 12/12, acknowledged two objective scores and accepted a third score after one 4/5 fixture rating. Intake closed and all four local instances drained. This rehearsal used synthetic keys and provides no Cloud attribution evidence.

## Production rerun on 22 December 2026

**One synthetic journey passed on `S06`.** The local Connect worker used the verified fixture package and Inngest Production. One request, one signature and one completion were recorded. The checkbox was ticked 66.411 seconds after the request. All three reports arrived within 12.781 seconds without recovery. The parent completed in about 75 seconds including the evidence checks.

The evidence was complete before feedback and unchanged afterwards. All 17 distinct run IDs referenced by the twelve proofs matched the Cloud Runs view. Fifteen completed. The redundant completion failed with `NonRetriableError: already_completed` and the reminder was canceled, both as intended.

| Primitive | Observed on this case |
|---|---|
| Durable steps | One consultation registration was reused across three assessments. |
| Invoke and retries | The consultant succeeded on attempt three in about six seconds, within Legal's 25-second window. |
| Concurrency | Three intervals sharing one desk key did not overlap. A separate desk progressed. |
| Priority | The minister went ahead of the routine request after the occupied desk became available. |
| Throttle | Permit starts were 3.06 and 3.10 seconds apart. |
| Debounce | Five inquiries produced one reply to the fifth. |
| Batching | One archive invocation received all three reports. |
| Fail fast | One attempt rejected the redundant completion permanently. |
| Wait for event | The matching signature event resumed the native wait. |
| Sleep and cancellation | Reflection resumed and the reminder was canceled. |
| Fan-out | Records, Compliance and Legal each assessed the request. |
| Evaluations | The original explanation run showed both objective scores and the deferred rating. |

The original `clerk-explanation-v1` run's metadata showed experiment `clerk-v1` and variant `plain-v1`. Its Scores tab showed `schema-valid = 1` and `concise = 1` before feedback. After one 4/5 fixture rating the same run showed `clarity = 0.75` with both earlier values unchanged. All three delivery runs completed. The offline `pnpm check:cloud compare` matched the dashboard transcription against both dossiers. Run IDs and raw observations remain private.

Four successive workers passed readiness with intake closed, closed, open and closed. All drained on SIGTERM. A separate failed callback in the dashboard reported `not_found`. Its application ID matched the first failed case, whose temporary database had been removed. Keep the database across worker restarts when testing recovery of outstanding work.

## What remains unverified

- Actual managed database grants, certificate chain, deployment identity and private ingress.
- Account limits under load, hosted worker replacement and recovery of in-flight work across deployments.
- Actual provider charges, active alerts, shutdown, publication and public acceptance.
