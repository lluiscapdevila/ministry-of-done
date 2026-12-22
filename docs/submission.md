# Ministry of Done — build-a-thon submission draft

Draft only. The [Production run](p13-evidence.md#production-rerun-on-22-december-2026) used a local worker. Public acceptance remains pending. The [entry form](https://www.inngest.com/12-days-of-workflows#submit) lists 23 December 2026 at 11:59 p.m. ET as the deadline. The [live finale](https://www.inngest.com/12-days-of-workflows/live) starts on 29 December at 1 p.m. ET. Check the build-a-thon terms separately from the daily raffle.

## Pitch

449 of 500 characters. Copy just the following paragraph after verifying the deployed experience.

One checkbox. An entire ministry. Click “Mark as done” and watch six pixel-art departments pass your file around. Legal’s consultant fails twice. “Bill all three,” says the clerk. A minister tries to jump the queue. Five inquiries get one reply. You sign. The Ministry reflects. One box gets ticked. Inngest runs all 12 primitives, Postgres keeps the receipts, and Agent Evals scores the clerk’s explanation. Open “How it works” to inspect your run.

## Submission checklist

| Required field | How to complete it |
|---|---|
| Name, email and company | Enter the participant’s confirmed details directly in the form. Keep them out of source control. |
| LinkedIn profile | Confirm the participant’s HTTPS LinkedIn profile. |
| Deployed URL | Use the public HTTPS desk URL verified from a signed-out browser. |
| GitHub repo URL | Use the public HTTPS repository URL for the tested source. |
| Pitch | Recheck the character limit and use the verified description above. |
| Twelve primitives | Confirm only after reviewing evidence from the deployed workflow. |

Leave the website spam check empty. Save the confirmation privately after submission.

## Demonstration outline

1. Open a clean browser at the future public preview and explain the one-checkbox goal.
2. Select **Mark as done** on the default journey. Let the consultant, queued stamps, minister, permits, inquiries and archive tell the story without extra controls.
3. Select **Sign approval**. The sleeping notice is cancelled, the Ministry reflects, then the checkbox is ticked and the duplicate completion is rejected. Collecting the certificate is optional.
4. Open **How it works** after the explanation is evaluated: show twelve per-case proof receipts and native traces. Explain why concurrency needs contention, priority needs queued backlog and batching needs multiple events.
5. Show clerk variant/run attribution and optional visitor feedback. Label deterministic fixtures and distinguish the verified local worker from the hosted deployment.
6. If time permits, demonstrate withdrawal or another legacy case through the menu. These are supplementary capabilities; the default journey needs only two actions.

## Evidence to retain after release verification

| Material | Local preparation | Public gate |
|---|---|---|
| Desk, mobile and certificate | `pnpm demo:journey` captures the three screens and mobile layout; `pnpm demo:desk guided-desk` retains print/certificate coverage. [Journey evidence](default-journey-evidence.md) records the verified source. | Recapture at exact deployed SHA in an unauthenticated browser. |
| Connect restart and recovery | `pnpm check:release` writes `p6-connect-desk.png` and `p6-connect-traces.json` in its owned `.local/p0_<id>/` directory. They are local Dev Server evidence. | Capture native Cloud trace screenshots for the same workflow/step identities. |
| All primitive scenarios | The [default journey](design/default-journey.md) exercises all twelve in one case, including an auxiliary notice cancellation and a rejected duplicate completion. Earlier versioned runners retain broader failure coverage. | Reproduce all twelve proofs at the deployed SHA, including Cloud experiment and score attribution. |
| Reproducibility | Committed lockfile, release manifest, local verification SHA and [P6 report](p6-evidence.md). | Actual image digest, managed schema level and public repo commit must match the verified release. |
| Recovery | Real local dump/restore, original receipt replay and graceful restart checks. | Managed restore/Cloud history reconciliation and actual host drain rehearsal. |

Generated screenshots, traces, logs and backups remain ignored. Review them for private session IDs/URLs before selecting sanitized publication assets; do not upload test runtime manifests or database dumps. The form has no attachment field. Share only reviewed material in the public README.
