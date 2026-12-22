# 0009 — Derive office handoffs and dialogue from saved workflow evidence

Accepted for the local desk on 2026-12-13. Extends [decision 0007](0007-p5-playable-desk.md).

## Context

Visitors should be able to follow one file through six departments without opening **How it works**. A browser can miss several steps between reads, and the minister can lose the race for the stamp desk. A fixed animation sequence could show a queue jump that never happened or delay the signature prompt while it catches up.

## Decision

Use the selected file’s existing snapshot and dossier. The [game model](../../packages/ministry/src/ui/game-model.ts) maps the saved status and scene to a room. The [office view](../../packages/ministry/src/ui/game.ts) updates the room outline and accessible location immediately. It animates a handoff only when consecutive observations of the same file move between successive departments.

Choose dialogue once per handoff. The consultant and inquiry jokes require their respective execution proofs. The queue joke follows the recorded lead. With incomplete evidence, use a line that makes no claim about the outcome. Keep the twelve primitive cards and their evidence in **How it works**.

## Consequences

The map adds no workflow steps, commands, polling requests or model calls. The visitor can sign as soon as the paper allows it. A newer location interrupts an exchange, and a repeated read of the same room leaves it alone.

Visitors can miss a joke after a skipped read, reload or file switch. Reduced motion also skips the exchange. The paper and highlighted room remain usable in every case. The [journey contract](../design/default-journey.md#product-and-authority) describes the presentation, and the [browser regression](../../tests/journey.integration.ts) checks restore, repeat reads and interruption.
