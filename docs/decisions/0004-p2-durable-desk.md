# 0004 — Durable desk, leased delivery and database-owned recovery

Status: accepted for local P2, 2026-12-01. Implements A2–A6 and the P2 portion of A8. Cloud and public deployment remain deferred.

## Context and decision

Accepting a browser request and publishing an event cannot be one transaction. A workflow step can commit a report and crash before Inngest records its result. A signature can arrive before a listener exists, and a scheduler can wake before the database clock reaches a deadline. These windows must preserve the same business outcome and remain observable.

Keep the P1 application/receipt transaction as authority. Add an additive migration for session credentials, shared admission counters, delivery leases/attempts/redrives, and workflow recovery progress. Keep the original P1 migration unchanged and checksum-verified. A minimal browser projection displays persisted state; it never owns a second checkbox flag.

The P2 workflow records three deterministic approved reports in separate native durable steps, joins them through the domain policy, waits for a signature, sleeps until reflection and asks the domain to complete. The P2 local runner executes the compiled worker and spaces SDK retries five seconds apart (initial attempt plus two retries); the P0 probes retain their one-second interval. A one-second interval was observed to exhaust all attempts during a roughly five-second worker restart. This is a bounded local restart envelope, not indefinite outage tolerance. Separate department functions, fan-out and the other contest primitives remain P3. `onFailure` uses the failed original event/run identity and records a guarded failure; it cannot overwrite a terminal application.

## Delivery and recovery

- A relay transaction locks at most five due messages using `FOR UPDATE SKIP LOCKED`, increments the attempt count and assigns a random ten-second lease token. Event publication happens after commit.
- Acknowledgement/failure requires the current token and an unexpired lease. Expiry cleanup locks messages before attempt history, matching acknowledgement lock order, and skips locked rows. Attempt history distinguishes acceptance, uncertainty and expired leases.
- Three relay claim attempts exhaust automatic delivery. Backoff is one then two seconds; every SDK HTTP request has a three-second timeout, and the SDK may retry within a claim. This is bounded delivery, not exactly-once publication. Duplicate accepted events retain the original outbox ID; database receipts protect local effects independently of provider deduplication.
- Blocked messages remain in storage. The local operator CLI reads only an explicitly named owned runtime manifest, redrives the original message ID and appends an audit row. It has no visitor route. Readiness reports blocked messages, pending/leased messages older than thirty seconds, and exhausted active recovery.
- Every two seconds, recovery checks at most twenty overdue applications and twenty stalled applications. Thirty seconds without an observed worker can enqueue a versioned resume intent, but only when prior outbox intent is sent. Up to five recovery generations are allowed per application. Later worker progress clears a stale blocked indicator without replenishing the generation budget; overdue applications still expire.
- The signature loop uses fresh, distinct durable read/wait IDs, two-second waits and at most 160 iterations. The event is a hint; the persisted signature/deadline is authoritative. Both policy and workflow versions are part of event correlation.
- Reflection has up to three deadline observations, each with a distinct stable completion-effect identity and a native absolute sleep one second later than the previous observation. A `not_due` receipt remains immutable. A subsequent observation can complete after the deadline; it never reuses a rejected intent as a successful one. Exhaustion records a guarded budget failure. This handles the sub-second early wake observed with the pinned local scheduler.

Native Inngest operations stay visible in the workflow. No local scheduler or generic orchestration framework is introduced. Short database transactions never span a durable wait, file-based test pause or event publication.

## Browser and admission boundary

The server issues a random 256-bit opaque session token and stores its SHA-256 hash with a one-hour expiry. The browser receives a `__Host-` Secure/HttpOnly/SameSite=Strict cookie. Chromium's localhost exception is verified with the actual cookie jar and a successful authenticated reload. The application binds loopback and accepts the configured localhost Host/Origin. Cloud HTTPS, proxies and other browser engines are not validated here.

The UI establishes and confirms the session before allowing its first command. An uncertain command is retained with the same UUID across reload; credentials are never stored in localStorage. If a replacement session is issued, an old pending command cannot silently replay as a new owner. Responses omit the owner identifier, are `no-store`, and render text with `textContent`.

Bodies are strict and limited to 8 KiB. No visitor can provide trusted workflow actions, arbitrary scenarios, fault settings, reset commands or outbox IDs. The local Inngest Serve route rejects browser-originated requests; it is a local service boundary, not a claim of production authentication.

Shared Postgres limits: twenty active applications globally, two per session, thirty new applications per minute, sixty new sessions per minute, one hundred live credentials, six hundred new commands per minute globally and sixty per session. Command admission happens after authorized receipt replay, in the same transaction. A lost-response retry still returns the original receipt at capacity. These are bounded business-admission controls; production traffic shaping and retention operations remain later release work.

## Consequences and evidence

The relay, recovery and browser tests add real Postgres, Dev Server and Chromium dependencies to the aggregate gate. Playwright 1.65.1 is pinned; browser compilation remains a separate TypeScript project. The upstream native API, Express/static UI, Biome, lockfile and aggregate-check conventions remain in force.

File-based failure hooks exist only under an explicitly enabled private local harness directory. They can pause after a committed assessment or before a wait, lose a publication acknowledgement after actual acceptance, make signature transport unavailable for one application, and exhaust a fixture assessment's SDK retries. No public request enables them. Test cleanup owns its schemas/process groups and preserves only ignored evidence files.

[P2 evidence](../p2-evidence.md) records the observed guarantees and gaps. Worker restart tests preserve PostgreSQL and the Dev Server process; they do not prove Dev Server restart persistence or Cloud deployment continuity.
