# 0010 — Separate release identity, readiness and score attribution

Accepted for P13 local preparation on 22 December 2026. Extends [the packaging decision](0008-p6-local-release.md).

A worker could previously report a deployment revision supplied by the environment even if the package contained different code. The packaged server and offline preflight now require that revision to match the fixture manifest before starting a worker. A known dirty checkout is rejected. An archive records an unknown dirty state, so its build still needs an independently verified source revision. A matching manifest cannot authenticate its own provenance.

Preflight also requires closed intake. The runtime rejects migration credentials and local test settings. Migration, database verification and web startup remain separate operations. The two read-only probes must report the same expected revision. Readiness covers worker state, backlog and the expected intake mode. It cannot establish that the registered functions can finish a case.

For one completed fixture application, compare the pre-feedback and post-feedback dossiers against an independently observed score set. The sole evaluation run in each dossier must be the same, with the same explanation, variant and objective scores. A deferred clarity score belongs to that original explanation run. The local rehearsal uses SDK metadata sent to the Dev Server. A real verification requires the operator to inspect Inngest Cloud. The offline comparator cannot establish where an observation came from.

No command provisions infrastructure or publishes an app. Only the explicit deployment probe sends requests to a supplied origin. The operator keeps private evidence outside Git.
