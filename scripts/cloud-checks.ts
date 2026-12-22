import assert from "node:assert/strict";
import { z } from "zod";
import { clerkVariants } from "../packages/ministry/src/application/clerk-contracts.js";
import { checkCloudOrigin } from "../packages/ministry/src/runtime/release-config.js";
import { primitiveCatalog } from "../packages/ministry/src/ui/primitives.js";

export async function probeDeployment(
  origin: string,
  revision: string,
  intake: string,
  request: typeof fetch = fetch,
) {
  checkCloudOrigin(origin);
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.ok(intake === "closed" || intake === "open");
  assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, "0");
  const signal = AbortSignal.timeout(10000);
  async function get(path: string) {
    const response = await request(`${origin}${path}`, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal,
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  z.object({
    execution: z.literal("cloud"),
    mode: z.literal("fixture"),
    revision: z.literal(revision),
  }).parse(await get("/healthz"));
  z.object({
    revision: z.literal(revision),
    workerReady: z.literal(true),
    draining: z.literal(false),
    accepting: z.literal(intake === "open"),
    blocked: z.literal(0),
    stalled: z.literal(0),
    recovery_blocked: z.literal(0),
  }).parse(await get("/readyz"));
}

const run = z.string().trim().min(1);
const score = z.number().min(0).max(1);
const dossier = z.object({
  scenario: z.literal("ministry-journey-v1"),
  application: z.object({
    id: z.string().uuid(),
    status: z.literal("completed"),
    signatureRecorded: z.literal(true),
  }),
  journey: z.object({
    observed: z.literal(12),
    pending: z.literal(false),
    truncated: z.literal(false),
    proofs: z.array(
      z.object({ id: z.string(), exercised: z.literal(true), runs: z.array(run).min(1) }),
    ),
  }),
  clerk: z.object({
    id: z.string().uuid(),
    mode: z.literal("fixture"),
    status: z.literal("ready"),
    variant: z.enum(clerkVariants),
    attributed: z.literal(true),
    attributionFailed: z.literal(false),
    failedScores: z.literal(0),
    acceptedObjectiveScores: z.literal(2),
    objectiveValues: z.strictObject({ "schema-valid": score, concise: score }),
    acceptedScores: z.number(),
    rating: z.number().int().min(1).max(5).nullable(),
  }),
});

function attribution(input: unknown) {
  const { application, journey, clerk } = dossier.parse(input);
  assert.deepEqual(
    journey.proofs.map((p) => p.id).sort(),
    primitiveCatalog.map((p) => p.id).sort(),
  );
  const runs = journey.proofs.find((p) => p.id === "evals")?.runs;
  assert.equal(runs?.length, 1);
  const { acceptedScores, rating, ...explanation } = clerk;
  return {
    target: { applicationId: application.id, runId: runs[0], explanation },
    acceptedScores,
    rating,
  };
}

// A match only establishes consistency with the supplied observation.
// It cannot authenticate the source of the operator's dashboard transcription.
export function compareAttribution(before: unknown, after: unknown, observation: unknown) {
  const initial = attribution(before);
  const final = attribution(after);
  assert.equal(initial.acceptedScores, 2);
  assert.equal(initial.rating, null);
  assert.equal(final.acceptedScores, 3);
  assert.ok(final.rating !== null);
  assert.deepEqual(initial.target, final.target);
  const { explanation, runId } = initial.target;
  assert.deepEqual(observation, {
    experimentName: "clerk-v1",
    runId,
    variant: explanation.variant,
    scores: { ...explanation.objectiveValues, clarity: (final.rating - 1) / 4 },
  });
}
