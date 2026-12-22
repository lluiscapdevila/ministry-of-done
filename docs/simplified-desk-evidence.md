# Three-screen desk implementation evidence

Local scope, 2026-12-01. Baseline **`S47`**. Implements the [approved arrival, signature and completion agreement](design/simplified-desk.md). All twelve native primitives and their dedicated scenario mappings remain unchanged; [the existing audit](illustrated-ministry-evidence.md#native-code-audit) continues to describe their implementation.

## Capabilities and boundaries

The main paper shows one primary action appropriate to saved state, with withdrawal when meaningful and stable-ID retry after uncertain responses. Case file retains inquiry, reports, timeline, certificate printing and clerk feedback. Other cases retains all five profiles and intake. How it works retains all twelve mechanisms, native API/source/scenario explanations, six-room keyboard exploration, counters and per-file evidence. Native dialogs close on file/session changes and restore focus; certificate collection focuses its heading.

Only browser presentation, its explicit asset allowlist and regression probes change. Domain transitions, database transactions, migrations, public commands, workflow functions, SDK configuration, pending-command parsing and event authority remain unchanged. No dependency is added. Clearing hidden private evidence strengthens the new modal lifecycle.

## Verification

- **Focused guided browser:** passed three screens, real approval/completion/reload, one primary action, five profile options, menu keyboard/Escape/focus return, modal inert background, six rooms and twelve cards, read-only exploration, reduced motion, 390px mobile, certificate print and private-view clearing after session loss. Desktop arrival/signature/completion and mobile screenshots were visually inspected.
- **Rejection and inquiry:** passed Other cases intake, rejection, new standard application, saved inquiry reply, reload/completion, forged-input rejection and cross-session isolation.
- **Fixture feedback recovery:** passed plain-text unsafe output rendering, forged/foreign feedback rejection, lost response, visible retry outside the dialog, reload with unchanged command identity and exactly one feedback record.
- **Final print inspection:** the generated certificate PDF contains only the certificate, with no keyboard-focus outline; the screen retains visible focus. The sticky dialog header was visually inspected after scrolling.
- **Static and unit:** Biome and strict types pass; all **42 unit cases** pass, including two new pure state/action contracts. The unchanged complexity proxy reports zero functions above 15.
- **Independent review:** read-only review found no substantive state-authority, privacy, retry/reload, modal/keyboard, print or asset-routing issue. A follow-up checked the sticky close control and its browser bounds assertion. **Aggregate:** a fresh archive of **`S03`** passed frozen installation (7.4 s), pinned Chromium installation (3.3 s) and the complete `pnpm check` (654.4 s), finishing on 2026-12-02. **167 tests/scenarios passed: 156 TAP cases plus 11 P0 scenarios, zero failures/skips.** The final amendment changes Markdown evidence only; executable source remains identical to the tested archive.

The first candidate run at `S01` was deliberately interrupted after 109.4 seconds to remove a keyboard-focus outline from printed certificates; its resulting closed-browser errors are not counted as an acceptance result. The print-only rule preserves screen focus and has an explicit browser assertion. Its logs/evidence are retained under `.local/paper-interrupted-*` and `.local/paper-failed-S01/`.

Five isolated fixture visitors completed in **11.391–11.397 seconds**, including **262–268 ms** automated approval reaction, against the existing 60-second target. This is one local observation, not a production benchmark.

Verification logs/traces/screenshots are retained under ignored `.local/paper-verified-S03/`, with the command manifest at `.local/paper-verification.json` and previews in `.local/paper-preview/`. The verified standalone package is `.local/release-app/`; all **159 manifest hashes** and internal dependency links were checked after relocation, preserving the previous package. The temporary checkout was removed, **101 recorded service ports** from final/interrupted verification are closed, and no owned verification process remains. No remote, push, publication, deployment, Cloud/model call or submission occurred.

The full local gate remains `pnpm check`, including native workflow scenarios, PostgreSQL, Chromium, local Connect restart and isolated standalone-package execution. Cloud, public deployment, remote CI and live model/provider behavior remain deferred. The prior Docker build is not a validation claim for this changed package.

## Before-and-after scores

Fixed rubric v1 and its weights are unchanged. Maximum local scores are bounded criteria, not claims of perfect software or production readiness.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **10/10** | **10/10** | Pure paper projection and a small native-dialog module; no new dependencies. Runtime max 15, scripts max 13, zero hotspots. UI simplification does not create extra rubric points. |
| Overall architecture | **10/10** | **10/10** | Canonical state, native primitives, commands, ownership and recovery fences are retained. The browser remains a projection and command client. |
| Software engineering standards | **9/10** | **9/10** | The 167-case fresh-archive aggregate passes, including relocated capabilities and keyboard/modal/privacy checks. Remote CI and public acceptance remain unverified. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Bounded text-only fixture clerks, feedback identity and original-run evaluation attribution are unchanged. Cloud aggregation, live quality and provider billing remain open. |

## LOC and complexity measurements

Same inventory as the baseline: physical tracked TS/MJS/SQL/HTML/CSS lines, including comments/whitespace, excluding docs/config/builds/evidence. The unchanged 60-line SVG is reported separately.

| Scope | Before | After | Delta |
|---|---:|---:|---:|
| Runtime source excluding testing | 6,559 | 6,531 | −28 |
| Scripts | 3,184 | 3,310 | +126 |
| Tests | 4,173 | 4,213 | +40 |
| Source probes/fixtures | 810 | 810 | 0 |
| SQL migrations | 325 | 325 | 0 |
| **Total** | **15,051** | **15,189** | **+138** |

Runtime shrinks slightly as the stylesheet/markup simplify; additional navigation and preserved-capability probes increase the total. No overall LOC reduction is claimed. The unchanged TypeScript branch proxy excludes CSS/art and is complementary to actual browser validation.

| TypeScript scope | Files before → after | Functions before → after | Max before → after | Above 15 before → after |
|---|---:|---:|---:|---:|
| Runtime excluding testing | 64 → 66 | 457 → 477 | 15 → 15 | 0 → 0 |
| All source including P0 probes | 72 → 74 | 508 → 528 | 15 → 15 | 0 → 0 |
| Scripts | 30 → 32 | 358 → 372 | 13 → 13 | 0 → 0 |
