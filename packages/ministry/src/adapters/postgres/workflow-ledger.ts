import type { Pool } from "pg";
import { CommandError } from "../../application/contracts.js";
import type { Application, Department } from "../../domain/model.js";
import { inTransaction } from "./connection.js";
import { readApplication } from "./records.js";

type WorkKind = "consultant" | "stamp" | "permit" | "validation";
export type WorkIdentity = { applicationId: string; kind: WorkKind; jobKey: string; runId: string };
export type WorkStart =
  | { state: "cached" }
  | { state: "exhausted" }
  | { state: "busy"; retryAt: Date }
  | { state: "started"; id: string; ordinal: number };
export class WorkflowLedger {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
  ) {}
  async application(id: string): Promise<Application> {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const app = await readApplication(tx, id);
      if (!app) throw new CommandError("not_found");
      if (app.workflowVersion !== "v2") throw new CommandError("version_conflict");
      return app;
    });
  }
  async begin(work: WorkIdentity): Promise<WorkStart> {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const locked = await tx.query(
        "SELECT id FROM applications WHERE id=$1 AND workflow_version='v2' FOR UPDATE",
        [work.applicationId],
      );
      if (!locked.rowCount) throw new CommandError("not_found");
      const key = [work.applicationId, work.kind, work.jobKey];
      if (
        (
          await tx.query(
            "SELECT 1 FROM work_effects WHERE application_id=$1 AND kind=$2 AND job_key=$3",
            key,
          )
        ).rowCount
      )
        return { state: "cached" };
      const active = (
        await tx.query<{ retry_at: Date }>(
          "SELECT lease_expires_at AS retry_at FROM work_attempts WHERE application_id=$1 AND kind=$2 AND job_key=$3 AND outcome='running' AND lease_expires_at>clock_timestamp()",
          key,
        )
      ).rows[0];
      if (active) return { state: "busy", retryAt: active.retry_at };
      await tx.query(
        "UPDATE work_attempts SET outcome='abandoned',finished_at=clock_timestamp() WHERE application_id=$1 AND kind=$2 AND job_key=$3 AND outcome='running'",
        key,
      );
      const count =
        (
          await tx.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM work_attempts WHERE application_id=$1 AND kind=$2 AND job_key=$3",
            key,
          )
        ).rows[0]?.n ?? 0;
      if (count >= 3) return { state: "exhausted" };
      const row = (
        await tx.query<{ id: string; ordinal: number }>(
          "INSERT INTO work_attempts(application_id,kind,job_key,ordinal,run_id,lease_expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+$6*interval '1 second') RETURNING id,ordinal",
          [...key, count + 1, work.runId, work.kind === "stamp" ? 35 : 5],
        )
      ).rows[0];
      if (!row) throw new Error("Missing work attempt");
      return { state: "started", ...row };
    });
  }
  async finish(id: string, succeeded: boolean): Promise<boolean> {
    return inTransaction(this.pool, this.schema, async (tx) => {
      // Match begin's application → attempt lock order, including success versus reclaim.
      await tx.query(
        "SELECT a.id FROM applications a JOIN work_attempts w ON w.application_id=a.id WHERE w.id=$1 FOR UPDATE OF a",
        [id],
      );
      const attempt = await tx.query<{ application_id: string; kind: WorkKind; job_key: string }>(
        `UPDATE work_attempts SET finished_at=clock_timestamp(),outcome=$2
        WHERE id=$1 AND outcome='running' AND lease_expires_at>clock_timestamp() RETURNING application_id,kind,job_key`,
        [id, succeeded ? "succeeded" : "failed"],
      );
      const row = attempt.rows[0];
      if (row && succeeded)
        await tx.query(
          "INSERT INTO work_effects(application_id,kind,job_key) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [row.application_id, row.kind, row.job_key],
        );
      return row !== undefined;
    });
  }
  async observe(applicationId: string, runId: string, stepId: string, value: unknown) {
    await inTransaction(this.pool, this.schema, async (tx) => {
      await tx.query(
        "INSERT INTO workflow_observations(application_id,run_id,step_id,value) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [applicationId, runId, stepId, JSON.stringify(value)],
      );
    });
    return value;
  }
  async reply(applicationId: string, runId: string): Promise<number> {
    return inTransaction(this.pool, this.schema, async (tx) => {
      // Intake uses the same application lock: select the newest committed intent,
      // regardless of the order in which the broker delivered hints.
      await tx.query("SELECT id FROM applications WHERE id=$1 FOR UPDATE", [applicationId]);
      const latest = (
        await tx.query<{ sequence: number }>(
          "SELECT sequence FROM inquiries WHERE application_id=$1 ORDER BY sequence DESC LIMIT 1",
          [applicationId],
        )
      ).rows[0];
      if (!latest) throw new CommandError("not_found");
      await tx.query(
        "INSERT INTO inquiry_replies(application_id,sequence,run_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [applicationId, latest.sequence, runId],
      );
      return latest.sequence;
    });
  }
  async batch(applicationId: string, runId: string, size: number) {
    await inTransaction(this.pool, this.schema, async (tx) => {
      await tx.query(
        "INSERT INTO archive_batches(run_id,application_id,input_count) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [runId, applicationId, size],
      );
    });
  }
  async archive(applicationId: string, department: Department, runId: string) {
    await inTransaction(this.pool, this.schema, async (tx) => {
      const report = await tx.query(
        "SELECT 1 FROM department_reports WHERE application_id=$1 AND department_id=$2 AND approved",
        [applicationId, department],
      );
      if (!report.rowCount) throw new CommandError("invalid_input");
      await tx.query(
        `INSERT INTO archived_reports(application_id,department_id,first_batch)
        SELECT application_id,department_id,$3 FROM department_reports WHERE application_id=$1 AND department_id=$2
        ON CONFLICT DO NOTHING`,
        [applicationId, department, runId],
      );
    });
  }
  async effectKeys(applicationId: string, kind: "stamp" | "permit") {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const result = await tx.query<{ job_key: string }>(
        "SELECT job_key FROM work_effects WHERE application_id=$1 AND kind=$2 ORDER BY recorded_at LIMIT 100",
        [applicationId, kind],
      );
      return result.rows.map((row) => row.job_key);
    });
  }
  async stampStarted(applicationId: string, jobKey: string) {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const result = await tx.query(
        `SELECT 1 FROM work_attempts WHERE application_id=$1 AND kind='stamp'
         AND job_key=$2 AND outcome IN ('running','succeeded') LIMIT 1`,
        [applicationId, jobKey],
      );
      return result.rowCount === 1;
    });
  }
  async archiveCount(applicationId: string) {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const result = await tx.query(
        "SELECT department_id FROM archived_reports WHERE application_id=$1",
        [applicationId],
      );
      return result.rows.length;
    });
  }
  // Full diagnostic history is for probes. Workflow checkpoints only read their own fact.
  async evidence(applicationId: string) {
    return inTransaction(this.pool, this.schema, async (tx) => {
      const rows = async (sql: string) => (await tx.query(sql, [applicationId])).rows;
      return {
        attempts: await rows(
          "SELECT kind,job_key,ordinal,run_id,started_at,finished_at,outcome FROM work_attempts WHERE application_id=$1 ORDER BY started_at,id LIMIT 100",
        ),
        effects: await rows(
          "SELECT kind,job_key,recorded_at FROM work_effects WHERE application_id=$1 ORDER BY recorded_at LIMIT 100",
        ),
        inquiries: await rows(
          "SELECT sequence,requested_at FROM inquiries WHERE application_id=$1 ORDER BY sequence LIMIT 20",
        ),
        replies: await rows(
          "SELECT sequence,recorded_at FROM inquiry_replies WHERE application_id=$1 ORDER BY sequence LIMIT 20",
        ),
        batches: await rows(
          "SELECT run_id,input_count,recorded_at FROM archive_batches WHERE application_id=$1 ORDER BY recorded_at LIMIT 100",
        ),
        archived: await rows(
          "SELECT department_id,first_batch FROM archived_reports WHERE application_id=$1 ORDER BY department_id LIMIT 3",
        ),
        observations: await rows(
          "SELECT run_id,step_id,value FROM workflow_observations WHERE application_id=$1 ORDER BY recorded_at LIMIT 100",
        ),
      };
    });
  }
}
