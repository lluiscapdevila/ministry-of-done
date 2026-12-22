# P3 local evidence

Date: 2026-12-01. Baseline: `S04` (verified P2). Scope: departments and eleven non-evaluation workflow primitives. Implementation `S37` passed frozen installation and all 96 named tests/scenarios with zero skips from a fresh Git archive. No remote, push, publication, deployment, Cloud execution or live model call is authorized or performed.

## Reproducibility

The fresh archive installed the committed lockfile with pinned Node 22.23.5 and pnpm 9.15.0, checked Chromium availability, then passed the complete aggregate gate. Its real Postgres, Dev Server and browser tests used fresh owned namespaces. The temporary source archive was removed after copying evidence to `.local/p3-verified-S37/`; `.local/p3-fresh-check.log` and `.local/p3-verification.json` record the tested commit and result. The follow-up commit changes only phase documentation. Cloud remains a separate deferred gate.

## Implemented behavior

New applications use workflow v2. Three named departments receive a native fan-out; Legal invokes a consultant with a persisted three-attempt budget. Each department obtains a throttled permit and a queued stamp before recording its report through the existing guarded application transaction. The main workflow joins persisted reports, accepts a session-owned signature, reflects and completes. Report/signature events are wake-up hints; fresh database observations and deadlines remain authoritative.

Migration 0003 preserves v1 receipts and outbox IDs, and adds bounded inquiry, work-attempt/effect, archive and observation records. V1 handlers, events and step IDs remain registered. Rollback can select v1 intake while retaining both handlers and the additive schema. Ancillary records cannot authorize signature or completion. Public requests select a fixed fixture profile; private event, reset and timing controls have no HTTP routes.

The browser adds profile selection and status inquiries. The local demo CLI and CI consume the same versioned scenario catalogue, structured expected outcomes and assertion driver. Each scenario owns a fresh database/schema and server pair. Evidence is written before cleanup, with application/run identifiers, attempts, effects, batch sizes, observed counts and native traces. The cleanup path cancels remaining runs even if evidence capture fails.

## Acceptance coverage

| Contract | Executable evidence |
|---|---|
| Departments and fan-out | Separate department runs persist exactly three reports and one completion. A duplicate department request executes during review and cannot repeat a report/stamp effect. |
| Retry ownership | Flaky consultant fails twice then succeeds; exhaustion records exactly three failed attempts. Distinct parent runs cannot multiply the actual-attempt budget. |
| Concurrent claims and recovery | Real Postgres competing claims admit one worker and return busy to the other. Abandoned attempts consume budget; stale completion is fenced. A successful effect held across lease expiry blocks a reclaim, which returns cached after commit. |
| Worker restart | Kill the compiled application after records assessment commits but before step acknowledgement; retained Dev Server and Postgres resume with one report/effect per department. |
| Authoritative join | Reports sent before listener registration still join. A separate unavailable-transport fixture proves an actual null timeout followed by a successful stored-state read. Missing Legal fails by the review deadline and identifies the missing department without false stalled-work recovery. |
| Deadline races | Real Postgres lock contention verifies timely recording with delayed commit, report rejection after acquiring a lock past the review/overall deadline, and overall expiry despite all timely reports. A native workflow also waits past a persisted short overall deadline, times out on the unavailable report hint and rereads expired state with all three timely reports. |
| Wait, sleep and cancellation | Native signature wait receives a signal; early signature still completes. Trace observes reflection sleep before withdrawal; native cancellation and terminal storage prevent completion. |
| Fail fast | A new completion attempt after success stores `already_completed` and fails once with `NonRetriableError`. Replaying the original accepted completion effect returns its original successful receipt. |
| Keyed concurrency and priority | A private barrier holds an active stamp step. Two same-key runs are observed queued before release; another key finishes while the blocker is active. The minister starts before routine work and recorded same-key intervals do not overlap. This asserts eligibility ordering, not global FIFO. |
| Throttle | Three same-session permits and an independent session demonstrate three-second admission spacing with a one-second scheduler quantization tolerance, zero burst, and independent-key progress. |
| Debounce | Three same-key inquiries and another application produce one latest reply per key. A late older hint rereads the latest persisted inquiry and cannot create an obsolete reply. |
| Archive batches | A real three-event batch and a one-event timeout flush persist approved reports. Repeated dossier delivery preserves one archived row per report; DB foreign keys prevent cross-application batch links. |
| Deployment continuity | A paused v1 application survives worker restart with v2 intake and both handlers registered; the old and new applications each complete. A separate migration test preserves existing receipts/intent IDs. |
| Browser and boundary | Chromium chooses rejection and standard profiles, submits an inquiry, reloads and completes. Foreign inquiry/evidence requests remain non-disclosing; arbitrary fault overrides are rejected and evidence omits credentials/owner keys. |

## Verification tiers

The aggregate gate passed **96 named tests/scenarios** with zero skips:

- 14 unit/contract tests, including the 72 state/action cases and strict native-invoke envelope parsing.
- 20 retained P1 Postgres tests and 11 retained P2 delivery/Postgres tests.
- 10 P3 Postgres tests, including real deadline and lease races.
- 11 retained P0 Dev Server compatibility scenarios and 11 retained P2 Dev Server/Chromium scenarios.
- 19 P3 workflow/browser scenarios using the shared demo runner.
- Biome, strict TypeScript and import-boundary checks.

The baseline source was remeasured from a Git archive using the unchanged complexity proxy. Runtime stays at maximum 15 with zero functions above 15; source grows from 25 files/190 functions to 32/263. The existing probe and AST-tooling hotspots remain. See the fixed-rubric [scorecard](engineering-scorecard.md).

## Review and limitations

Independent read-only review found and prompted overlapping-work claim protection, fresh report-wait progress, a native overall-deadline scenario, stronger duplicate-work evidence, structured scenario assertions, original-effect replay and cleanup isolation. A second review found the success-versus-reclaim ordering; completion now takes the same application lock as claim acquisition and a real transaction race exercises it. The parent assesses these findings and owns validation.

The initial execution pass exposed native invoke metadata rejected by a strict payload schema; only that metadata is now permitted and removed. An intermediate upgrade check correctly rejected checksum drift when the uncommitted migration was edited during a running development suite. Final verification used a stable source tree followed by the fresh committed archive. A retained input-contract test was updated to reject an unsupported version while explicitly rejecting v2 effects against a saved v1 application. The startup-cleanup test now checks its own temporary directory rather than treating another test's concurrent database as a leak.

P3 proves local fixture workflows, not model quality or all twelve contest demonstrations. P4 owns clerk contracts, provider/cost controls and attributable evaluation; Cloud Agent Evals remains deferred. Remote CI has not executed. Public deployment, HTTPS/proxy security, multi-engine browsers, load targets, Dev Server restart persistence and Cloud scheduling/retry behavior remain outside this evidence. An abandoned external provider call would require provider idempotency and honest billing uncertainty; no such call is made here.
