# 0002 Fixture mode and lifecycle limits

Status: accepted P0 configuration decisions, 2026-12-01. Application enforcement begins in P1.

Use deterministic fixture clerks for the first implementation. No live model provider is configured, and the model spending budget is zero. Experiments compare known fixture explanations to verify orchestration and score-call compatibility; their results are not model-quality evidence.

For the eventual application, choose a ten-minute overall lifetime and a five-minute signature window bounded by that lifetime. Start with a two-second database reconciliation interval for missed wake-up signals. P0 demonstrated one-second SDK waits and recovery through persisted probe state; P1 must validate the chosen product limits and exact deadline races.

Support explicit operational replay for seven days while preserving terminal application state. Retain the application, command/effect receipts, reports and feedback for at least 30 days after terminal completion. Unknown or purged application IDs must be rejected; event handlers must not recreate them. Replay never resets a terminal application to a mutable state. An intentional new demonstration creates a new application ID.

Automatic purging is disabled initially. A later cleanup change must prove that active runs and pending outbox messages have drained, retention exceeds the supported replay window, and late events cannot reconstruct deleted state. P0's temporary ledgers are test instrumentation and are removed after the scenario suite; this is separate from application retention.

These are bounded contest-demo policies, not production SLOs. Record a new decision if measured workflow cost, latency or the hosting environment requires changing them.
