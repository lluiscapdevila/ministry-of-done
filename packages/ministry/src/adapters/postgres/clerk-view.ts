import type { PoolClient } from "pg";
import { clerkLimits } from "../../application/clerk-contracts.js";
import type { Application } from "../../domain/model.js";
import type { ClerkView } from "../../ui/clerk-contracts.js";
export async function readClerkView(
  client: PoolClient,
  application: Application,
  now: number,
): Promise<ClerkView | null> {
  const row = (
    await client.query<ClerkView>(
      `SELECT e.id,e.status,e.variant,e.mode,e.output->>'text' AS text,e.failure,
    (e.experiment_ref IS NOT NULL) AS attributed, e.attribution_failed AS "attributionFailed", f.rating,
    (SELECT count(*)::int FROM clerk_scores s WHERE s.explanation_id=e.id AND s.failed_at IS NOT NULL AND s.accepted_at IS NULL) AS "failedScores",
    (SELECT count(*)::int FROM clerk_scores s WHERE s.explanation_id=e.id AND s.accepted_at IS NOT NULL) AS "acceptedScores",
    (SELECT jsonb_object_agg(s.metric,s.value) FROM clerk_scores s WHERE s.explanation_id=e.id AND s.accepted_at IS NOT NULL AND s.metric IN ('schema-valid','concise')) AS "objectiveValues",
    (SELECT count(*)::int FROM clerk_scores s WHERE s.explanation_id=e.id AND s.metric IN ('schema-valid','concise') AND s.accepted_at IS NOT NULL) AS "acceptedObjectiveScores"
    FROM clerk_explanations e LEFT JOIN clerk_feedback f ON f.explanation_id=e.id WHERE e.application_id=$1`,
      [application.id],
    )
  ).rows[0];
  if (row) return row;
  if (
    application.status !== "completed" ||
    application.terminalAt === null ||
    now <= application.terminalAt + clerkLimits.deadlineMs
  )
    return null;
  return {
    id: null,
    status: "failed",
    variant: "unassigned",
    mode: "fixture",
    text: null,
    failure: "workflow_not_started",
    attributed: false,
    attributionFailed: true,
    rating: null,
    acceptedScores: 0,
    failedScores: 0,
  };
}
