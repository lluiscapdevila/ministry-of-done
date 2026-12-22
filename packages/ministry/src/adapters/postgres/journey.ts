import { setTimeout as delay } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import type { ExecutionRecord } from "../../ui/journey-contracts.js";
import { inTransaction } from "./connection.js";

export type Observation = Omit<ExecutionRecord, "at">;
const columns = `application_id AS "applicationId",run_id AS "runId",function_id AS "functionId",
step_id AS "stepId",kind,attempt,detail,floor(extract(epoch FROM recorded_at)*1000)::float8 AS at`;
export const journeyRecordLimit = 800;
export function readJourneyRecords(tx: PoolClient, id: string) {
  return tx.query<ExecutionRecord>(
    `SELECT ${columns} FROM journey_execution WHERE application_id=$1 ORDER BY recorded_at,run_id,step_id,kind LIMIT $2`,
    [id, journeyRecordLimit + 1],
  );
}
export async function readJourneyProgress(tx: PoolClient, id: string) {
  const {
    rows: [progress],
  } = await tx.query<{ scene: string; signatureReady: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM journey_execution WHERE application_id=$1
      AND function_id='journey-v1' AND kind='fact' AND step_id='signature-ready') AS "signatureReady",
      coalesce((SELECT step_id FROM journey_execution WHERE application_id=$1
        AND function_id='journey-v1' AND kind='scene'
        ORDER BY recorded_at DESC,run_id DESC,step_id DESC LIMIT 1),'copies') AS scene`,
    [id],
  );
  if (!progress) throw new Error("Missing journey progress");
  return progress;
}
export class JourneyLog {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
  ) {}
  async record(row: Observation) {
    await inTransaction(this.pool, this.schema, async (tx) => {
      await tx.query(
        `INSERT INTO journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
         SELECT id,$2,$3,$4,$5,$6,$7 FROM applications WHERE id=$1 AND scenario='ministry-journey-v1'
         ON CONFLICT DO NOTHING`,
        [
          row.applicationId,
          row.runId,
          row.functionId,
          row.stepId,
          row.kind,
          row.attempt,
          JSON.stringify(row.detail),
        ],
      );
    });
  }
  async recordReturns(rows: readonly (Observation & { kind: "returned" })[]) {
    if (!rows.length) return;
    await inTransaction(this.pool, this.schema, async (tx) => {
      await tx.query(
        `INSERT INTO journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
         SELECT a.id, r->>'runId', r->>'functionId', r->>'stepId', 'returned',
                (r->>'attempt')::int, r->'detail'
         FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS batch(r, position)
         JOIN applications a ON a.id=(r->>'applicationId')::uuid
         WHERE a.scenario='ministry-journey-v1'
         ORDER BY position ON CONFLICT DO NOTHING`,
        [JSON.stringify(rows)],
      );
    });
  }
  async hasNoticeCancellation(id: string) {
    return inTransaction(
      this.pool,
      this.schema,
      async (tx) =>
        (
          await tx.query(
            "SELECT 1 FROM journey_execution WHERE application_id=$1 AND function_id='journey-notice-v1' AND kind='cancelled' LIMIT 1",
            [id],
          )
        ).rowCount === 1,
    );
  }
  async cancelled(runId: string) {
    return inTransaction(this.pool, this.schema, async (tx) => {
      await tx.query(
        `INSERT INTO journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
         SELECT application_id,run_id,function_id,'','cancelled',0,'{}'::jsonb
         FROM journey_execution WHERE run_id=$1 AND function_id='journey-notice-v1' AND kind='run'
         ON CONFLICT DO NOTHING`,
        [runId],
      );
    });
  }
  scene(id: string, runId: string, scene: string) {
    return this.record({
      applicationId: id,
      runId,
      functionId: "journey-v1",
      stepId: scene,
      kind: "scene",
      attempt: 0,
      detail: {},
    });
  }
  fact(id: string, runId: string, name: string, detail: Record<string, unknown> = {}) {
    return this.record({
      applicationId: id,
      runId,
      functionId: "journey-v1",
      stepId: name,
      kind: "fact",
      attempt: 0,
      detail,
    });
  }
  async has(id: string, name: string) {
    return inTransaction(
      this.pool,
      this.schema,
      async (tx) =>
        (
          await tx.query(
            "SELECT 1 FROM journey_execution WHERE application_id=$1 AND step_id=$2 AND kind='fact' LIMIT 1",
            [id, name],
          )
        ).rowCount === 1,
    );
  }
  // Bounded fixture work occupies an active step; a durable sleep would release concurrency.
  async holdDesk(id: string) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const ready = await inTransaction(this.pool, this.schema, (tx) =>
        tx.query(
          `SELECT 1 FROM journey_execution WHERE application_id=$1
           AND function_id='journey-v1' AND kind='fact' AND step_id='queue-dispatched'
           AND recorded_at < clock_timestamp() - interval '1.5 seconds'
           AND EXISTS (SELECT 1 FROM journey_execution WHERE application_id=$1
             AND function_id='journey-stamp-v1' AND step_id='stamp-paper' AND kind='completed'
             AND detail->>'department'='compliance' AND detail->>'job'='other') LIMIT 1`,
          [id],
        ),
      );
      if (ready.rowCount) return;
      await delay(250);
    }
    // An unavailable diagnostic cannot veto an already dispatched application.
    if (!(await this.has(id, "queue-dispatched")))
      throw new Error("Stamp desk dispatch deadline exceeded");
  }
}
