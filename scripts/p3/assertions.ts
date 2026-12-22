import assert from "node:assert/strict";
import type { DepartmentScenario } from "../../packages/ministry/src/testing/department-scenarios.js";
import type { P3Harness } from "./harness.js";

export async function assertOutcome(h: P3Harness, definition: DepartmentScenario, ids: string[]) {
  const applications = (
    await h.sql("SELECT status FROM @applications WHERE id=ANY($1::uuid[])", [ids])
  ).rows;
  const counts = (
    await h.sql(
      `SELECT
    (SELECT count(*)::int FROM @department_reports WHERE application_id=ANY($1::uuid[])) AS reports,
    (SELECT count(*)::int FROM @audit_entries WHERE application_id=ANY($1::uuid[]) AND kind='completed') AS completions,
    (SELECT count(*)::int FROM @work_attempts WHERE application_id=ANY($1::uuid[]) AND kind='consultant') AS consultant_attempts`,
      [ids],
    )
  ).rows[0];
  const statuses: Record<string, number> = {};
  for (const app of applications) statuses[app.status] = (statuses[app.status] ?? 0) + 1;
  const expected = definition.expected;
  assert.equal(applications.length, expected.applications);
  assert.deepEqual(statuses, expected.statuses);
  if (typeof expected.reports === "number") assert.equal(counts.reports, expected.reports);
  else assert.ok(counts.reports >= expected.reports.min && counts.reports <= expected.reports.max);
  assert.equal(counts.completions, expected.completions);
  if (expected.consultantAttempts !== undefined)
    assert.equal(counts.consultant_attempts, expected.consultantAttempts);
  return { applications: applications.length, statuses, ...counts };
}
