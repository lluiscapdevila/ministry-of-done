import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { Explanation } from "../../application/clerk-contracts.js";

export const explanationColumns = `id, application_id AS "applicationId", original_run_id AS "originalRunId", variant,
experiment_version AS "experimentVersion", mode, facts, fixture, status, output, failure, attribution_failed AS "attributionFailed", experiment_ref AS "experimentRef"`;
export async function readExplanation(
  client: PoolClient,
  id: string,
  lock = false,
): Promise<Explanation> {
  const row = (
    await client.query<Explanation>(
      `SELECT ${explanationColumns} FROM clerk_explanations WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
      [id],
    )
  ).rows[0];
  if (!row) throw new Error("Missing clerk explanation");
  return row;
}
export async function enqueueScore(
  client: PoolClient,
  explanation: Explanation,
  receiptId: string,
  metric: string,
  value: number,
) {
  const id = randomUUID();
  const inserted = await client.query(
    `INSERT INTO clerk_scores(id,explanation_id,metric,value) VALUES($1,$2,$3,$4) ON CONFLICT(explanation_id,metric) DO NOTHING RETURNING id`,
    [id, explanation.id, metric, value],
  );
  if (!inserted.rowCount) return;
  await client.query(
    `INSERT INTO outbox(id,application_id,receipt_id,topic,payload,created_at)
    VALUES($1,$2,$3,$4,$5,clock_timestamp())`,
    [
      randomUUID(),
      explanation.applicationId,
      receiptId,
      `ministry/clerk.score.${metric}`,
      JSON.stringify({ applicationId: explanation.applicationId, scoreId: id }),
    ],
  );
}
