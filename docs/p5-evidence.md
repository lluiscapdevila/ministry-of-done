# P5 — Playable desk and evidence

Status: local implementation verified from a fresh committed archive, 2026-12-01. Baseline `S31`. All work stays local.

## Behavior and authority

The guided desk follows apply → review → sign → reflect → done, using native forms, visible focus, status text and plain-text clerk output. Desktop and mobile layouts retain the paper/green Ministry identity. The completed dossier includes department stamps, the receipt timeline, a printable certificate and a collapsible twelve-primitive evidence panel. The checkbox remains a projection of stored application state.

One short PostgreSQL `REPEATABLE READ READ ONLY` transaction authorizes the owner and projects application, reports, stamp receipts, bounded timeline, delivery counts, clerk state and certificate. The response exposes no session identity, credential, digest, arbitrary observation payload, raw run ID or private workflow metadata. Migration 0005 adds indexes for application-scoped archive/outbox reads; it preserves canonical data and can be replayed. Existing v1/v2 functions, step IDs and business policies are unchanged.

A certificate requires completed state, all required approved reports, a stored signature, and the unique accepted completion audit receipt matching the application revision and terminal timestamp. It is derived on read, with a stable receipt ID. Pending/closed unsuccessful applications cannot receive one; completed state with missing proof exposes an unavailable certificate. Printing excludes controls and unrelated diagnostics.

The pre-publication `/api/applications/:id/evidence` endpoint now returns a `schemaVersion: 1` dossier DTO; the earlier raw workflow-record shape is intentionally replaced. Snapshot, clerk and command endpoints remain compatible. The timeline returns the latest 50 receipts in deterministic chronological order and explicitly reports truncation; older entries remain stored but this UI has no pagination.

The evidence panel distinguishes configured code, this application's stored observations and separate verification commands. Counts do not establish native scheduling, durability, cancellation or all twelve contest primitives. The current scenario is identified; Cloud verification and live-model quality stay deferred.

## Failure and interaction checks

Polling is serialized and fenced against changes of application or command generation. Intake stays disabled until a saved file has loaded; a failed initial read cannot permit a duplicate application. An unconfirmed command preserves its ID across retry/reload, while a definite admission rejection clears retry state. Saved retry data is runtime-validated against exact paths and payloads before fetch. Session loss clears private panels. Controls are not replaced on polling updates, and unchanged live status text is not rewritten.

Eight real PostgreSQL checks cover certificate authority/stability, private projections, a concurrent completion during an open snapshot, write rejection and pooled-connection reset, bounded tied-timestamp ordering, missing completion proof, withdrawn state, and P4→P5 index migration/replay. Two unit contracts cover safe retry reconstruction and malformed/foreign/internal commands.

Three shared versioned Chromium scenarios exercise keyboard completion, held startup reads, reload, cross-session evidence/certificate access, session loss, late reads, known admission rejection, corrupt retry storage, actual withdrawal during reflection, responsive layout, reduced motion and print output. Five visitors run concurrently in isolated browser contexts; each must obtain its own certificate and ready attributed fixture clerk in under 60 seconds. JSON records per-visitor duration, approval reaction time, start offset and runtime environment. These local runs do not establish production capacity, browser-matrix support or full WCAG conformance.

## Review and validation

Independent review prompted restoration gating, definite-429 handling, application-leading indexes and regression checks. Parent review keeps the pre-publication DTO change explicit and adds a same-version feedback/late-error regression so version monotonicity alone cannot mask a broken generation fence. The initial focused gate passed 8 PostgreSQL + 3 browser scenarios, and all 18 unit contracts and import boundaries passed. The same-version late-error regression passed both the focused guided scenario and the committed-source aggregate below. Independent final review found no remaining material findings; the parent assessed those findings and ran validation.

Desktop 1360px and mobile 390px screenshots were visually inspected. The guided run also renders a certificate PDF under print media. Evidence remains in ignored `.local/`; no screenshot, logs or credentials are committed. Temporary service namespaces are owned and removed by the harness. P6 hosting/submission, remote CI, Inngest Cloud attribution and live-provider evaluation remain outside this phase.

## Committed-source verification and concurrent target

Implementation `S24` passed a fresh Git archive, frozen install, pinned Chromium installation and the complete `pnpm check` in **547.9 seconds**. All **132 named tests/scenarios** passed with **zero skips**, plus Biome, strict types and inward import boundaries. Totals: 18 unit/contract tests; 20 P1, 11 P2, 10 P3, 15 P4 and 8 P5 PostgreSQL tests; 11 P0, 11 P2, 19 P3, 6 P4 and 3 P5 workflow/browser scenarios.

Five independent browser sessions started within 1 ms of one another in the same isolated service namespace. Duration starts immediately before clicking request and ends when the UI shows both the certificate and an attributed ready fixture clerk. Approval reaction is separately measured from the enabled signature observation to its HTTP acknowledgement; it remains included in the total.

| Visitor | Request → certificate + ready clerk | Automated approval reaction |
|---|---:|---:|
| 1 | 11.870 s | 50 ms |
| 2 | 11.868 s | 51 ms |
| 3 | 11.861 s | 51 ms |
| 4 | 11.861 s | 51 ms |
| 5 | 11.861 s | 51 ms |

All five are below the accepted **60-second** target and the roughly 30-second aspiration. Environment: macOS on ARM64, Node 22.23.5, pnpm 9.15.0, PostgreSQL 16.8, SDK 4.26.1, CLI 1.53.0, Playwright 1.65.1 and Chromium 159.0.8154.6 (pinned revision 1255). This is one local concurrent measurement with prompt automated approval, not a production load benchmark or a human completion-time study.

Retained local evidence: `.local/p5-verified-S24/`, `.local/p5-fresh-check.log`, `.local/p5-verification.json`, `.local/p5-baseline-metrics.json` and `.local/p5-after-metrics.json`. The temporary verification checkout and its owned services/databases were removed. The separate local preview was also stopped; `pnpm dev` starts a new isolated desk when needed. A rendered one-page A4 certificate was visually inspected in addition to the desktop/mobile screenshots.

Rubric v1 is unchanged: complexity **9→9**, architecture **10→10**, software standards **9→9**, agentic AI readiness **8→8**. Runtime maximum remains 15 with zero functions above 15. The [scorecard](engineering-scorecard.md) records the criterion-level reasoning. No remote, push, publication, deployment, Cloud workflow or live model call was made.
