import type { Pool, PoolClient } from "pg";
import {
  CommandError,
  type MinistryStore,
  type MinistryTransaction,
} from "../../application/contracts.js";
import { admissionLimits, admitApplication, consumeBudget } from "./admission.js";
import { inTransaction, schemaName } from "./connection.js";
import { findReceipt, record } from "./receipts.js";
import { insertApplication, readApplication, saveApplication } from "./records.js";

export function ministryTransaction(
  client: PoolClient,
  admission: boolean,
  accepting: () => boolean = () => true,
): MinistryTransaction {
  return {
    now: async () => {
      const result = await client.query<{ now: number }>(
        "SELECT floor(extract(epoch FROM clock_timestamp())*1000)::float8 AS now",
      );
      const now = result.rows[0]?.now;
      if (now === undefined) throw new Error("Missing database clock");
      return now;
    },
    lockSession: async (id) =>
      (await client.query("SELECT id FROM sessions WHERE id=$1 FOR UPDATE", [id])).rowCount === 1,
    lockApplication: async (id, sessionId) => {
      const locked = await client.query(
        "SELECT id FROM applications WHERE id=$1 AND ($2::uuid IS NULL OR session_id=$2) FOR UPDATE",
        [id, sessionId ?? null],
      );
      // Read children in a new statement snapshot after acquiring the application lock.
      return locked.rowCount ? readApplication(client, id, sessionId) : undefined;
    },
    currentTrigger: async (id) => {
      const result = await client.query<{ receipt_id: string }>(
        `SELECT receipt_id FROM audit_entries WHERE application_id=$1
         AND kind IN ('requested','recovery_requested') ORDER BY recorded_at DESC LIMIT 1`,
        [id],
      );
      return result.rows[0]?.receipt_id;
    },
    findReceipt: (identity) => findReceipt(client, identity),
    admitCommand: async (sessionId) => {
      if (!admission) return;
      // Consistent global-then-session order; receipt replays bypass new-command admission.
      await consumeBudget(client, "mutations", admissionLimits.mutationsGlobal);
      await consumeBudget(client, `session:${sessionId}`, admissionLimits.mutationsSession);
    },
    insertApplication: async (app) => {
      if (!accepting()) throw new CommandError("intake_unavailable");
      if (admission) await admitApplication(client, app.sessionId);
      await insertApplication(client, app);
    },
    saveApplication: (previous, decision) => saveApplication(client, previous, decision),
    record: (write) => record(client, write),
  };
}
export class PostgresMinistryStore implements MinistryStore {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
    private readonly options: {
      admission: "required" | "test-bypass";
      accepting?: () => boolean;
    } = { admission: "required" },
  ) {
    schemaName(schema);
  }
  transaction<T>(work: (tx: MinistryTransaction) => Promise<T>): Promise<T> {
    return inTransaction(this.pool, this.schema, (client) =>
      work(
        ministryTransaction(client, this.options.admission === "required", this.options.accepting),
      ),
    );
  }
  async createSession(id: string): Promise<void> {
    await inTransaction(this.pool, this.schema, async (client) => {
      await client.query("INSERT INTO sessions(id) VALUES($1)", [id]);
    });
  }
  readApplication(id: string, sessionId: string) {
    return inTransaction(this.pool, this.schema, (client) =>
      readApplication(client, id, sessionId),
    );
  }
}
