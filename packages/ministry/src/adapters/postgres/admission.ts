import type { PoolClient } from "pg";
import { CommandError } from "../../application/contracts.js";

export const admissionLimits = Object.freeze({
  activeGlobal: 20,
  activeSession: 2,
  requestsPerMinute: 30,
  sessionsPerMinute: 60,
  liveSessions: 100,
  mutationsGlobal: 600,
  mutationsSession: 60,
});

export async function lockAdmission(client: PoolClient) {
  await client.query("SELECT id FROM admission_guard WHERE id=1 FOR UPDATE");
}
export async function admitApplication(client: PoolClient, sessionId: string): Promise<void> {
  await lockAdmission(client);
  // Only threshold decisions are needed. Sample database time after acquiring the guard.
  const { rows } = await client.query<{ active: number; owned: number; recent: number }>(
    `SELECT
    (SELECT count(*)::int FROM (SELECT 1 FROM applications WHERE terminal_at IS NULL LIMIT $2) active) AS active,
    (SELECT count(*)::int FROM (SELECT 1 FROM applications WHERE terminal_at IS NULL AND session_id=$1 LIMIT $3) owned) AS owned,
    (SELECT count(*)::int FROM (SELECT 1 FROM applications WHERE created_at>statement_timestamp()-interval '1 minute' LIMIT $4) recent) AS recent`,
    [
      sessionId,
      admissionLimits.activeGlobal,
      admissionLimits.activeSession,
      admissionLimits.requestsPerMinute,
    ],
  );
  const counts = rows[0];
  if (
    !counts ||
    counts.active >= admissionLimits.activeGlobal ||
    counts.owned >= admissionLimits.activeSession ||
    counts.recent >= admissionLimits.requestsPerMinute
  )
    throw new CommandError("limit_exhausted");
}
export async function consumeBudget(
  client: PoolClient,
  scope: string,
  limit: number,
): Promise<void> {
  const result = await client.query<{ used: number }>(
    `INSERT INTO request_budgets(scope,window_start,used)
    VALUES($1,clock_timestamp(),1) ON CONFLICT(scope) DO UPDATE SET
    used=CASE WHEN request_budgets.window_start<=clock_timestamp()-interval '1 minute' THEN 1 ELSE request_budgets.used+1 END,
    window_start=CASE WHEN request_budgets.window_start<=clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE request_budgets.window_start END RETURNING used`,
    [scope],
  );
  if ((result.rows[0]?.used ?? Infinity) > limit) throw new CommandError("limit_exhausted");
}
