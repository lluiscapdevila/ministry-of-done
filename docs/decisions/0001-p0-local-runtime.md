# 0001 P0 local runtime and verification

Status: accepted for P0, 2026-12-01.

The architecture uses one Node process, Postgres and Inngest. The user authorized local development and commits while withholding publication and pushing. P0 therefore runs an Express workbench, a pinned Dev Server and a disposable Postgres ledger on loopback interfaces. It does not implement the checkbox's P1 state model.

Use Node 22.23.5, pnpm 9.15.0, TypeScript 7.0.2, Inngest 4.26.1 and CLI 1.53.0. These exact packages were installed and tested. Keep the upstream ES2022/NodeNext, strict typing, project references and Biome 2.6.3 baseline. Node typings match the selected Node 22 runtime. The host's global Node and pnpm installations are unchanged.

The runner owns its app/CLI process groups and either starts a temporary local Postgres cluster or creates a unique schema in an explicitly supplied loopback test database. It cleans up only those resources. PostgreSQL 16.8 is the tested local server and the prepared CI service version. Logs and raw evidence stay in ignored `.local/` directories.

Inngest Cloud Connect authentication, account limits and experiment analytics are deferred. The Cloud check exits nonzero with that status and makes no network call. The regular local check reports the deferred gate separately. This changes neither the contest requirements nor the eventual release gate.

The production hosting boundary is an always-running Node deployment with managed Postgres. Provider selection and provisioning remain deferred until publication is authorized. No remote or deployment configuration with credentials exists.

## Compatibility adaptations

- The exact SDK uses integer retry counts. Current indexed documentation showed a different object syntax; installed types and local execution determine this baseline.
- Explicit public return types around the score-enabled client and function list avoid a private `ScoreStepTool` declaration leak. Composite declaration builds remain enabled; no typecheck exclusion was needed.
- TypeScript 7's default export no longer exposes the old compiler AST API. A pinned Babel parser powers the import-boundary check; it is development tooling only.
- Pin `@opentelemetry/api` to 1.9.0 within the SDK's declared range. A fresh resolution selected 1.10.0, incompatible with the installed tracing packages' peer ranges. The override removes that peer mismatch and passes the local probes.
- Use Node's built-in test runner for small contract tests, plus the course-style real workflow runner. This avoids an additional test framework.
- The CI workflow has read-only repository permission and no starter-branch update or push step. The upstream starter publication mechanism belongs to its course-generation workflow.

Sources: [pinned course](https://github.com/inngest/12-days-of-workflows/tree/636d9b5114cc48c9c83d5949df39b573b96c672c), [exact SDK tag](https://github.com/inngest/inngest-js/tree/0d767ee2430a3eaaefa10feb961049ab84f82903), and the installed package declarations/CLI help. See [P0 evidence](../p0-evidence.md) for what actually ran.

## P12 follow-up — aggregate database lifetime

The aggregate local runner now matches CI by sharing one disposable loopback PostgreSQL cluster across the integration suites. Repeated cluster initialization was expensive under load and unrelated to the behavior under test. Each harness still owns random schemas and its own app and Dev Server processes. Closing one harness must remove only its schemas and preserve its sibling's receipts and probe counters. The aggregate runner closes the cluster in a `finally` block. An explicitly supplied test database remains caller-owned. Standalone commands keep the original lifecycle.

The app health, scenario and suite deadlines are unchanged. Shared storage infrastructure reduces repeated setup work. It cannot guarantee that dependency imports finish before the health deadline on a saturated host.

### Local worker startup

A timed desktop boot spent 13.03 seconds loading modules before migrations and took 13.88 seconds to reach health. Reusing the database alone still produced a 15-second health timeout in the probe.

After TypeScript compilation, `pnpm check` builds the two local entrypoints once in a unique ignored directory. esbuild is pinned to the existing lockfile version as a direct development dependency. It combines local code and dependencies to reduce file reads. The local build includes the pinned SDK’s Serve implementation. Connect loads only in Connect mode and remains external because it locates its worker thread relative to the installed package. The path module stays beside the compiled assets. The runner removes its build on normal or failed completion.

Each scenario starts fresh processes and polls the same health and registration endpoints. Restarts reuse only the executable files. They still reconstruct state from PostgreSQL and Inngest. The compatibility runner also checks that the workbench HTML loads. Standalone commands and release packaging keep the ordinary unbundled modules. The isolated package and container tests exercise that separate artifact.
