import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createCommands } from "../../packages/ministry/src/adapters/commands.js";
import { PostgresMinistryStore } from "../../packages/ministry/src/adapters/postgres/store.js";
import type {
  MinistryStore,
  SessionContext,
} from "../../packages/ministry/src/application/contracts.js";
import { type Application, requestApplication } from "../../packages/ministry/src/domain/model.js";
import { transition } from "../../packages/ministry/src/domain/transitions.js";
import { waitFor } from "../../scripts/local-services.js";

const databaseUrl = process.env.MINISTRY_P1_DATABASE_URL;
const configuredSchema = process.env.MINISTRY_P1_SCHEMA;
if (!databaseUrl || !configuredSchema || !/^p1_[a-f0-9]{32}$/.test(configuredSchema))
  throw new Error("Use pnpm check:postgres for an isolated database");
export const schema: string = configuredSchema;
export const pool = new Pool({
  connectionString: databaseUrl,
  max: 12,
  connectionTimeoutMillis: 3000,
  application_name: schema,
});
export const store = new PostgresMinistryStore(pool, schema, { admission: "test-bypass" });
export const api = createCommands(store);
export const request = (commandId = randomUUID()) => ({
  kind: "request",
  commandId,
  scenario: "standard",
});
export const visitor = (
  kind: "sign" | "withdraw",
  applicationId: string,
  commandId = randomUUID(),
) => ({ kind, applicationId, commandId });
export const effect = (applicationId: string, effectName: string) => ({
  applicationId,
  workflowVersion: "v1",
  effectName,
});
export async function count(table: string, applicationId: string): Promise<number> {
  assert.ok(
    [
      "department_reports",
      "signatures",
      "command_receipts",
      "effect_receipts",
      "audit_entries",
      "outbox",
    ].includes(table),
  );
  const result = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM "${schema}".${table} WHERE application_id=$1`,
    [applicationId],
  );
  return result.rows[0]?.n ?? -1;
}
export async function seed(
  status: "queued" | "reviewing" | "awaiting_signature" | "reflecting",
  session?: SessionContext,
  patch: Partial<Application> = {},
) {
  const owner = session ?? (await api.createSession());
  const now = await store.transaction((tx) => tx.now());
  let application = requestApplication(randomUUID(), owner.sessionId, now - 10000);
  if (status !== "queued")
    application = transition(application, { kind: "begin_review" }, now - 9999).application;
  if (status === "awaiting_signature" || status === "reflecting") {
    for (const department of application.policy.requiredDepartments)
      application = transition(
        application,
        { kind: "record_report", department, approved: true },
        now - 9998,
      ).application;
    application = transition(application, { kind: "finish_review" }, now - 9997).application;
  }
  if (status === "reflecting")
    application = transition(
      application,
      { kind: "sign", sessionId: owner.sessionId },
      now - 9996,
    ).application;
  application = { ...application, ...patch };
  await store.transaction((tx) => tx.insertApplication(application));
  return { owner, application };
}
export function barrier() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
export function pausedWrites() {
  const entered = barrier();
  const resume = barrier();
  const paused: MinistryStore = {
    createSession: (id) => store.createSession(id),
    readApplication: (id, sessionId) => store.readApplication(id, sessionId),
    transaction: (work) =>
      store.transaction((tx) =>
        work({
          ...tx,
          saveApplication: async (before, decision) => {
            await tx.saveApplication(before, decision);
            entered.release();
            await resume.promise;
          },
        }),
      ),
  };
  return { api: createCommands(paused), entered, resume };
}
export async function waitForLock() {
  return waitFor(
    "contending command blocked on an application row",
    async () => {
      const result = await pool.query<{ xact_start: Date }>(
        `SELECT xact_start FROM pg_stat_activity
      WHERE application_name=$1 AND wait_event_type='Lock' AND query LIKE '%SELECT id FROM applications%' ORDER BY xact_start LIMIT 1`,
        [schema],
      );
      return result.rows[0];
    },
    5000,
  );
}
