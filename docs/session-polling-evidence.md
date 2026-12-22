# Session recovery and polling evidence

Local scope, 2026-12-07. Baseline **`S17`**. Implements the two UI issues from the repository review under the [desk agreement](design/simplified-desk.md#session-recovery-and-polling-agreement--2026-12-07).

## Behavior and scope

Previously, losing the session cleared private data but left intake enabled without establishing a replacement session. A new request then returned 401 repeatedly until reload. Now both read and command 401s invalidate old responses, clear private data and retries, and confirm a replacement session before intake unlocks. Failure leaves intake locked with a reload instruction. Commands are never replayed automatically under a different identity; ordinary uncertain retries in the same session keep their stable ID.

Previously every selected file fetched the entire dossier every 500 ms, including settled completion. The new small browser module owns a single serialized scheduler and a pure delay policy: 500 ms for pending work, 10 seconds for settled terminal files, no scheduled reads while hidden, and 1/2/4/8/15-second bounded backoff after read failures. Visibility return and command completion wake it immediately. A wake during a read requests one follow-up instead of overlapping requests. Slow reads continue to observe late diagnostics, operator recovery, other-tab changes and session expiry.

Completion alone does not imply that polling can slow down: pending deliveries, certificate evidence, clerk attribution and expected score acknowledgements retain the active interval. The policy accounts for v1 files without clerks, failed outputs that produce fewer scores and exhausted attribution/delivery work. Debounced inquiry counts are deliberately not treated as one-to-one reply obligations.

Changes are limited to the browser client, its explicit asset allowlist, shared scenario definitions and regression tests/documentation. The three screens, menu actions, twelve primitives, workflows, commands, database authority, migrations, clerk outputs and evaluation wire contracts remain unchanged. No dependency is added. Historical admission-query scalability remains outside these two fixes.

## Verification

- Five unit contracts cover active/terminal states, asynchronous completion evidence, legacy/exhausted diagnostic work, failed-clerk score counts and bounded read backoff. All **47 unit tests** pass.
- The real-browser session scenario covers read and mutation authentication loss, confirmation held in flight, private-view clearing, exactly one replacement session, old-file isolation, successful new completion, failed admission, failed cookie confirmation, and startup recovery failure. It also checks that a saved uncertain command is discarded after an identity-changing reload.
- The polling scenario measures settled traffic over the same 2.2-second window used in the review: **4 reads before → 0 after**. It checks hidden suspension, immediate visibility/mutation reads, single-flight/coalesced wake requests, continued slow reconciliation and all three score acknowledgements after feedback. Visibility is simulated with the native lifecycle event and a deterministic document visibility property; this is not a browser-matrix background-throttling benchmark.
- Initial focused execution exposed a test-helper serialization error (`__name` in a nested browser getter); the helper now sets the visibility property's value directly. The failed run is retained separately and is not acceptance evidence.
- Independent read-only review found no supported session-authority, stale-response, retry or scheduler regression. Parent review checked polling expectations against the persisted clerk outcomes and score producers.
- The first committed-source aggregate at `S28` failed after **630.4 seconds**. Both new browser scenarios passed, but the existing guided scenario removed its evidence route while an immediate reconciliation handler was still in flight; its later `route.fulfill` produced an unhandled "Route is already handled" rejection. The guided helper now waits for intercepted requests to finish before removing its route. The held-startup-read assertion is retained. The scenario's own successful report does not override the failed outer TAP result. Original logs, manifest and source archive remain under `.local/recovery-first-*`, and scenario evidence under `.local/recovery-failed-S28/`.
- The corrected guided scenario passed in focused execution, including the three screens, keyboard/modal navigation, twelve primitives, six rooms, mobile/reduced-motion/print behavior, stale-read rejection and private-view clearing. Independent review confirmed that draining route handlers preserves the held-startup-read assertion.
- **Final aggregate:** a fresh archive of **`S26`** passed frozen installation (7.3 s), pinned Chromium installation (4.5 s) and the complete `pnpm check` (**725.4 s**). **174 tests/scenarios passed: 163 TAP cases plus 11 native P0 scenarios, zero failures/skips.** This includes all five desk scenarios, PostgreSQL, native workflows, local Connect recovery and standalone package execution. The final amendment changes Markdown evidence only; executable source remains identical to the tested archive.

Cloud attribution, remote CI, public deployment and live model/provider behavior remain deferred. Docker is not rebuilt for this UI change; its previous result does not validate this changed package. Everything remains local, without a remote, push or publication.

Final evidence is retained under ignored `.local/recovery-verified-S26/`, with the command manifest at `.local/recovery-verification.json`. Five isolated fixture visitors completed in **11.357–11.407 seconds** against the existing 60-second target; this is one local observation, not a production benchmark. The verified standalone package was copied to `.local/release-app/`, preserving the previous package; **161 file hashes and 942 internal dependency links** were checked after relocation. The temporary checkout is removed, all **211 recorded service ports** from final/failed/focused verification are closed, and no process referencing the final verification checkout remains. The pre-existing `AGENTS.md` edit remains uncommitted and outside this change.

## Engineering scores

Fixed rubric v1 is unchanged. The bounded local criteria do not imply defect-free or production-ready software; closing these two bugs strengthens evidence within existing points.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **10/10** | **10/10** | A focused scheduler/policy seam; no new dependencies or function above 15. |
| Overall architecture | **10/10** | **10/10** | Session authority, command identity and response fences remain explicit; canonical business state is unchanged. |
| Software engineering standards | **9/10** | **9/10** | The 174-case fresh-archive aggregate passes, including new failure and traffic regressions; remote CI/public release evidence remains partial. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Fixture clerk/evaluation capabilities remain covered; Cloud attribution, live quality and provider billing remain open. |

## LOC and complexity

Same physical tracked TS/MJS/SQL/HTML/CSS inventory as the baseline, including whitespace/comments and excluding docs/config/builds/evidence. The unchanged 60-line SVG is separate. Baseline complexity was remeasured from a Git archive with the unchanged parser/proxy.

| Scope | Before | After | Delta |
|---|---:|---:|---:|
| Runtime source excluding testing | 6,531 | 6,626 | +95 |
| Scripts | 3,310 | 3,621 | +311 |
| Tests | 4,213 | 4,347 | +134 |
| Source probes/fixtures | 810 | 828 | +18 |
| SQL migrations | 325 | 325 | 0 |
| **Total** | **15,189** | **15,747** | **+558** |

The increase implements the two missing behaviors and their regression scenarios; no LOC reduction is claimed.

| TypeScript scope | Files before → after | Functions before → after | Max before → after | Above 15 before → after |
|---|---:|---:|---:|---:|
| Runtime excluding testing | 66 → 67 | 477 → 486 | 15 → 15 | 0 → 0 |
| All source including P0 probes | 74 → 75 | 528 → 537 | 15 → 15 | 0 → 0 |
| Scripts | 32 → 33 | 372 → 416 | 13 → 13 | 0 → 0 |
