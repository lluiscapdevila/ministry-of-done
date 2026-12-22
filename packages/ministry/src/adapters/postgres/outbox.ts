import type { Pool } from "pg";
import { inTransaction } from "./connection.js";

export const deliveryPolicy = Object.freeze({
  attempts: 3,
  leaseMs: 10000,
  retryMs: 1000,
  stalledMs: 30000,
});
export type OutboundMessage = {
  id: string;
  topic: string;
  payload: unknown;
  lease_token: string;
  attempts: number;
  cycle_attempts: number;
};
export class Outbox {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
  ) {}
  async claim(limit = 5): Promise<OutboundMessage[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 5)
      throw new Error("Invalid outbox claim size");
    return inTransaction(this.pool, this.schema, async (client) => {
      // All paths lock the message before its attempt history. Cleanup is bounded,
      // and competing relays skip each other's rows instead of waiting.
      const expired = await client.query<{ id: string; lease_token: string }>(
        `SELECT id,lease_token FROM outbox WHERE status='leased' AND lease_until<=clock_timestamp()
        ORDER BY lease_until,id FOR UPDATE SKIP LOCKED LIMIT 20`,
      );
      for (const previous of expired.rows) {
        await client.query(
          `UPDATE outbox SET status=CASE WHEN cycle_attempts >= $2 THEN 'blocked' ELSE 'pending' END,
          lease_token=NULL,lease_until=NULL,next_attempt_at=clock_timestamp(),last_error='delivery lease expired' WHERE id=$1`,
          [previous.id, deliveryPolicy.attempts],
        );
        await client.query(
          `UPDATE outbox_attempts SET finished_at=clock_timestamp(),outcome='lease_expired'
          WHERE lease_token=$1 AND finished_at IS NULL`,
          [previous.lease_token],
        );
      }
      const { rows } = await client.query<OutboundMessage>(
        `WITH due AS (
        SELECT id FROM outbox WHERE status='pending' AND next_attempt_at<=clock_timestamp() AND cycle_attempts<$1
        ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT $2)
        UPDATE outbox o SET status='leased',lease_token=gen_random_uuid(),lease_until=clock_timestamp()+$3*interval '1 millisecond',
          attempts=attempts+1,cycle_attempts=cycle_attempts+1 FROM due WHERE o.id=due.id
        RETURNING o.id,o.topic,o.payload,o.lease_token,o.attempts,o.cycle_attempts`,
        [deliveryPolicy.attempts, limit, deliveryPolicy.leaseMs],
      );
      for (const row of rows)
        await client.query(
          "INSERT INTO outbox_attempts(message_id,attempt,lease_token) VALUES($1,$2,$3)",
          [row.id, row.attempts, row.lease_token],
        );
      return rows;
    });
  }
  async acknowledge(message: OutboundMessage): Promise<boolean> {
    return inTransaction(this.pool, this.schema, async (client) => {
      const result = await client.query(
        `UPDATE outbox SET status='sent',sent_at=clock_timestamp(),lease_token=NULL,lease_until=NULL
        WHERE id=$1 AND status='leased' AND lease_token=$2 AND lease_until>clock_timestamp()`,
        [message.id, message.lease_token],
      );
      if (!result.rowCount) return false;
      await client.query(
        "UPDATE outbox_attempts SET finished_at=clock_timestamp(),outcome='accepted' WHERE lease_token=$1",
        [message.lease_token],
      );
      return true;
    });
  }
  async fail(message: OutboundMessage): Promise<boolean> {
    return inTransaction(this.pool, this.schema, async (client) => {
      const result = await client.query(
        `UPDATE outbox SET status=CASE WHEN cycle_attempts >= $3 THEN 'blocked' ELSE 'pending' END,
        next_attempt_at=clock_timestamp()+$4*interval '1 millisecond',lease_token=NULL,lease_until=NULL,last_error='event acceptance unconfirmed'
        WHERE id=$1 AND status='leased' AND lease_token=$2 AND lease_until>clock_timestamp()`,
        [
          message.id,
          message.lease_token,
          deliveryPolicy.attempts,
          deliveryPolicy.retryMs * message.cycle_attempts,
        ],
      );
      if (!result.rowCount) return false;
      await client.query(
        "UPDATE outbox_attempts SET finished_at=clock_timestamp(),outcome='unconfirmed' WHERE lease_token=$1",
        [message.lease_token],
      );
      return true;
    });
  }
  async redrive(id: string): Promise<boolean> {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid outbox ID");
    return inTransaction(this.pool, this.schema, async (client) => {
      const result = await client.query<{ attempts: number }>(
        `UPDATE outbox SET status='pending',cycle_attempts=0,next_attempt_at=clock_timestamp()
        WHERE id=$1 AND status='blocked' RETURNING attempts`,
        [id],
      );
      if (result.rows[0])
        await client.query(
          "INSERT INTO outbox_redrives(message_id,previous_attempts) VALUES($1,$2)",
          [id, result.rows[0].attempts],
        );
      return result.rowCount === 1;
    });
  }
  async health() {
    return inTransaction(this.pool, this.schema, async (client) => {
      const { rows } = await client.query<{
        blocked: number;
        stalled: number;
        recovery_blocked: number;
      }>(
        `SELECT
        (SELECT count(*)::int FROM outbox WHERE status='blocked') AS blocked,
        (SELECT count(*)::int FROM outbox WHERE status IN('pending','leased') AND created_at<statement_timestamp()-$1*interval '1 millisecond') AS stalled,
        (SELECT count(*)::int FROM workflow_progress p JOIN applications a ON a.id=p.application_id WHERE p.recovery_blocked AND a.terminal_at IS NULL) AS recovery_blocked`,
        [deliveryPolicy.stalledMs],
      );
      return rows[0] ?? { blocked: 0, stalled: 0, recovery_blocked: 0 };
    });
  }
}
