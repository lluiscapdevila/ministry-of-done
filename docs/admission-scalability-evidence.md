# Admission-query scalability evidence

Local scope, 2026-12-07. Baseline **`S20`**. Addresses the retained-history admission/readiness query issue from the repository review.

## Changes and preserved contracts

Application admission now counts at most 20 active applications globally, two active applications for the owner and 30 applications created within the last minute. Session issuance counts at most 60 recent sessions and 100 unexpired credentials. These are decision thresholds, not approximate public diagnostics. The same shared guard, session/application locking, transactional budgets, admission limits and receipt replay order remain in place. Rejected commands roll back their budget and persistence effects.

Time-range predicates use `statement_timestamp()` in the count statement after the guard is acquired. This gives the planner a stable range bound while keeping the sample fresh after lock contention; transaction-start time would incorrectly preserve an expired window. PostgreSQL's [function-volatility contract](https://www.postgresql.org/docs/16/xfunc-volatility.html) explains why a stable expression can supply an index range bound. Cookie resolution and business deadlines keep their existing database-clock behavior.

Readiness performs separate exact counts for blocked delivery, old pending/leased delivery and blocked recovery on active applications. Sent messages and terminal applications no longer require table-wide scans. Counts remain exact and original-ID redrive changes the same diagnostics as before.

Migration **0006-admission-indexes** adds five indexes: active applications by session, application creation time, session creation time, credential expiry and pending/leased outbox creation time. The existing delivery status index supports the blocked count. The migration changes no records or limits, replays safely and preserves existing credentials, commands and receipts. The package and container probe expect six migration files. Historical upgrade fixtures now select only versions before their declared baseline, so adding a newer migration cannot silently contaminate the old-schema test.

No cache, mutable admission counter, new dependency or retention/purge mechanism is introduced. Domain/workflow/UI behavior, all twelve primitives, command contracts and evaluation capabilities remain covered by the existing gate.

## Measured query work

The new versioned retained-history regression first failed against the original production queries because of sequential scans, then passed against the changed implementation. It captures the actual SQL and parameters from real admission/session/health calls and runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` against an isolated PostgreSQL **16.8** instance. It seeds 10,000 and then 100,000 terminal applications, expired credentials and sent deliveries, while current work stays small. Normal `VACUUM (ANALYZE)` is performed; no planner switches force index use.

Observed root-plan shared buffer accesses (**hits + reads**, not unique pages or physical disk reads):

| Retained records per history table | Query | Before | After |
|---:|---|---:|---:|
| 10,000 | Application admission | 401 | 7 |
| 10,000 | Session admission | 218 | 8 |
| 10,000 | Readiness | 608 | 7 |
| 100,000 | Application admission | 4,001 | 7 |
| 100,000 | Session admission | 2,176 | 9 |
| 100,000 | Readiness | 6,045 | 9 |

These are focused local observations. Assertions check bounded row visits and buffer work without latency thresholds. Timing is retained in the raw plans but is not used as a throughput or latency guarantee. The before/after plans are `.local/admission-baseline-plans.json` and `.local/admission-after-plans.json`; the expected baseline failure is `.local/admission-baseline-probe.log`. The baseline source archive is retained locally.

The indexes require storage and write maintenance. Lookup depth and MVCC cleanup still matter; the measurements assume maintained statistics/vacuum. Exact readiness work grows with the actual outstanding backlog. Ordinary transactional index creation may block writers and is not a zero-downtime migration; [operations](operations.md#database-roles-and-additive-rollout) describes the pre-deployment assessment. No managed deployment or production load test has occurred.

## Regression and review coverage

All **seven new database regressions** pass:

- Retained history at both sizes does not cause full-table admission/readiness scans.
- Recent terminal files still consume the 30-request rolling window; concurrent contenders admit exactly the remaining slot. Rejections leave no extra command receipt or mutation-budget consumption; accepted requests still replay.
- Concurrent issuance respects 100 live credentials, and expired credentials release capacity.
- Callers waiting behind the global guard use fresh database time after the rolling application window and credential lifetime expire.
- Over-capacity datasets stop all five admission counts at their thresholds.
- Readiness preserves exact blocked/stalled/active-recovery counts through redrive and withdrawal.
- Additive upgrade/replay over retained history preserves credentials, applications and command receipts.

The existing delivery and dossier tiers also pass, covering the global/per-session active caps, issuance rate, mutation budgets, ownership, leases, replay and historical schema upgrades. Strict types and Biome pass. A read-only code review found no remaining issues in the tested concurrency and migration paths. The migration fixture includes the corrected baseline.

**Final aggregate:** a fresh archive of **`S49`** passed frozen installation (4.9 s), pinned Chromium installation (2.4 s) and the complete `pnpm check` (**681.9 s**). **181 tests/scenarios passed: 170 TAP cases plus 11 native P0 scenarios, zero failures/skips.** This includes all seven new admission cases, all five desk scenarios, PostgreSQL, native workflows, local Connect recovery, schema backup/restore and standalone package execution with six migrations. The final amendment changes Markdown evidence only; executable source remains identical to the tested archive.

The committed-source plan check reproduced the same buffer-access results at both history sizes; its raw plans are retained at `.local/admission-final-plans.json`. Full evidence is under `.local/admission-verified-S49/`, with the command manifest at `.local/admission-verification.json`. Five isolated fixture visitors completed in **11.786–12.024 seconds** against the existing 60-second target; this is one local observation, not a production benchmark. The verified standalone package was copied to `.local/release-app/`, preserving the previous package, and **162 file hashes and 942 internal dependency links** were checked after relocation. The temporary checkout is removed; all **100 recorded service ports** from final and retained-history focused runs are closed, and no process referencing the final checkout remains. The user's pre-existing `AGENTS.md` edit remains uncommitted and outside this change.

Cloud, live-model/provider validation, managed migration/load testing, remote CI and public acceptance remain deferred. Docker is not rebuilt by this change; its previous result is not relabeled as validation of this source. No remote, push or publication is authorized.

## Before-and-after engineering scores

Fixed rubric v1 and its criterion weights are unchanged. These bounded local scores are not defect-free or production-readiness certification.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **10/10** | **10/10** | Small SQL/index change; runtime max 15, scripts max 13, zero functions above 15; no new dependency. |
| Overall architecture | **10/10** | **10/10** | Existing transactional authority, locks, limits and exact diagnostics retained; query work is measured against retained history. |
| Software engineering standards | **9/10** | **9/10** | The 181-case fresh-archive aggregate passes, including query-plan, concurrency, clock, rollback and migration regressions; remote CI/public-release evidence remains partial. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Fixture/model authority and evaluation contracts are unchanged; Cloud attribution, live quality and provider billing remain open. |

## LOC and complexity measurements

Same physical TS/MJS/SQL/HTML/CSS inventory as prior reports, including whitespace/comments and excluding docs/config/builds/evidence; the unchanged 60-line SVG is separate. Baseline complexity was remeasured from a Git archive with the unchanged metric.

| Scope | Before | After | Delta |
|---|---:|---:|---:|
| Runtime excluding testing | 6,626 | 6,638 | +12 |
| Scripts | 3,621 | 3,622 | +1 |
| Tests/helpers | 4,347 | 4,746 | +399 |
| Source probes/fixtures | 828 | 828 | 0 |
| SQL migrations | 325 | 333 | +8 |
| **Total** | **15,747** | **16,167** | **+420** |

No LOC reduction is claimed. Runtime remains **67 files / 486 functions / max 15**; all source **75 / 537 / max 15**; TypeScript scripts **33 / 416 / max 13**. All three scopes retain zero functions above 15. The JavaScript branch proxy does not measure SQL query work; execution-plan evidence supplies that missing dimension.
