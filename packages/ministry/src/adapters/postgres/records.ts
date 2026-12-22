import type { PoolClient } from "pg";
import type {
  Application,
  Decision,
  Policy,
  Report,
  Signature,
  Status,
  WorkflowVersion,
} from "../../domain/model.js";

type ApplicationRow = {
  id: string;
  session_id: string;
  scenario: string;
  policy: Policy;
  workflow_version: WorkflowVersion;
  status: Status;
  version: number;
  created_at: Date;
  overall_due_at: Date;
  review_due_at: Date | null;
  signature_due_at: Date | null;
  reflection_due_at: Date | null;
  terminal_at: Date | null;
  reports: Report[];
  signature: Signature | null;
};
const applicationSelect = `SELECT a.*,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('department',department_id,'approved',approved,
    'recordedAt',extract(epoch FROM recorded_at)*1000) ORDER BY department_id)
    FROM department_reports WHERE application_id=a.id),'[]'::jsonb) AS reports,
  (SELECT jsonb_build_object('sessionId',session_id,'recordedAt',extract(epoch FROM recorded_at)*1000)
    FROM signatures WHERE application_id=a.id) AS signature FROM applications a`;

export async function readApplication(
  client: PoolClient,
  id: string,
  sessionId?: string,
): Promise<Application | undefined> {
  const result = await client.query<ApplicationRow>(
    `${applicationSelect} WHERE a.id=$1 AND ($2::uuid IS NULL OR a.session_id=$2)`,
    [id, sessionId ?? null],
  );
  const row = result.rows[0];
  if (!row) return undefined;
  return {
    id: row.id,
    sessionId: row.session_id,
    scenario: row.scenario,
    policy: row.policy,
    workflowVersion: row.workflow_version,
    status: row.status,
    version: row.version,
    createdAt: row.created_at.getTime(),
    overallDueAt: row.overall_due_at.getTime(),
    reviewDueAt: row.review_due_at?.getTime() ?? null,
    signatureDueAt: row.signature_due_at?.getTime() ?? null,
    reflectionDueAt: row.reflection_due_at?.getTime() ?? null,
    terminalAt: row.terminal_at?.getTime() ?? null,
    reports: row.reports,
    signature: row.signature,
  };
}
const date = (value: number | null): Date | null => (value === null ? null : new Date(value));
export async function insertApplication(client: PoolClient, app: Application): Promise<void> {
  await client.query(
    `INSERT INTO applications(id,session_id,scenario,policy,workflow_version,status,version,
    created_at,overall_due_at,review_due_at,signature_due_at,reflection_due_at,terminal_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      app.id,
      app.sessionId,
      app.scenario,
      JSON.stringify(app.policy),
      app.workflowVersion,
      app.status,
      app.version,
      date(app.createdAt),
      date(app.overallDueAt),
      date(app.reviewDueAt),
      date(app.signatureDueAt),
      date(app.reflectionDueAt),
      date(app.terminalAt),
    ],
  );
  await appendPrerequisites(client, [], null, app);
}
async function appendPrerequisites(
  client: PoolClient,
  reports: readonly Report[],
  signature: Signature | null,
  app: Application,
): Promise<void> {
  for (const report of app.reports.filter(
    (item) => !reports.some((previous) => previous.department === item.department),
  ))
    await client.query(
      `INSERT INTO department_reports(application_id,department_id,approved,recorded_at) VALUES($1,$2,$3,$4)`,
      [app.id, report.department, report.approved, date(report.recordedAt)],
    );
  if (!signature && app.signature)
    await client.query(
      `INSERT INTO signatures(application_id,session_id,recorded_at) VALUES($1,$2,$3)`,
      [app.id, app.signature.sessionId, date(app.signature.recordedAt)],
    );
}
export async function saveApplication(
  client: PoolClient,
  previous: Application,
  decision: Decision,
): Promise<void> {
  const app = decision.application;
  if (app.version === previous.version) return;
  await client.query(
    `UPDATE applications SET status=$2,version=$3,review_due_at=$4,signature_due_at=$5,
    reflection_due_at=$6,terminal_at=$7 WHERE id=$1`,
    [
      app.id,
      app.status,
      app.version,
      date(app.reviewDueAt),
      date(app.signatureDueAt),
      date(app.reflectionDueAt),
      date(app.terminalAt),
    ],
  );
  await appendPrerequisites(client, previous.reports, previous.signature, app);
}
