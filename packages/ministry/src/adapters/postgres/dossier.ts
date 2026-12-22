import type { Pool, PoolClient } from "pg";
import type { Application } from "../../domain/model.js";
import type {
  Certificate,
  Dossier,
  DossierFacts,
  TimelineEntry,
} from "../../ui/dossier-contracts.js";
import { project } from "../desk-projection.js";
import { projectJourney, stampKeys } from "../journey-proof.js";
import { databaseNow, readOwnedSnapshot } from "./application-read.js";
import { readClerkView } from "./clerk-view.js";
import { journeyRecordLimit, readJourneyProgress, readJourneyRecords } from "./journey.js";

const timelineColumns = `receipt_id AS id,kind,outcome,from_status AS "fromStatus",to_status AS "toStatus",application_version AS version,floor(extract(epoch FROM recorded_at)*1000)::float8 AS at`;
export const timelineLimit = 50;
export async function readDossier(
  pool: Pool,
  schema: string,
  id: string,
  sessionId: string,
): Promise<Dossier> {
  return readOwnedSnapshot(pool, schema, id, sessionId, projectDossier);
}
export function readCertificateView(pool: Pool, schema: string, id: string, sessionId: string) {
  return readOwnedSnapshot(pool, schema, id, sessionId, async (client, application) => {
    const certificate = await readCertificate(client, application);
    return {
      certificate,
      certificateUnavailable: application.status === "completed" && !certificate,
    };
  });
}
// Caller supplies an already-authorized application inside the same read snapshot.
export async function projectDossier(
  client: PoolClient,
  application: Application,
): Promise<Dossier> {
  const now = await databaseNow(client);
  const id = application.id;
  const entries = (
    await client.query<TimelineEntry>(
      `SELECT ${timelineColumns} FROM audit_entries WHERE application_id=$1 ORDER BY recorded_at DESC,receipt_id DESC LIMIT $2`,
      [id, timelineLimit],
    )
  ).rows.reverse();
  const facts = await readFacts(client, id);
  const stamps = (
    await client.query<{ job_key: string; at: number }>(
      "SELECT job_key,floor(extract(epoch FROM recorded_at)*1000)::float8 AS at FROM work_effects WHERE application_id=$1 AND kind='stamp' AND job_key = ANY($2::text[])",
      [
        id,
        application.scenario === "ministry-journey-v1"
          ? stampKeys
          : ["records-assessment", "compliance-assessment", "legal-assessment"],
      ],
    )
  ).rows;
  const certificate = await readCertificate(client, application);
  const clerk = await readClerkView(client, application, now);
  let journey = null;
  if (application.scenario === "ministry-journey-v1") {
    const progress = await readJourneyProgress(client, id);
    const { rows } = await readJourneyRecords(client, id);
    journey = {
      ...projectJourney(
        rows,
        clerk,
        rows.length > journeyRecordLimit,
        stamps.map((row) => row.job_key),
      ),
      scene: progress.scene,
      signatureReady:
        progress.signatureReady &&
        application.status === "awaiting_signature" &&
        application.signatureDueAt !== null &&
        now < application.signatureDueAt &&
        now < application.overallDueAt,
    };
  }
  return {
    journey,
    schemaVersion: 1,
    application: project(application),
    scenario: application.scenario,
    workflowVersion: application.workflowVersion,
    capturedAt: now,
    timeline: { entries, total: facts.receipts, truncated: facts.receipts > entries.length },
    facts,
    departments: application.policy.requiredDepartments.map((department) => {
      const report = application.reports.find((row) => row.department === department);
      return {
        id: department,
        approved: report?.approved ?? null,
        reportedAt: report?.recordedAt ?? null,
        stampedAt: stamps.find((row) => row.job_key === `${department}-assessment`)?.at ?? null,
      };
    }),
    clerk,
    certificate,
    certificateUnavailable: application.status === "completed" && !certificate,
  };
}
async function readFacts(client: PoolClient, id: string): Promise<DossierFacts> {
  const row = (
    await client.query<DossierFacts>(
      `SELECT
    (SELECT count(*)::int FROM audit_entries WHERE application_id=$1) AS receipts,
    (SELECT count(*)::int FROM department_reports WHERE application_id=$1) AS reports,
    (SELECT count(*)::int FROM work_effects WHERE application_id=$1 AND kind='stamp') AS stamps,
    (SELECT count(*)::int FROM work_effects WHERE application_id=$1 AND kind='permit') AS permits,
    (SELECT count(*)::int FROM work_attempts WHERE application_id=$1 AND kind='consultant') AS "consultantAttempts",
    (SELECT count(*)::int FROM work_attempts WHERE application_id=$1 AND kind='consultant' AND outcome IN('failed','abandoned')) AS "consultantFailures",
    (SELECT count(*)::int FROM inquiries WHERE application_id=$1) AS inquiries,
    (SELECT count(*)::int FROM inquiry_replies WHERE application_id=$1) AS replies,
    (SELECT count(*)::int FROM archived_reports WHERE application_id=$1) AS archived,
    (SELECT count(*)::int FROM archive_batches WHERE application_id=$1) AS batches,
    (SELECT coalesce(max(input_count),0)::int FROM archive_batches WHERE application_id=$1) AS "largestBatch",
    (SELECT count(*)::int FROM workflow_observations WHERE application_id=$1 AND step_id ~ '^report-wake-[0-9]+$') AS "reportWaits",
    (SELECT count(*)::int FROM outbox WHERE application_id=$1 AND status IN('pending','leased')) AS "pendingDeliveries",
    (SELECT count(*)::int FROM outbox WHERE application_id=$1 AND status='blocked') AS "blockedDeliveries"`,
      [id],
    )
  ).rows[0];
  if (!row) throw new Error("Missing dossier counts");
  return row;
}
async function readCertificate(client: PoolClient, app: Application): Promise<Certificate | null> {
  if (
    app.status !== "completed" ||
    !app.signature ||
    !app.policy.requiredDepartments.every((department) =>
      app.reports.some((report) => report.department === department && report.approved),
    )
  )
    return null;
  const receipt = (
    await client.query<TimelineEntry>(
      `SELECT ${timelineColumns} FROM audit_entries WHERE application_id=$1 AND kind='completed' AND outcome='accepted' AND to_status='completed' AND application_version=$2`,
      [app.id, app.version],
    )
  ).rows[0];
  if (!receipt || app.terminalAt !== receipt.at) return null;
  return {
    id: receipt.id,
    applicationId: app.id,
    completedAt: receipt.at,
    version: app.version,
    workflowVersion: app.workflowVersion,
    policyVersion: app.policy.version,
    departments: app.policy.requiredDepartments,
    signedAt: app.signature.recordedAt,
    mode: "fixture",
  };
}
