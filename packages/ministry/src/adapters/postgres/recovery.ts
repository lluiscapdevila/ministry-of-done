import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { WorkflowVersion } from "../../domain/model.js";
import type { CommandApi } from "../commands.js";
import { inTransaction } from "./connection.js";
import { record } from "./receipts.js";
import { readApplication } from "./records.js";

type Identity = { id: string; workflow_version: WorkflowVersion };
export class Recovery {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
    private readonly api: CommandApi,
  ) {}
  async observe(applicationId: string): Promise<void> {
    await inTransaction(this.pool, this.schema, async (client) => {
      await client.query(
        `INSERT INTO workflow_progress(application_id) VALUES($1)
        ON CONFLICT(application_id) DO UPDATE SET last_seen_at=clock_timestamp(),recovery_blocked=false`,
        [applicationId],
      );
    });
  }
  async tick(): Promise<void> {
    const due = await inTransaction(this.pool, this.schema, async (client) => {
      return (
        await client.query<Identity & { reason: string }>(`SELECT id,workflow_version,
        CASE WHEN overall_due_at<=clock_timestamp() THEN 'overall' ELSE 'signature' END AS reason
        FROM applications WHERE terminal_at IS NULL AND (overall_due_at<=clock_timestamp() OR
          (status='awaiting_signature' AND signature_due_at<=clock_timestamp())) LIMIT 20`)
      ).rows;
    });
    for (const app of due)
      await this.api.perform(
        {
          applicationId: app.id,
          workflowVersion: app.workflow_version,
          effectName: `expire-${app.reason}-deadline`,
        },
        { kind: "expire" },
      );
    await this.resumeStalled();
  }
  private async resumeStalled(): Promise<void> {
    await inTransaction(this.pool, this.schema, async (client) => {
      const { rows } =
        await client.query<Identity>(`SELECT a.id,a.workflow_version FROM applications a
        LEFT JOIN workflow_progress p ON p.application_id=a.id WHERE a.terminal_at IS NULL
        AND COALESCE(p.last_seen_at,a.created_at)<clock_timestamp()-interval '30 seconds'
        AND NOT COALESCE(p.recovery_blocked,false)
        AND NOT EXISTS(SELECT 1 FROM outbox o WHERE o.application_id=a.id AND o.status<>'sent')
        ORDER BY a.created_at FOR UPDATE OF a SKIP LOCKED LIMIT 20`);
      for (const candidate of rows) {
        const progress = await client.query<{
          recovery_generation: number;
          recovery_blocked: boolean;
        }>(
          `INSERT INTO workflow_progress(application_id,recovery_generation)
          VALUES($1,1) ON CONFLICT(application_id) DO UPDATE SET recovery_generation=workflow_progress.recovery_generation+1,
          last_seen_at=clock_timestamp(),recovery_blocked=(workflow_progress.recovery_generation>=5)
          WHERE workflow_progress.last_seen_at<clock_timestamp()-interval '30 seconds' AND NOT workflow_progress.recovery_blocked
          RETURNING recovery_generation,recovery_blocked`,
          [candidate.id],
        );
        const state = progress.rows[0];
        if (!state || state.recovery_blocked) continue;
        const application = await readApplication(client, candidate.id);
        if (!application) throw new Error("Missing recovery application");
        const now = (
          await client.query<{ now: number }>(
            "SELECT floor(extract(epoch FROM clock_timestamp())*1000)::float8 AS now",
          )
        ).rows[0]?.now;
        if (now === undefined) throw new Error("Missing recovery clock");
        const effectName = `recover-${state.recovery_generation}`;
        await record(client, {
          identity: {
            kind: "effect",
            applicationId: application.id,
            workflowVersion: application.workflowVersion,
            effectName,
            departmentId: "",
          },
          digest: createHash("sha256").update(`${application.id}:${effectName}`).digest("hex"),
          receipt: {
            id: randomUUID(),
            applicationId: application.id,
            operation: "recover",
            outcome: "accepted",
            status: application.status,
            applicationVersion: application.version,
            recordedAt: now,
          },
          previousStatus: application.status,
          effect: "recovery_requested",
        });
      }
    });
  }
}
