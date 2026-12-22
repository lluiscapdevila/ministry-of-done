import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  type AuditWrite,
  CommandError,
  type ReceiptIdentity,
  type StoredReceipt,
} from "../../application/contracts.js";
import type { Effect } from "../../domain/model.js";

export async function findReceipt(
  client: PoolClient,
  identity: ReceiptIdentity,
): Promise<StoredReceipt | undefined> {
  const query =
    identity.kind === "command"
      ? {
          text: "SELECT digest,receipt FROM command_receipts WHERE session_id=$1 AND command_id=$2",
          values: [identity.sessionId, identity.commandId],
        }
      : {
          text: "SELECT digest,receipt FROM effect_receipts WHERE application_id=$1 AND workflow_version=$2 AND effect_name=$3 AND department_id=$4",
          values: [
            identity.applicationId,
            identity.workflowVersion,
            identity.effectName,
            identity.departmentId,
          ],
        };
  return (await client.query<StoredReceipt>(query)).rows[0];
}
async function insertReceipt(client: PoolClient, { identity, digest, receipt }: AuditWrite) {
  if (identity.kind === "command")
    await client.query(
      `INSERT INTO command_receipts(session_id,command_id,application_id,digest,receipt) VALUES($1,$2,$3,$4,$5)`,
      [
        identity.sessionId,
        identity.commandId,
        receipt.applicationId,
        digest,
        JSON.stringify(receipt),
      ],
    );
  else
    await client.query(
      `INSERT INTO effect_receipts(application_id,workflow_version,effect_name,department_id,digest,receipt) VALUES($1,$2,$3,$4,$5,$6)`,
      [
        identity.applicationId,
        identity.workflowVersion,
        identity.effectName,
        identity.departmentId,
        digest,
        JSON.stringify(receipt),
      ],
    );
}
const topics: Partial<Record<Effect, string>> = {
  requested: "ministry/application.requested",
  report_recorded: "ministry/report.recorded",
  signature_requested: "ministry/signature.requested",
  signed: "ministry/application.signed",
  withdrawn: "ministry/application.withdrawn",
  completed: "ministry/application.completed",
  expired: "ministry/application.expired",
  rejected: "ministry/application.rejected",
  failed: "ministry/application.failed",
  recovery_requested: "ministry/application.resume",
  inquiry_requested: "ministry/inquiry.requested",
};
export async function record(client: PoolClient, write: AuditWrite): Promise<void> {
  const { receipt, previousStatus, effect } = write;
  await insertReceipt(client, write);
  await client.query(
    `INSERT INTO audit_entries(receipt_id,application_id,kind,outcome,from_status,to_status,application_version,recorded_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      receipt.id,
      receipt.applicationId,
      effect ?? "command_rejected",
      receipt.outcome,
      previousStatus,
      receipt.status,
      receipt.applicationVersion,
      new Date(receipt.recordedAt),
    ],
  );
  const topic = effect ? topics[effect] : undefined;
  if (!topic) return;
  const extras: { department?: string; sequence?: number } = {};
  if (effect === "report_recorded" && write.identity.kind === "effect")
    extras.department = write.identity.departmentId;
  if (effect === "inquiry_requested") {
    const inquiry = await client.query<{ sequence: number }>(
      `INSERT INTO inquiries(application_id,sequence,receipt_id)
      SELECT $1,count(*)+1,$2 FROM inquiries WHERE application_id=$1 HAVING count(*)<20 RETURNING sequence`,
      [receipt.applicationId, receipt.id],
    );
    if (!inquiry.rows[0]) throw new CommandError("limit_exhausted");
    extras.sequence = inquiry.rows[0].sequence;
  }
  const version = await client.query<{ workflow_version: string; policy_version: string }>(
    "SELECT workflow_version, policy->>'version' AS policy_version FROM applications WHERE id=$1",
    [receipt.applicationId],
  );
  const saved = version.rows[0];
  if (!saved) throw new Error("Missing application for outbound intent");
  await client.query(
    `INSERT INTO outbox(id,application_id,receipt_id,topic,payload,created_at) VALUES($1,$2,$3,$4,$5,$6)`,
    [
      randomUUID(),
      receipt.applicationId,
      receipt.id,
      saved.workflow_version === "v2" ? topic.replace("ministry/", "ministry/v2.") : topic,
      JSON.stringify({
        applicationId: receipt.applicationId,
        workflowVersion: saved.workflow_version,
        policyVersion: saved.policy_version,
        receiptId: receipt.id,
        ...(saved.workflow_version === "v2" ? extras : {}),
      }),
      new Date(receipt.recordedAt),
    ],
  );
}
