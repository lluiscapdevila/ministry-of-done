# P7 — Evidence integrity

Local verification on 2026-12-12 against baseline `S14`. The [journey contract](design/default-journey.md#p7-evidence-contract) defines the player-facing behavior. P7 retains both required actions, the five legacy profiles and all existing native step IDs. No schema, dependency, provider or delivery configuration changed.

## Regressions

Six new cases failed against the baseline. The original implementation could hide a ready listener at overflow, count the same resumed wait twice, accept unrelated batch members or join observations across different coordinators, child runs and attempts.

| Area | Local acceptance evidence |
|---|---|
| Authorized progress | 801 earlier observations hide neither a later scene nor a listener. A missing listener or elapsed deadline disables signing. A different owner cannot read the file. The signed file advances to reflection and readiness clears. Notice cancellation still resolves past the cap. |
| Replay and retries | Replayed returns count once for each run and step. Different runs count separately. Consultation checks two failed attempts and one success in the same child. Saved registration must belong to that child. |
| Work correlation | Queue dispatch requires one coordinator. An unfinished stamp invalidates the interval proof. Permits and permanent rejection match starts to outcomes by run and attempt. A second distinct automatic burst invalidates the single-burst claim. |
| Exact batch | Reject duplicate, extra, unrelated or missing departments and completions from a different run. Require the exact three archive steps in the invocation that recorded the inputs. |
| Presentation | The catalog has no earned count before filing. The room marker follows the active work. A filing scene can show three saved reports without claiming a native batch. The registry distinguishes automatic and visitor activity. Pending evidence changes to unavailable after the bounded window. |
| Overflow | Keep the 800-observation limit and one sentinel row. Withhold badges, partial summaries and run IDs. Automatic reply count is unknown. The certificate and visitor counts still come from business records. |

The focused command below passed **30/30**. The aggregate includes these cases, so the two totals overlap.

```sh
node --import tsx --test tests/journey-proof.test.ts tests/dossier-postgres.integration.ts tests/polling.test.ts
```

## Verification

The source candidate `S46` installed offline with the frozen lockfile in a fresh Git archive. With pinned Node 22.23.5 and pnpm 9.15.0, `pnpm check` passed **200 tests and scenarios in 912.4 seconds**. All 189 Node tests and 11 compatibility scenarios passed with zero failures, cancellations or skips. The final amendment changes Markdown only.

- The two-action Chromium and native Inngest scenario passed in 70.8 seconds including worker restart and browser reload. It earned 12/12 with one registration, three consultant attempts, one matched signature wait, one automatic reply to inquiry five, zero visitor inquiries or replies, one three-member archive batch and two acknowledged fixture scores. The previous stored example counted one logical signature wait twice.
- With signature transport unavailable the file completed once and the wait badge stayed unearned. This scenario also verified withdrawal and private evidence (61.6 seconds). Fresh review after four saved stamps preserved exactly those effects (61.2 seconds).
- Five concurrent visitors, the five legacy profiles, database restore, local Connect and standalone browser/session checks passed. Packaging warned about three deprecated transitive dependencies and a missing `tsc` binary link. Compilation had passed. The production package deliberately excludes TypeScript and passed all three isolated package tests.
- The tested archive, local diagnostics and separate package are under ignored `.local/p7-verified-S46/`. All 191 hashes and 942 internal links verified after relocation. The temporary checkout was removed. All 112 distinct ports from the archived and focused native runtime records were closed at verification.

## Engineering scores

The [fixed v1 rubric](engineering-scorecard.md) measures specific local criteria. Stronger evidence for a criterion already satisfied leaves the score unchanged.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity and manageability | 10/10 | 10/10 | No function over 15. The proof and presentation logic grows to cover additional failure cases. |
| Overall architecture | 10/10 | 10/10 | Same owner-authorized snapshot and transaction boundaries. Diagnostics cannot grant a signature or create a certificate. One additional progress query per default dossier read. |
| Software engineering standards | 9/10 | 9/10 | Ten additional tests and extended browser assertions. Remote CI and public acceptance remain open. |
| Agentic AI engineering readiness | 8/10 | 8/10 | Fixture attribution and objective score checks remain in scope. Cloud attribution and live model quality remain unverified. |

Physical line counts use the established tracked TS, MJS, HTML, CSS and SQL inventory, including whitespace. Runtime grew from 8,239 to 8,384 lines (+145), tests from 5,101 to 5,331 (+230) and scripts from 3,808 to 3,822 (+14). Probes and SQL were unchanged. Total 18,335 → 18,724 (+389).

`pnpm metrics:complexity` measured 647 → 664 runtime functions, 698 → 715 including probes and 438 → 439 in scripts. Maxima held at 15, 15 and 13 respectively. File counts held at 80, 89 and 34. Docker, Inngest Cloud, public deployment and live models were outside this verification.
