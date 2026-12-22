# 0014 — Bound the consultant retries and reject superseded failures

Accepted on 22 December 2026. Extends [the delivery and recovery decision](0004-p2-durable-desk.md).

In the first Cloud fixture run, Legal stopped waiting after 25 seconds. The consultant completed after 61 seconds. Recovery reissued the review and obtained a signature. The original parent then exhausted its retries and failed the signed case during reflection.

The two scripted connection failures now use Inngest's [RetryAfterError](https://www.inngest.com/docs/features/inngest-functions/error-retries/inngest-errors) to request a three-second delay each. This leaves room for scheduling within the existing invoke window. It does not guarantee a start time. Real errors retain their existing handling. Keep two retries, one durable registration, the database attempt budget and strict single-run proof checks.

Each default journey failure carries the receipt of its original request or resume event. Under the same application lock that serializes recovery, compare it with the most recent request or recovery receipt. Recovery requests are separated by the stall interval. An older trigger yields a replayable invalid-state receipt without changing the application or emitting a failure. The current trigger can still fail the case. Signing and department reports do not transfer ownership.

A recovered case can complete without qualifying for 12/12. Duplicate executions remain visible. Never merge attempts from separate runs to manufacture a proof.
