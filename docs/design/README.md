# The Ministry of Done design and implementation plan

The [implementation sequence](implementation-plan.md) records the original plan. [Local release checks](../p6-evidence.md) and [all twelve proofs with Inngest Production](../p13-evidence.md#production-rerun-on-22-december-2026) passed on the revisions listed in those reports. The [hosted journey](../hosted-journey.md) passed on Render.

The Ministry of Done turns ticking one checkbox into a public bureaucracy. Visitors request completion, watch departments process paperwork, sign an approval and receive a completion certificate. The product intentionally wastes effort; the software should remain understandable, testable and recoverable.

## Read the plan

- [Database disconnect recovery](../decisions/0020-database-disconnects.md) covers transaction ownership, ambiguous commits and [P27–P30 verification](../p30-evidence.md).
- [Office handoffs and dialogue](../decisions/0009-office-handoffs.md) explains how saved workflow evidence drives the main map and the clerks’ exchanges.
- [P9–P11 final review](../final-review.md) covers the remaining scenes, measured visitor journeys and local rehearsal. The [scene guide](../../README.md#follow-a-file-through-the-code) maps each moment to the native implementation.

- [P8 visual queue](../p8-evidence.md) covers the observed ticket order, saved stamps, keyboard focus and reduced motion.
- [P7 evidence integrity](../p7-evidence.md) covers run correlation, diagnostic overflow and player-facing proof states.
- [Default twelve-primitive journey](default-journey.md): the current two-action challenge experience, native evidence and preserved legacy cases.

- [Architectural agreements](architecture-agreements.md): boundaries, state ownership, command contracts, failure handling and deliberate pattern choices.
- [Implementation plan](implementation-plan.md): ordered slices, acceptance scenarios and release gates.
- [Three-screen desk](simplified-desk.md): approved arrival, signature and completion interface; all secondary capabilities remain in the menu; [verification evidence](../simplified-desk-evidence.md).
- [Illustrated Ministry](illustrated-ministry.md): pixel-office interaction, twelve-primitive board and saved-state projection; [audit and verification evidence](../illustrated-ministry-evidence.md).
- [Upstream standards](upstream-standards.md): the course rules we inherit, their source locations and explicit adaptations.

The engineering baseline is the engineering-review guidelines used during design, the primary references linked in the architectural agreements, and the upstream course at commit [`636d9b5114cc48c9c83d5949df39b573b96c672c`](https://github.com/inngest/12-days-of-workflows/tree/636d9b5114cc48c9c83d5949df39b573b96c672c). The course snapshot is evidence of its conventions, not evidence that our application works.

## Requirements and acceptance

| ID | Requirement and source | Acceptance evidence |
|---|---|---|
| R1 | One simple outcome: tick a checkbox. Selected concept. | An authorized request reaches `completed`; the UI derives the tick from that stored state. |
| R2 | Use all twelve Inngest primitives. Challenge rule. | The scenario manifest links every primitive to real function configuration, an exercised scenario and execution evidence. |
| R3 | Deployed, publicly tryable entry and public GitHub source. Challenge rule. | A fresh browser can finish the guided tour; the published commit matches the tested deployment. |
| R4 | Clear architectural ownership and maintainable code. User requirement. | Import checks enforce boundaries; domain tests need no Inngest server or database; changing clerk prompts does not alter completion policy. |
| R5 | Durable, duplicate-safe completion and cancellation. Proposed engineering contract. | Response loss, duplicate execution and terminal-state races cannot produce a second completion or resurrect a withdrawn application. |
| R6 | Isolated public sessions and bounded work. Proposed public-demo contract. | Cross-session reads and writes fail; scripted abuse hits explicit limits; no provider secret reaches the browser. |
| R7 | Honest demonstrations and evaluations. Proposed engineering contract. | UI evidence distinguishes configured, exercised and verified primitives; fixture/live modes and unknown costs are labeled. |
| R8 | Reproducible development and delivery. User request to adopt course standards. | Clean checkout, frozen install and one documented check command reproduce the verification results. |

The [challenge page](https://www.inngest.com/12-days-of-workflows#submit) lists lessons on December 7–18, a December 23 submission deadline, and a December 29 finale. The entry form closes at 11:59 p.m. ET on December 23. The daily raffle has separate requirements.

## Proposed product targets

These are initial test conditions, not measured performance or availability promises:

- Guided happy path: under 60 seconds with prompt human approval, short real waits, fixture clerks and five concurrent visitor sessions; aim for roughly 30 seconds. Arbitrary time spent by a human before signing is reported separately.
- Durable approval: an early wake-up event must not lose the stored signature; recovery should occur by the next bounded reconciliation read.
- Human approval expires after five minutes. Each run has an explicit machine-work budget and terminal outcome.
- Local and CI development require no paid model credentials. Inngest Cloud verification is a separate release gate.
- Keyboard-operable controls, visible progress text and reduced-motion behavior make the desk usable without its animations.

## Decisions to close during the first slice

The recommended baseline is one Node application, Postgres and Inngest Cloud. Hosting provider, repository owner/name, a live model provider and spending ceiling remain open. They do not prevent domain design or local tests. Live model calls remain disabled until a provider and budget are configured; fixture-based experiments must be identified as such.

Keep these documents with the eventual application repository. They should evolve alongside the code, with short decision records for consequential changes. This repository is now their canonical implementation home; the sandbox copy is the original planning snapshot.
