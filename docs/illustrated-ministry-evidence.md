# The illustrated Ministry and twelve-primitive audit

Local implementation, 2026-12-01. Baseline: `S13`. This implements the [illustrated Ministry agreement](design/illustrated-ministry.md) using the existing workflow/application architecture. The [challenge page](https://www.inngest.com/12-days-of-workflows) lists all twelve primitives. The reference screenshot inspires the explorable-office concept; this Ministry illustration is original SVG source with no external image/font or new runtime dependency.

## Native code audit

All twelve mechanisms already existed at the baseline. This change makes them consistently visible and adds a contract joining the presentation catalog to executable AST forms and the shared scenario definitions. It does not duplicate or replace native workflow execution.

All source links below are under `packages/ministry/src/workflows/`. Run `pnpm demo <scenario>` unless otherwise indicated.

| Primitive | Native implementation | Dedicated local verification |
|---|---|---|
| Durable steps | [application-v2.ts](../packages/ministry/src/workflows/application-v2.ts): `step.run` | `resume-after-assessment` |
| Fail fast | [controls.ts](../packages/ministry/src/workflows/controls.ts): `NonRetriableError`, completion-check-v2 | `already-done` |
| Invoke | [departments.ts](../packages/ministry/src/workflows/departments.ts): `step.invoke`, consultant/stamp/permit functions | `flaky-consultant` |
| Wait for event | [application-v2.ts](../packages/ministry/src/workflows/application-v2.ts): `step.waitForEvent`, report/signature joins | `signature-arrives` |
| Sleep and cancel | [application-v2.ts](../packages/ministry/src/workflows/application-v2.ts): `step.sleepUntil`, `cancelOn` | `withdraw-during-reflection` |
| Concurrency keys | [controls.ts](../packages/ministry/src/workflows/controls.ts): stamp concurrency limit 1, department/session key | `stamp-contention-and-minister` |
| Throttling | [controls.ts](../packages/ministry/src/workflows/controls.ts): permit throttle, 1 per 3 seconds, session key | `permit-burst` |
| Debounce | [controls.ts](../packages/ministry/src/workflows/controls.ts): inquiry debounce, 2 seconds, application key | `impatient-applicant` |
| Fan-out | [application-v2.ts](../packages/ministry/src/workflows/application-v2.ts): `step.sendEvent` for required departments | `department-review` |
| Priority | [controls.ts](../packages/ministry/src/workflows/controls.ts): stamp `priority.run`, minister versus ordinary jobs | `stamp-contention-and-minister` |
| Batching | [controls.ts](../packages/ministry/src/workflows/controls.ts): archive `batchEvents`, size 3 / timeout 3 seconds | `archive-dossier` |
| Agent Evals | [clerks.ts](../packages/ministry/src/workflows/clerks.ts): `group.experiment`, `client.score.experiment` with persisted original-run attribution | `pnpm demo:clerks clerk-experiment` |

The AST check is a structural guard, not runtime proof. Native behavior comes from the existing real Dev Server scenarios, including contention, independent keys, failure/retry, cancellation, crash recovery, batching and fixture experiment attribution. Corrected the implementation plan's old `stamp-contention` / `minister-arrives` names to the existing combined scenario.

## Playable behavior and boundaries

Six rooms support pointer exploration and arrow-key navigation. Twelve buttons select a mechanism and explain its office, native API, source and verification command. The file marker follows persisted application status. Approvals count approved reports, receipts come from the dossier, and the outcome counter reaches 1/1 only for saved completion. The visitor still requests, signs, withdraws, inquires, prints a certificate and rates the fixture clerk through the existing controls.

The board says **implemented in code**. It does not claim that one standard application exercises all twelve controls or proves their semantics. Contention, priority, permanent-error paths and evaluation comparison require dedicated scenarios. Room navigation cannot send business commands. No gameplay action exposes the operator, injects faults or controls another visitor. A missing/stale dossier does not manufacture evidence; session loss removes the file-specific scene state.

Native HTML buttons and a semantic room group retain accessible inputs. The SVG is decorative. Keyboard focus, reduced motion, narrow viewports and certificate-only print are covered by Chromium checks. The original form IDs, command retry identities, session ownership and response-generation/version fences remain intact. Three explicitly allowed browser modules and the original SVG are included in the standalone package.

## Verification

- Focused native guided scenario passed with real signing/completion/reload, 6 rooms and 12 cards, no POST during exploration, keyboard controls, 390px mobile layout, reduced motion, certificate printing, and session-loss clearing.
- 40 unit/contract cases passed, including three new cases for all twelve native mappings, success-count semantics and status/reset projection.
- Desktop and mobile screenshots were visually inspected. No horizontal overflow or browser exceptions were observed. The isolated package check also asserts the room/card counts and loaded SVG.
- Independent diff review prompted row-preserving horizontal arrow navigation; browser edge checks now cover horizontal wrapping and vertical movement.
- A fresh Git archive of `S41` passed frozen installation (6.7 s), pinned Chromium installation (3.3 s) and the complete `pnpm check` (612.0 s). **165 named tests/scenarios** passed: 154 TAP cases plus 11 P0 scenarios, zero failures/skips. The final commit amendment changes Markdown evidence/index instructions only; executable source remains identical to the tested archive.
- The aggregate includes all twelve native mappings/scenarios, guided game/withdrawal/reconnect/five visitors, PostgreSQL lifecycle and restore, local Connect shutdown/restart, packaged SVG/modules and offline startup failure. No Cloud, public deployment or live model claim follows from these local checks. The prior Docker result is not validation of this changed package.

Verification logs, runtime traces and screenshots are retained under ignored `.local/game-verified-S41/`, with the command manifest at `.local/game-verification.json`. The fresh standalone artifact is now `.local/release-app/`; all **155 manifest hashes** were rechecked after relocation and the previous package was preserved. The temporary verification checkout was removed, all **97 recorded service ports** (including the preview) are closed, and no owned verification process remains. No remote, push, publication, deployment, Cloud/model call or submission occurred.

## Engineering impact

The unchanged TypeScript complexity proxy still finds no function above 15: runtime/all-source maximum 15; tooling maximum 13. The existing rubric remains complexity **10→10**, architecture **10→10**, software standards **9→9**, agentic readiness **8→8**. A new illustrated experience does not earn extra rubric points. Remote CI, public acceptance, Cloud aggregation and live model quality remain separate gaps.

New presentation modules own the catalog, pure state projection and DOM interactions; no backend authority or durable history changes. The shared catalog replaces duplicated primitive metadata in the existing evidence renderer. The addition necessarily increases UI/art/test source size; no LOC-reduction claim is made for this feature.


Using the previous physical-LOC inventory (tracked TS/MJS/SQL/HTML/CSS, including comments and whitespace, excluding docs/config/builds/evidence), the feature changes the following:

| Scope | Before | After | Delta |
|---|---:|---:|---:|
| Runtime source excluding testing | 5,616 | 6,559 | +943 |
| Scripts | 3,095 | 3,184 | +89 |
| Tests | 4,035 | 4,173 | +138 |
| Source probes/fixtures | 810 | 810 | 0 |
| SQL migrations | 325 | 325 | 0 |
| **Total in unchanged scope** | **13,881** | **15,051** | **+1,170** |

The original SVG adds another 60 physical lines, reported separately because SVG was outside the prior inventory. Runtime TS grows 61→64 files and 431→457 functions; all source TS 69→72 / 482→508; tooling TS 29→30 / 352→358. The unchanged branch proxy has zero functions above 15 in every scope. CSS/art complexity is outside that proxy; actual responsive screenshots and browser interactions provide complementary evidence.
