# Ministry of Done engineering agreements

Read `docs/design/README.md`, `docs/design/architecture-agreements.md`, `docs/design/implementation-plan.md`, and `docs/design/upstream-standards.md` before changing behavior. The illustrated challenge experience is in `docs/design/illustrated-ministry.md`, with the current presentation in `docs/design/simplified-desk.md`. See `docs/p13-evidence.md` for the Cloud run and its limits. Read `docs/operations.md` before changing release behavior.

## Delivery

- Do not create a remote, push, publish, deploy, or connect this project to Inngest Cloud until the user authorizes it. Local commits are authorized.
- Keep secrets out of commits. Never commit `.env`, `.local`, logs, credentials or generated test evidence.
- Work one plan slice at a time. Record observed gates and unresolved limits in `BUILD_LOG.md` and the phase evidence report; do not call a local check Cloud validation.

## Engineering

- Prefer simple typed modules and explicit interfaces. Domain policies have no SDK, HTTP, database or model-provider dependencies.
- Follow the upstream TypeScript, pnpm and Biome baseline. Recheck installed SDK types when documentation differs.
- Keep native Inngest primitives visible. Stable kebab-case verb step IDs, side effects in durable steps, checkpointing enabled.
- Runtime-validate untrusted input. Database transactions own business invariants; workflow cancellation and memoization do not imply exactly-once side effects.
- Use deterministic fixtures and a shared versioned scenario definition for demonstrations and assertions. Every scenario has a deadline and cleans up only resources it owns.
- `pnpm check` is the aggregate local gate. Include a focused regression scenario for a meaningful failure contract. Do not mask skipped tiers as passing.
- Keep decisions, interfaces and scenario documentation synchronized with code. Record justified standards adaptations explicitly.
