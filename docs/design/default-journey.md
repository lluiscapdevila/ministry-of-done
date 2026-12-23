# Default twelve-primitive journey

Accepted scope: the approved arrival → signature → completion desktop storyboard, implemented as `ministry-journey-v1`. Two required actions: **Mark as done**, then **Sign approval**. This supersedes the earlier requirement to run separate cases to see all twelve primitives. Other cases, withdrawal, inquiries, feedback, certificates, office exploration and operator recovery remain available.

## Product and authority

The office map sits beside the cream paper on desktop and above it on narrower screens. The green marker follows the current file through Intake for copies, Review for consultation, Stamp & permit for the queue and ink, Central registry for inquiries and filing, Approval for signing and reflection, then the Explanation lounge on completion. Missing polls jump to the latest saved room.

Each department has a delivery clerk. When the same file moves to the next department, the two clerks meet in the corridor and pass a single green folder. The destination highlight and accessible location update immediately. The FILE HERE badge returns when the clerks reach their desks. The 5.6-second exchange includes a pause for two speech bubbles. The sender speaks first, then the receiving clerk answers as the folder changes hands. The walk never gates a command, poll or proof. Repeat reads leave the walk alone. A newer location supersedes it, and reloads, file switches, hidden tabs and reduced motion skip replay.

Arrival processing replaces the checkbox illustration with copies, a consultant, two desk lanes, permits and an archive. Signature shows three saved approvals and the signature line. Completion displays the tick and certificate action immediately when Postgres records completion; optional redundancy and explanation checks cannot undo it.

The office carries the main dialogue below the map. A visitor can use **Talk** on the portrait to hear a clerk’s aside, then **Back** to return to the current line. This sends no command. A new line ends the aside. The corridor jokes use the same file’s saved evidence at the start of the exchange. The third-attempt joke requires the consultant proof, the queue joke follows the recorded lead, and the five-inquiry joke requires the debounce proof. When those details are unavailable, the clerks stick to general office banter. Closing a file without a tick gets its own line. The bubbles disappear with the handoff and never count as evidence.

The portrait and the clerk’s line accompany each scene. Short **native durable sleeps** allow the actual paperwork to be read. Browser animation is decorative; it neither advances the workflow nor earns evidence. Reloading projects the latest saved scene, without replaying old dialogue or requiring extra clicks. Reduced motion removes entrance animation. The full catalog and run evidence live under **How it works**; the main paper carries no technical dashboard.

| Sequence | Clerk dialogue | Actual mechanism |
|---|---|---|
| Arrival | “An entire ministry. At your service.” | No case exists until the visitor requests one. |
| Copies | “One request. Three departments. Perfect.” | Durable event fan-out to three independent department functions. |
| Consultant | “Our consultant has lost their train of thought.” → “Again. Fortunately, we kept the paperwork.” → “As I was saying: approved.” | Invoked child requests [two three-second retries](../decisions/0014-journey-recovery.md) before succeeding, its registration step executes once and is reused. |
| Desks | “Please form a queue. Even if you’re alone.” → “Strictly first come, first served.” | Same-key work queues behind an active step; another department progresses concurrently. |
| Minister | “The minister has declared this tick urgent.” → “The minister passed A2. Order has been restored.” | A minister and routine job compete behind the occupied desk; actual start/end intervals establish the observed priority order. |
| Permits | “The ink must recover between permits.” | Three native starts under a one-per-three-second throttle. |
| Registry | “Five copies of the same question. How thoughtful.” → “Five inquiries. One very considered ‘no’.” | Five ordered event timestamps, one debounce reply selecting the newest event. |
| Archive | “Please hold while we locate the cabinet.” → “Three reports. One trip to the cabinet.” | One native batch receives all three distinct reports and archives them. |
| Signature | “An overdue notice is already being prepared. Just in case.” | The notice is already sleeping; the signature listener is registered before enabling the action. |
| Cancellation | “Your overdue notice has been cancelled. You’re welcome.” | A correlated internal `inngest/function.cancelled` receipt confirms native auxiliary cancellation. |
| Reflection | “There is nothing you need to do. Please do it carefully.” | Real durable sleep until the stored reflection deadline. |
| Completion | “Let the record show: done.” | Guarded completion, one tick, [five seconds of office celebration](../decisions/0018-joy-permit.md) and an immediately available certificate. |
| Redundancy | “We asked to do it again. The answer was no.” | A new duplicate-completion attempt throws `NonRetriableError`, with one attempt and no retry. |
| Explanation | “We are now evaluating the explanation of the tick.” | Existing native experiment and two objective score acknowledgements targeting its original run. The final line is the actual saved fixture explanation. |

Timing is a local demonstration target, not a deterministic wall-clock promise. Native retries, scheduling, recovery and human signature time can extend it. Existing standard-case timing and scenarios remain unchanged. The journey persists its own 90-second review and 9-second reflection policies; the global signature/overall deadlines remain enforced.

## Implementation agreements

- Postgres remains business authority. Migration 0007 adds the scenario and an append-only execution journal; it changes no previous migration. Journal rows cannot approve or complete a case.
- New function IDs isolate this journey. Legacy v1/v2 functions and existing step IDs remain registered. The legacy v2 coordinator and archive return early for the new scenario.
- `journey-observer.ts` records actual handler attempts, outcomes and memoized native returns. Request-scoped buffering defers return-observation I/O until `wrapRequest` finishes: asynchronous database I/O inside `wrapStep` interferes with SDK parallel discovery. Flush completes before the HTTP response, and errors propagate.
- Two parallel native sleeps register the notice deadline and acknowledge readiness after one second. Both use `parallelMode: "race"`. The same technique enables signature UI only after the long event wait is registered. Authoritative polling continues in parallel so a lost signal cannot strand a saved signature.
- The new coordinator alone sets `optimizeParallelism: false`: with SDK 4.26.1, the losing long event wait otherwise blocks subsequent steps after the database recovery branch wins. The native regression verifies terminal completion without the wake-up event. Revisit this compatibility setting when upgrading the SDK; it does not replace any native primitive.
- Debounce payloads carry strictly increasing, memoized event timestamps. Array ingestion order is not assumed. This is native timestamp selection, not an application timer choosing a winner.
- Native cancellation is correlated through the previously persisted run/application binding, never optional internal event payload fields. Signature/withdrawal correlation includes application, workflow and policy versions.

## P7 evidence contract

- One authorized database snapshot supplies the latest scene and listener readiness independently of the 800-observation limit. Signing appears only while the file awaits a signature, both deadlines are open and the listener has acknowledged readiness. The transaction still checks ownership, status and time. The notice cancellation lookup also bypasses the display limit.
- Scene changes indicate work in progress. P8 shows the minister moving ahead when the two starts establish a pass under contention. The priority badge also requires the completed intervals. The reply stamp requires the debounce proof. Filed slips require three archived reports, while the batching badge separately requires one exact native batch. The registry separates automatic replies from visitor inquiries and replies. The default department cards use report times. Queue stamps remain separate work effects.
- A logical wait is identified by run and step. Attempts remain distinct for retries. Each consultant failure and success must match a start in the same child run. Priority needs the routine and minister dispatch observations and dispatch fact from one coordinator while the desk is occupied. A single batch must contain exactly the required departments with one completion per department in its run.
- Before a file exists, **12 primitives in this workflow** describes the catalog. Legacy files retain descriptive observations. In the default journey, **Exercised** requires positive receipts. **Pending** covers active work and up to 30 seconds after certified completion. **Unavailable** covers missing evidence after that window, other terminal outcomes and overflow. Late receipts can still update the file during reconciliation.
- Overflow discards partial proof summaries and run IDs and sets `journey.automaticReplies` to null. The visitor counts and certificate remain available. No badge, approval or certificate is inferred from animation. Fixture scores demonstrate attribution locally. Cloud aggregation and live model quality remain separate gates.

See [P7 verification](../p7-evidence.md) for the regression cases and limits.

## P8 visual queue

During review the paper shows a close-up of the stamp office. Records handles the first form (A1), the routine form (A2) and the minister (MIN). Compliance can finish B1 while Records is busy. The same office artwork supplies the clerks. The paper shows both desks and ticket positions. The speaker and line appear below the office without opening a dialog.

The owner-scoped dossier adds `journey.queue`. The existing stamp lookup reads the four exact journey job keys for this scenario. Other profiles retain their assessment keys. The projection uses the same snapshot and evidence limit as P7. Overflow leaves the queue unavailable. There is no new query, storage, timer, command or workflow step.

| Signal | What the player sees |
|---|---|
| Scene selected, no dispatch observed | D–01 takes a number. The minister stays offstage. |
| Dispatch returned | The corresponding slip joins the line. The minister initially follows A2. |
| Stamp step started | The clerk lifts the stamp. The active slip reads “At desk”. |
| Attempt ended without a saved effect | The slip reads “Pending”. |
| Matching job effect persisted | The slip receives its checkmark. The independent desk can finish first. |
| Both contenders started in a verified backlog | Show the observed order. If A2 wins, the clerk says “A2 went before the minister. Someone followed the rules.” Mixed runs, ties and overlapping work cannot trigger an overtake. |

Keep the result through the existing ink preparation step until the first permit arrives. The next dossier replaces it immediately if the application has moved on. A skipped read can miss an intermediate pose. Reconnecting never plays a synthetic history. Repeated reads reuse the same elements for a file. CSS transitions run only on changes, and reduced motion presents the same positions and text directly. The existing live region describes each ticket without moving keyboard focus.

See [P8 verification](../p8-evidence.md).

## P9–P11 paperwork, timing and rehearsal

The authorized dossier adds nullable `journey.paperwork` with dispatch, registration, inquiry and notice state. A truncated history cannot supply these facts. The clerk exposes acknowledged objective values for the two named metrics. Zero is a valid value. Selecting a card reveals the receipt, run IDs and source. Approval stops the overdue notice only when the matching cancellation arrives. The paper derives remaining reflection time from the server capture time. Elapsed time grants no completion.

The request observer flushes only buffered step returns together, ordered by discovery. Immediate run binding, step outcomes and the replay key remain unchanged. Reading pauses keep their original IDs. The first Records step holds a real slot and checks for dispatch and independent Compliance work in separate short transactions. The [final review](../final-review.md) records the performance and fallback limits.

## Acceptance

`pnpm check:journey` / `pnpm demo:journey` use the shared versioned definition and native services. The default browser path verifies two actions, worker/browser restart during the wait, real waiting/cancelled traces, all twelve receipts, original-run score targets, one completion, desktop/mobile rendering and keyboard use. A second native scenario covers unavailable signature transport, withdrawal, terminal replay and private evidence. A third resumes review in a fresh run after all four stamps persist and verifies completion without repeating those effects. A separate controlled browser test exercises delayed dispatch, recovery, reverse order, reduced motion and keyboard focus. The prompt tests measure one isolated desktop and five simultaneous visitors including a phone, check one completion per file and verify cross-session denial. The aggregate gate also retains all previous scenarios.

No Cloud connection, public release, live model call, pushing or publishing is part of this slice.
