# P8 — Visual queue experience

Local review on 2026-12-12 against P7 `S25`. The [visual contract](design/default-journey.md#p8-visual-queue) keeps the default journey at two actions and three screens. P8 covers the stamp office. Workflow scheduling, pause lengths, SDK configuration, migrations, public routes, dependencies and the five legacy profiles are unchanged.

## How to verify

Run `pnpm check:journey` with the pinned toolchain and local prerequisites. The native scenario and the controlled browser test produce different evidence.

- The native path in [the runner](../scripts/journey/runner.ts) waits for the minister to pass A2 on the paper. It captures the actual scene and checks all four saved tickets against the [shared scenario](../packages/ministry/src/testing/journey-scenarios.ts). It then exercises worker restart, browser reload, signature, cancellation, completion and all twelve proofs.
- The [controlled Chromium regression](../tests/journey.integration.ts) supplies selected dossier responses to one test page. This allows deterministic reverse order, a delayed minister, an independent B1 stamp, unchanged reads, mid-scene reload, a skipped snapshot, withdrawal and a mobile reduced-motion view. It checks DOM identity, keyboard focus, relative ticket positions, horizontal fit and absence of additional business commands.
- [Projection regressions](../tests/journey-proof.test.ts) exercise partial execution, errors, mixed coordinator records, ambiguous times, a reversed result, missing effects and overflow. Both new projection tests failed on P7. The [database test](../tests/dossier-postgres.integration.ts) rejects unrelated job keys, wrong work types and another application’s stamp.
- The [renderer](../packages/ministry/src/ui/journey-view.ts) uses the existing polite status region. The [stylesheet](../packages/ministry/src/ui/desk.css) gives the clerk, raised stamp, ticket movement and checkmark their poses. The queue stays usable with motion disabled.

## Observations

The initial browser and native checks passed separately. The focused projection, polling and database suite passed **33/33**. A first archive stopped at Biome because the two decorative SVG instances lacked explicit accessibility metadata. Both now declare `aria-hidden`. The queue description remains in the live region. The accessibility check stays enabled. The next archive exposed a collision between the backdrop and the six interactive offices. The backdrop now uses `data-active-room`, keeping `data-room` exclusive to the existing six buttons. The original guided browser assertions remain unchanged.

An additional isolated Chromium check used a controlled dossier with motion enabled. MIN moved from x=764 to x=676 and A2 moved from x=676 to x=763. Across six reads, MIN made one horizontal transition. Its checkmark had a separate transform and fade. A first measurement counted both transforms together, so the repeat distinguished the ticket from its checkmark pseudo-element. All tickets stayed inside the paper without horizontal page overflow at 320, 360, 390, 768 and 1,280 CSS pixels. This check is separate from the aggregate.

## Final local verification

Fresh Git archive `S38` passed frozen offline installation and `pnpm check` in 867.9 seconds on Node 22.23.5 and pnpm 9.15.0. **204/204 passed** including 193 Node tests and 11 compatibility scenarios, with zero failures, cancellations or skips. This count includes the regression tests above. The evidence amendment changes Markdown only.

- The native default journey passed in 67.5 seconds with worker restart and browser reload. The captured order was A1 → MIN → A2. B1 progressed independently. All four stamps were present at signature readiness and all twelve proofs were present at completion.
- Lost-signature recovery passed in 59.8 seconds and fresh review after four saved stamps passed in 59.1 seconds. The controlled Chromium queue test passed in 5.9 seconds. All legacy profiles, five concurrent fixture visitors, local Connect, restore and the standalone browser session passed.
- The package step repeated P7’s warnings about three deprecated transitive dependencies and the missing development-only TypeScript binary link. Compilation and all three isolated package checks passed. The release intentionally excludes TypeScript. After relocation, 191 manifest hashes and 942 internal dependency links verified.
- The archive, standalone package, native `journey-queue.png` and controlled `queue-*.png` captures are retained under ignored `.local/p8-verified-S38/`. The prior release package remains in place. The temporary checkout was removed and all 112 distinct recorded service ports were closed.

## Engineering scores

The [v1 scorecard](engineering-scorecard.md) awards points for established criteria. This slice improves the presentation and adds verification within existing criteria.

| Dimension | P7 | P8 | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity and manageability | 10/10 | 10/10 | Zero functions above 15. Most additional runtime lines implement the two-lane presentation. |
| Overall architecture | 10/10 | 10/10 | One authorized snapshot, exact job effects, no new SQL round trip, browser command or workflow delay. |
| Software engineering standards | 9/10 | 9/10 | Native and controlled browser checks exercise the new behavior. Remote CI and public acceptance remain open. |
| Agentic AI engineering readiness | 8/10 | 8/10 | Fixture attribution remains covered. Cloud attribution and live model quality remain open. |

The established physical TS, MJS, CSS, HTML and SQL inventory increased from 18,724 to 19,286 lines (+562). Runtime 8,384 → 8,735 (+351), tests 5,331 → 5,522 (+191), scripts 3,822 → 3,830 (+8), shared probes and scenarios 836 → 848 (+12), SQL unchanged at 351.

`pnpm metrics:complexity` measured 664 → 680 functions in runtime, 715 → 731 including probes and 439 → 439 in scripts. The respective maxima remain 15, 15 and 13. File counts remain 80, 89 and 34. This proxy excludes CSS and HTML.

## Limits

An inactive tab or a slow read may skip a pose. The browser always advances to the latest dossier. The minister’s priority is demonstrated by the measured run and can vary with scheduling. Browser fixtures establish presentation behavior only. Human comprehension, screen-reader use with assistive technology, Docker, Cloud and public deployment were outside this verification.
