# Three-screen Ministry desk

Accepted presentation scope, 2026-12-01. Implements the approved desktop arrival, signature and completion designs. This supersedes the always-visible office/primitive layout in [the illustrated Ministry agreement](illustrated-ministry.md); its authority, capability and verification contracts remain in force.

## Main interaction

| Saved state | Paper and meaningful actions |
|---|---|
| No application | “One small task.”, unticked Done, **Mark as done**. The complete Ministry journey is selected by default. |
| Queued/reviewing | Waiting copy and **Withdraw application**. No invented percentage or client timer. |
| Awaiting signature | “Your signature, please.”, actual department stamps, signature deadline, **Sign approval** and quiet **Withdraw application**. |
| Reflecting | Recorded signature, real reflection deadline and withdrawal. |
| Completed | “Officially, done.”, checked Done, **Collect certificate** once receipt-derived evidence is available, plus [Play again](../decisions/0015-replay.md). |
| Rejected/withdrawn/expired/failed | Explicit closed outcome, unticked Done and **New application**. |
| Unconfirmed command | **Retry last request** reuses the saved command ID, including across reload. It is exposed outside dialogs. |

The office takes the larger column with the speaker underneath. The paper is a compact action panel. The full-width **How it works** button sits below the dialogue. Its twelve lights follow the primitive catalog in order. Only saved proofs light them, and only a completed file with all twelve proofs turns the button gold. See [the presentation decision](../decisions/0017-office-dialogue.md). At widths of 880 px and below the map sits above the paper. Its green FILE HERE badge and room outline reflect the current file, independently of any department selected in How it works. The location is announced as text. Reduced motion skips the transition. The menu, detailed explorer and twelve primitive cards remain available without extra steps on the paper.

## Jury refinements

[ADR 0016](../decisions/0016-jury-desk.md) adds the five-stage tracker and
per-file proof count. The cabinet and trying to tick the empty box are optional
local interactions. The Ministry’s response never changes the application.
Only **Start application** inside Other cases uses the selected profile.
The main button always starts the complete journey, including after rejection.
When signing becomes available, **Return to sign** closes the current dialog
and focuses the action. It cannot approve anything.

The green pencil button is the only control that signs. After 15 seconds of
continuous availability, a silent amber summons appears in the corridor.
Activating it brings the signature into view and focuses it. The button and
dialog shortcut pulse briefly unless reduced motion is enabled. The reminder
stays visible until the action becomes unavailable or the application changes.
This timer belongs to the current page. It never advances the file or affects
the workflow’s separate overdue notice.

The certificate leads the completed case file. Its work summary comes from
saved counts and timestamps. See [local checks and UX details](../jury-experience.md).

## Secondary views

Native modal dialogs preserve keyboard modality and Escape behavior; opening from the menu returns focus to the menu toggle on close. Collecting returns focus to the collection action. A disappeared action falls back to the paper heading. New file selection or session loss closes private dialogs; stale certificate/evidence content is cleared.

- **Case file:** saved status, progress, department records, inquiry, receipt-derived printable certificate, fixture-clerk explanation/feedback and audit timeline. Collect certificate opens this view at its certificate heading.
- **Other cases:** all five existing fixed profiles and the existing intake command. Starting another file is allowed only after the current file is terminal. No active file is reset.
- **[How it works](../decisions/0019-operations-room.md)** opens the Operations Room with the five-stage route, all twelve native primitives, their source/API/scenario metadata, six explorable departments, follow-file projection, counters and per-file observations. “Implemented in code” remains distinct from runtime verification. Exploration sends no business command; fixture/Cloud limitations remain visible here and in the certificate/clerk record.

## Implementation boundaries and acceptance

The pure paper model projects existing statuses into presentation copy/actions. Navigation owns only menu/dialog behavior. The established client retains commands, session ownership, generation/version fences, polling and stored retry identity. Existing workflow functions, transactions, DTOs and scenario definitions remain unchanged. Two new browser modules are explicitly included in the existing HTTP asset allowlist; no dependencies or framework are added.

Acceptance retains real local workflow, lost-response retry, inquiry, rejection, withdrawal/reflection, reload, stale-read, isolated visitors, feedback and package/Connect coverage. Browser checks additionally exercise the three main actions, all five profile options, menu keyboard/Escape behavior, inert dialog background, focus return, certificate collection, private-view clearing, six-room/12-card read-only exploration, 390px mobile layout, reduced motion and certificate printing. Unit tests guard status/action mapping and unsuccessful terminal outcomes. The aggregate local gate remains `pnpm check`.

See [implementation evidence](../simplified-desk-evidence.md) for scores, measurements and observed validation. No push, publication or Cloud operation is authorized.

## Session recovery and polling agreement — 2026-12-07

A current read or command returning 401 immediately locks intake, clears the private file/dialogs and saved retry, and invalidates older reads. The browser then creates or resumes a session and confirms its cookie with a session read before unlocking intake. An old command is never replayed under the replacement identity. Failed restoration leaves intake locked with an explicit reload instruction. A missing file (404) clears that file without replacing a valid session. Startup uses the same confirmation contract; same-session uncertain retries retain their existing command ID.

One browser scheduler owns dossier reads. Visible active work polls 500 ms after each read; settled terminal files reconcile every 10 seconds. Completion remains active while certificate evidence, delivery, clerk attribution or expected score acknowledgements are pending. Legacy v1 completion and exhausted diagnostics do not wait for nonexistent work. Blocked diagnostics remain observable through slow reconciliation; inquiry/reply counts are not used to infer pending work because debounce may collapse inquiries.

Hidden documents schedule no new reads; an already-started read may finish. Returning to the document and finishing a command request a fresh read, coalescing requests during an in-flight read into one follow-up. Unavailable reads back off from one second to a 15-second ceiling; a successful read restores the state-based interval. Generation/version fences still reject stale replies, including 401s from before a command. No business transition depends on a browser timer.

The focused `session-recovery` and `adaptive-polling` scenarios use the existing deadline/cleanup harness and real local services. [Recovery evidence](../session-polling-evidence.md) records acceptance and limitations.
