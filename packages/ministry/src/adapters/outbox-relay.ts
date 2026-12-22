import type { OutboundMessage, Outbox } from "./postgres/outbox.js";

export type Publisher = (message: OutboundMessage) => Promise<void>;
export class OutboxRelay {
  constructor(
    private readonly outbox: Outbox,
    private readonly publish: Publisher,
  ) {}
  async tick(): Promise<void> {
    const messages = await this.outbox.claim();
    await Promise.all(
      messages.map(async (message) => {
        try {
          await this.publish(message);
          await this.outbox.acknowledge(message);
        } catch {
          await this.outbox.fail(message);
        }
      }),
    );
  }
}
