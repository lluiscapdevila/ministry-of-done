import type { Pool } from "pg";
import { policyV1 } from "../packages/ministry/src/domain/model.js";

// Synthetic retained history: terminal applications, expired credentials and sent delivery.
export async function seedHistory(pool: Pool, schema: string, from: number, through: number) {
  const sql = (query: string, values: unknown[] = []) =>
    pool.query(query.replaceAll("@", `"${schema}".`), values);
  await sql(
    `INSERT INTO @sessions(id,created_at)
    SELECT md5('history-session-'||n)::uuid,statement_timestamp()-interval '2 days'
    FROM generate_series($1::int,$2::int) n`,
    [from, through],
  );
  await sql(
    `INSERT INTO @session_credentials(session_id,credential_hash,expires_at)
    SELECT md5('history-session-'||n)::uuid,repeat(md5('history-token-'||n),2),
      statement_timestamp()-interval '1 day' FROM generate_series($1::int,$2::int) n`,
    [from, through],
  );
  await sql(
    `INSERT INTO @applications(id,session_id,scenario,policy,workflow_version,status,version,
      created_at,overall_due_at,terminal_at)
    SELECT md5('history-app-'||n)::uuid,md5('history-session-'||n)::uuid,'standard',$3,'v2','withdrawn',2,
      statement_timestamp()-interval '2 days',statement_timestamp()-interval '47 hours',
      statement_timestamp()-interval '2 days'+interval '1 second'
    FROM generate_series($1::int,$2::int) n`,
    [from, through, JSON.stringify(policyV1)],
  );
  await sql(
    `INSERT INTO @audit_entries(receipt_id,application_id,kind,outcome,from_status,to_status,application_version,recorded_at)
    SELECT md5('history-receipt-'||n)::uuid,md5('history-app-'||n)::uuid,'withdrawn','accepted','queued','withdrawn',2,
      statement_timestamp()-interval '2 days' FROM generate_series($1::int,$2::int) n`,
    [from, through],
  );
  await sql(
    `INSERT INTO @outbox(id,application_id,receipt_id,topic,payload,created_at,status,sent_at)
    SELECT md5('history-outbox-'||n)::uuid,md5('history-app-'||n)::uuid,md5('history-receipt-'||n)::uuid,
      'ministry/application.withdrawn','{}',statement_timestamp()-interval '2 days','sent',statement_timestamp()-interval '2 days'
    FROM generate_series($1::int,$2::int) n`,
    [from, through],
  );
  await sql(
    `INSERT INTO @workflow_progress(application_id,recovery_blocked)
    SELECT md5('history-app-'||n)::uuid,true FROM generate_series($1::int,$2::int) n`,
    [from, through],
  );
  for (const table of [
    "applications",
    "sessions",
    "session_credentials",
    "outbox",
    "workflow_progress",
  ])
    await sql(`VACUUM (ANALYZE) @${table}`);
}

export type QueryPlan = {
  "Node Type": string;
  "Relation Name"?: string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  "Rows Removed by Index Recheck"?: number;
  "Shared Hit Blocks": number;
  "Shared Read Blocks": number;
  Plans?: QueryPlan[];
};
export function scans(plan: QueryPlan): QueryPlan[] {
  return [...(plan["Relation Name"] ? [plan] : []), ...(plan.Plans ?? []).flatMap(scans)];
}
