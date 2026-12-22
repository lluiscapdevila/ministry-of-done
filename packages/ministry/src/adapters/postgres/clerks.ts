import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  type ClerkClaim,
  type ClerkFault,
  type ClerkMode,
  type ClerkStore,
  type ClerkVariant,
  clerkLimits,
  type Explanation,
} from "../../application/clerk-contracts.js";
import { CommandError } from "../../application/contracts.js";
import { enqueueScore, explanationColumns, readExplanation } from "./clerk-records.js";
import { inTransaction } from "./connection.js";
import { readApplication } from "./records.js";

export class PostgresClerks implements ClerkStore {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
  ) {}
  transaction<T>(work: (client: PoolClient) => Promise<T>) {
    return inTransaction(this.pool, this.schema, work);
  }
  prepare(
    applicationId: string,
    runId: string,
    fixture: ClerkFault = "none",
    variant?: ClerkVariant,
  ) {
    return this.transaction(async (client) => {
      await client.query("SELECT id FROM applications WHERE id=$1 FOR UPDATE", [applicationId]);
      const app = await readApplication(client, applicationId);
      if (app?.status !== "completed") throw new CommandError("invalid_input");
      const prior = (
        await client.query<Explanation>(
          `SELECT ${explanationColumns} FROM clerk_explanations WHERE application_id=$1`,
          [applicationId],
        )
      ).rows[0];
      if (prior) return prior;
      const id = randomUUID();
      const selected =
        variant ??
        ((createHash("sha256").update(applicationId).digest()[0] ?? 0) % 2 === 0
          ? "plain-v1"
          : "formal-v1");
      await client.query(
        `INSERT INTO clerk_explanations(id,application_id,original_run_id,variant,experiment_version,mode,facts,fixture,status,deadline_at)
        VALUES($1,$2,$3,$4,'clerk-v1','fixture',$5,$6,'pending',clock_timestamp()+$7*interval '1 millisecond')`,
        [
          id,
          applicationId,
          runId,
          selected,
          JSON.stringify({
            status: "completed",
            departments: app.policy.requiredDepartments,
            reportCount: app.reports.length,
          }),
          fixture,
          clerkLimits.deadlineMs,
        ],
      );
      return readExplanation(client, id);
    });
  }
  load(id: string) {
    return this.transaction((client) => readExplanation(client, id));
  }
  claim(
    id: string,
    runId: string,
    mode: ClerkMode,
    maxCostMicros: number | null,
  ): Promise<ClerkClaim> {
    return this.transaction(async (client) => {
      const explanation = await readExplanation(client, id, true);
      if (explanation.originalRunId !== runId) throw new Error("Clerk run mismatch");
      if (explanation.status !== "pending") return { state: "finished", explanation };
      if (mode !== "fixture" || maxCostMicros !== 0)
        return this.reject(client, id, "live_disabled");
      const last = (
        await client.query<{
          id: string;
          ordinal: number;
          status: string;
          lease: Date;
          expired: boolean;
        }>(
          `SELECT id,ordinal,status,lease_until AS lease,lease_until<=clock_timestamp() AS expired FROM clerk_attempts WHERE explanation_id=$1 ORDER BY ordinal DESC LIMIT 1`,
          [id],
        )
      ).rows[0];
      if (last?.status === "reserved") {
        if (!last.expired) return { state: "busy", retryAt: last.lease };
        await client.query("UPDATE clerk_attempts SET status='timeout_uncertain' WHERE id=$1", [
          last.id,
        ]);
        return this.reject(client, id, "timeout_uncertain");
      }
      const expired = (
        await client.query<{ expired: boolean }>(
          "SELECT deadline_at<=clock_timestamp() AS expired FROM clerk_explanations WHERE id=$1",
          [id],
        )
      ).rows[0]?.expired;
      if (expired) return this.reject(client, id, "deadline_elapsed");
      if ((last?.ordinal ?? 0) >= clerkLimits.attempts)
        return this.reject(client, id, "budget_exhausted");
      const admitted = await client.query(
        "UPDATE clerk_budget SET calls=calls+1 WHERE id AND calls<$1 RETURNING calls",
        [clerkLimits.fixtureCalls],
      );
      if (!admitted.rowCount) return this.reject(client, id, "budget_exhausted");
      const attemptId = randomUUID(),
        ordinal = (last?.ordinal ?? 0) + 1;
      await client.query(
        "INSERT INTO clerk_attempts(id,explanation_id,ordinal,status,lease_until) VALUES($1,$2,$3,'reserved',clock_timestamp()+$4*interval '1 millisecond')",
        [attemptId, id, ordinal, clerkLimits.leaseMs],
      );
      return { state: "started", id: attemptId, ordinal };
    });
  }
  private async reject(
    client: PoolClient,
    id: string,
    failure: Explanation["failure"],
  ): Promise<ClerkClaim> {
    await client.query(
      "UPDATE clerk_explanations SET status='failed',failure=$2 WHERE id=$1 AND status='pending'",
      [id, failure],
    );
    return { state: "finished", explanation: await readExplanation(client, id) };
  }
  finish(id: string, attemptId: string, result: Parameters<ClerkStore["finish"]>[2]) {
    return this.transaction(async (client) => {
      const explanation = await readExplanation(client, id, true);
      if (explanation.status !== "pending") return false;
      const attempt = await client.query(
        `UPDATE clerk_attempts SET status=$3 WHERE id=$1 AND explanation_id=$2 AND status='reserved' AND lease_until>clock_timestamp() AND EXISTS(SELECT 1 FROM clerk_explanations WHERE id=$2 AND deadline_at>clock_timestamp()) RETURNING id`,
        [attemptId, id, result.failure ?? "succeeded"],
      );
      if (!attempt.rowCount) return false;
      if (!result.retryable)
        await client.query(
          "UPDATE clerk_explanations SET status=$2,output=$3,failure=$4 WHERE id=$1",
          [id, result.output ? "ready" : "failed", result.output, result.failure],
        );
      return true;
    });
  }
  async fail(id: string, runId: string, reason: NonNullable<Explanation["failure"]>) {
    await this.transaction(async (client) => {
      await client.query(
        "UPDATE clerk_explanations SET status='failed',failure=$3 WHERE id=$1 AND original_run_id=$2 AND status='pending'",
        [id, runId, reason],
      );
    });
  }
  async expire() {
    await this.transaction(async (client) => {
      await client.query(
        "UPDATE clerk_explanations SET status='failed',failure='deadline_elapsed' WHERE status='pending' AND deadline_at<=clock_timestamp()",
      );
      await client.query(
        "UPDATE clerk_attempts a SET status='timeout_uncertain' FROM clerk_explanations e WHERE a.explanation_id=e.id AND e.status='failed' AND a.status='reserved'",
      );
      await client.query(
        "UPDATE clerk_explanations SET attribution_failed=true WHERE experiment_ref IS NULL AND NOT attribution_failed AND deadline_at<=clock_timestamp()",
      );
      await client.query(
        "UPDATE clerk_scores SET failed_at=clock_timestamp() WHERE accepted_at IS NULL AND failed_at IS NULL AND created_at<clock_timestamp()-interval '60 seconds'",
      );
    });
  }
  async workflowFailed(applicationId: string, runId: string) {
    await this.transaction(async (client) => {
      await client.query(
        "UPDATE clerk_explanations SET status='failed',failure='workflow_failed' WHERE application_id=$1 AND original_run_id=$2 AND status='pending'",
        [applicationId, runId],
      );
      await client.query(
        "UPDATE clerk_attempts a SET status='timeout_uncertain' FROM clerk_explanations e WHERE a.explanation_id=e.id AND e.application_id=$1 AND e.original_run_id=$2 AND e.status='failed' AND a.status='reserved'",
        [applicationId, runId],
      );
      await client.query(
        "UPDATE clerk_explanations SET attribution_failed=true WHERE application_id=$1 AND original_run_id=$2 AND experiment_ref IS NULL",
        [applicationId, runId],
      );
    });
  }
  async scoreFailed(id: string, applicationId: string) {
    await this.transaction(async (client) => {
      await client.query(
        "UPDATE clerk_scores s SET failed_at=clock_timestamp() FROM clerk_explanations e WHERE s.id=$1 AND s.explanation_id=e.id AND e.application_id=$2 AND s.accepted_at IS NULL",
        [id, applicationId],
      );
    });
  }
  async attribute(id: string, runId: string, ref: NonNullable<Explanation["experimentRef"]>) {
    return this.transaction(async (client) => {
      const explanation = await readExplanation(client, id, true);
      if (
        explanation.originalRunId !== runId ||
        ref.experimentName !== "clerk-v1" ||
        ref.variant !== explanation.variant
      )
        throw new Error("Experiment attribution mismatch");
      if (explanation.status === "pending") throw new Error("Explanation not settled");
      await client.query(
        "UPDATE clerk_explanations SET experiment_ref=$2,attribution_failed=false WHERE id=$1",
        [id, ref],
      );
      const receipt = (
        await client.query<{ receipt_id: string }>(
          "SELECT receipt_id FROM audit_entries WHERE application_id=$1 AND kind='completed'",
          [explanation.applicationId],
        )
      ).rows[0];
      if (!receipt) throw new Error("Missing completion receipt");
      if (explanation.output || explanation.failure === "invalid_output")
        await enqueueScore(
          client,
          explanation,
          receipt.receipt_id,
          "schema-valid",
          explanation.output ? 1 : 0,
        );
      if (explanation.output)
        await enqueueScore(
          client,
          explanation,
          receipt.receipt_id,
          "concise",
          Number(explanation.output.text.length <= clerkLimits.conciseText),
        );
      return readExplanation(client, id);
    });
  }
  async score(id: string, applicationId: string) {
    return this.transaction(async (client) => {
      const score = (
        await client.query<{
          id: string;
          explanationId: string;
          metric: string;
          value: number;
          acceptedAt: Date | null;
          runId: string;
          experiment: Explanation["experimentRef"];
        }>(
          `SELECT s.id,s.explanation_id AS "explanationId",s.metric,s.value,s.accepted_at AS "acceptedAt",e.original_run_id AS "runId",e.experiment_ref AS experiment FROM clerk_scores s JOIN clerk_explanations e ON e.id=s.explanation_id WHERE s.id=$1 AND e.application_id=$2`,
          [id, applicationId],
        )
      ).rows[0];
      if (!score) throw new Error("Missing score intent");
      if (!score.experiment) throw new Error("Missing attribution");
      return { ...score, experiment: score.experiment };
    });
  }
  async acknowledge(id: string) {
    await this.transaction(async (client) => {
      await client.query(
        "UPDATE clerk_scores SET accepted_at=coalesce(accepted_at,clock_timestamp()),failed_at=NULL WHERE id=$1",
        [id],
      );
    });
  }
}
