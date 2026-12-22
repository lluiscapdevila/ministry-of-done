# P4 — Clerk explanations and evaluation evidence

Status: local implementation verified, 2026-12-01. Cloud original-run/variant aggregation and live-model quality remain deferred. Baseline: P3 `S11` (runtime `S37`). All work stays local.

## Behavior and boundaries

A separate `clerk-explanation-v1` function consumes v2 completion notifications. Application v1/v2 histories and completion policy remain intact. Migration 0004 adds immutable explanation context, run/variant attribution, call reservations, feedback and score intents. Successful output is strict bounded text, rendered with `textContent`. Clerks cannot select tools, sign, approve, reject or complete an application.

The first run owns an explanation. Its completed facts, mode and versioned prompt assignment are persisted before generation. A duplicate event under another run cannot steal that attribution. A successful result committed before worker termination is reused on restart without another call. Calls run outside transactions and reserve a shared fixture budget first: two attempts per explanation, one-second timeout, five-second lease, sixty-second explanation deadline and 100 fixture calls per namespace. The live boundary refuses all calls; nonzero or unknown maximum cost is rejected. No token budget, pricing integration or real provider billing has been validated.

Feedback authorizes the cookie session and locks the application. Same-command retries return the original receipt. Equivalent new commands reference the same rating, produce a distinct replay audit entry and do not enqueue another score. Conflicting ratings fail. Feedback, audit/receipt and score intent commit atomically. Feedback does not change application state/version. Missing feedback has no numeric score.

The scorer reads its original run, native experiment reference, metric and immutable value from storage. `score.experiment` performs two SDK metadata writes, so remote exactly-once/atomic delivery is not claimed. A lost acknowledgement can cause another identical write; the database retains one score intent. Native retries and a deadline sweep expose exhausted or aged uncertainty. Unknown acknowledgement does not mean the score was absent remotely. Exhausted attribution/delivery remains visible for diagnosis; automated repair after that budget is not implemented. An explanation workflow that never creates its row becomes visibly unavailable after the deadline rather than showing indefinite progress.

## Evidence tiers

- Unit contracts reject wrong shapes, excessive text and authority fields; both fixture prompt versions are exercised.
- Real PostgreSQL covers migration compatibility; immutable attribution; concurrent same/equivalent/conflicting feedback; cross-session rejection; command namespace conflicts; replay at exhausted admission; rollback on outbox failure; shared budget contention across sessions; lease expiry and stale writes; disabled live/unknown-price calls; bounded transient, permanent, invalid-output and timeout behavior; attribution/score uncertainty and reserved-call closure.
- Six shared versioned Dev Server/browser scenarios cover repeated experiments, failure isolation, worker restart after successful generation, lost score acknowledgement, exhausted attribution/delivery, and browser feedback retry across reload. Browser assertions cover plain-text injection, fixture labels, missing feedback, ownership and forbidden client-supplied run attribution.
- `clerk-experiment` repeats each variant three times, captures original SDK run/reference and checks wire targets for immediate schema/conciseness and later clarity scores. Counts are deterministic fixture samples, not statistical evidence of prompt superiority. The JSON report states that no live-quality conclusion follows.

## Reviewed findings and upstream limitation

Review identified a ready-but-unattributed half-state and duplicate feedback audit wording. The implementation now persists attribution failure, separates replay audit entries, exposes unconfirmed score delivery and closes interrupted reserved attempts as uncertain without refunding their consumed budget. Focused database and native exhaustion scenarios exercise those fixes.

The pinned CLI 1.53.0 sometimes lists scored experiment runs as `RUNNING` after completion. Focused inspection observed a native `COMPLETED` trace and completed preparation, experiment, generation and attribution steps; cancellation reported an already-ended run. The harness asserts native traces, stores raw run-list status beside them, and confirms a terminal trace before accepting a cancellation error. The pinned upstream [Day 12 lesson](https://github.com/inngest/12-days-of-workflows/blob/636d9b5114cc48c9c83d5949df39b573b96c672c/days/12-measure-what-works/README.md) describes related local scoring display limitations. The precise server defect is not established by this investigation.

## Deferred gates

Cloud must show both immediate and later scores against the original run and variant, including comparison/display behavior. `pnpm check:cloud` deliberately exits 2 and makes no Cloud call. Live provider selection, spending policy, actual model quality and billing reconciliation remain unconfigured. Remote CI, public hosting, publication and P5/P6 are outside this local result.

## Committed-source verification

Core implementation `S36` passed frozen installation and the complete `pnpm check` gate from a fresh Git archive in **502.2 seconds**: **119 named tests/scenarios**, zero skips, plus Biome, strict types and inward import boundaries. Totals: 16 unit/contract tests; 20 P1, 11 P2, 10 P3 and 15 P4 PostgreSQL tests; 11 P0, 11 P2, 19 P3 and 6 P4 workflow/browser scenarios. PostgreSQL, the actual pinned Dev Server and Chromium were used.

Visual inspection then found that a persisted 5/5 rating appeared alongside a disabled dropdown reset to 3 after reload. Follow-up `S12` restores the displayed value and adds the browser assertion. That commit separately passed a fresh frozen install, types, Biome, boundaries and the full clerk browser feedback/reload scenario in **33.7 seconds**. Its only other change raises the prepared CI job timeout from 10 to 15 minutes for the larger suite; remote execution is still unverified. The aggregate result belongs to `S36`; the narrowly scoped follow-up has the separate validation above, rather than a second full aggregate run.

Retained local evidence: `.local/p4-verified-S36/`, `.local/p4-fresh-check.log`, `.local/p4-verification.json`, `.local/p4-ui-verified-S12/`, `.local/p4-ui-fresh-check.log` and `.local/p4-ui-verification.json`. The temporary checkouts and their owned databases/processes were removed. The independent final review found no remaining substantive issue. The parent inspected the browser screenshot and assessed the review findings.

Rubric v1: complexity **9→9**, architecture **10→10**, software standards **9→9**, agentic AI readiness **3→8**. See the [scorecard](engineering-scorecard.md) for individual criteria and limits. Runtime max remains 15 with no runtime function above 15. No remote, push, publication, deployment, Cloud workflow or live model call was made.
