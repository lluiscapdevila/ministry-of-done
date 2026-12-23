import type { OutboundMessage, Outbox } from "./postgres/outbox.js";

export type Publisher = (message: OutboundMessage) => Promise<void>;
export class OutboxRelay {
  constructor(
    private readonly outbox: Outbox,
    private readonly publish: Publisher,
  ) {}
  async tick(): Promise<void> {
    const messages = await this.outbox.claim();
    const outcomes = await Promise.allSettled(
      messages.map(async (message) => {
        try {
          await this.publish(message);
          await this.outbox.acknowledge(message);
        } catch {
          await this.outbox.fail(message);
        }
      }),
    );
    // Shutdown waits on this tick. A failed retry write must not orphan sibling sends.
    const failure = outcomes.find((outcome) => outcome.status === "rejected");
    if (failure) throw failure.reason;
  }
}
