import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { primitiveCatalog } from "../packages/ministry/src/ui/primitives.js";
import { compareAttribution, probeDeployment } from "../scripts/cloud-checks.js";

const origin = "https://desk.example";
const revision = "a".repeat(40);
const health = { execution: "cloud", mode: "fixture", revision };
const ready = {
  revision,
  workerReady: true,
  accepting: false,
  draining: false,
  blocked: 0,
  stalled: 0,
  recovery_blocked: 0,
};

test("deployment probe only reads canonical health and readiness without redirects or credentials", async () => {
  const calls: string[] = [];
  const request: typeof fetch = async (url, options) => {
    calls.push(String(url));
    assert.equal(options?.method, "GET");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.headers, undefined);
    assert.ok(options?.signal);
    return Response.json(calls.length === 1 ? health : ready);
  };
  for (const target of ["http://desk.example", `${origin}/path`, "https://user@desk.example"])
    await assert.rejects(probeDeployment(target, revision, "closed", request));
  await assert.rejects(probeDeployment(origin, "bad", "closed", request));
  await assert.rejects(probeDeployment(origin, revision, "yes", request));
  await probeDeployment(origin, revision, "closed", request);
  assert.deepEqual(calls, [`${origin}/healthz`, `${origin}/readyz`]);
});

test("a successful HTTP status alone cannot pass the Cloud probe", async () => {
  for (const change of [{ execution: "local" }, { revision: "b".repeat(40) }, { mode: "live" }])
    await assert.rejects(
      probeDeployment(origin, revision, "closed", async () =>
        Response.json({ ...health, ...change }),
      ),
    );
  for (const change of [
    { revision: "b".repeat(40) },
    { workerReady: false },
    { draining: true },
    { accepting: true },
    { blocked: 1 },
    { stalled: 1 },
    { recovery_blocked: 1 },
  ])
    await assert.rejects(
      probeDeployment(origin, revision, "closed", async (url) =>
        Response.json(String(url).endsWith("healthz") ? health : { ...ready, ...change }),
      ),
    );
  await assert.rejects(
    probeDeployment(origin, revision, "closed", async () => Response.json(health, { status: 503 })),
  );
  await probeDeployment(origin, revision, "open", async (url) =>
    Response.json(String(url).endsWith("healthz") ? health : { ...ready, accepting: true }),
  );
});

const observed = {
  experimentName: "clerk-v1",
  variant: "formal-v1",
  runId: "original-run",
  scores: { "schema-valid": 1, concise: 0, clarity: 0.75 },
};
const before = {
  scenario: "ministry-journey-v1",
  application: { id: randomUUID(), status: "completed", signatureRecorded: true },
  journey: {
    observed: 12,
    pending: false,
    truncated: false,
    proofs: primitiveCatalog.map(({ id }) => ({
      id,
      exercised: true,
      runs: [id === "evals" ? observed.runId : id],
    })),
  },
  clerk: {
    id: randomUUID(),
    mode: "fixture",
    status: "ready",
    variant: observed.variant,
    attributed: true,
    attributionFailed: false,
    failedScores: 0,
    acceptedObjectiveScores: 2,
    acceptedScores: 2,
    objectiveValues: { "schema-valid": 1, concise: 0 },
    rating: null,
  },
};
const after = { ...before, clerk: { ...before.clerk, rating: 4, acceptedScores: 3 } };

test("only the original run, experiment, variant and exact three scores match", () => {
  compareAttribution(before, after, observed);
  for (const change of [
    { runId: "score-worker" },
    { experimentName: "different" },
    { variant: "plain-v1" },
    { scores: { ...observed.scores, concise: 1 } },
    { scores: { ...observed.scores, clarity: 1 } },
    { scores: before.clerk.objectiveValues },
    { stepId: "publish-clerk-score" },
  ])
    assert.throws(() => compareAttribution(before, after, { ...observed, ...change }));
});

test("pending, mixed or ambiguous dossiers cannot prove deferred attribution", () => {
  for (const change of [
    { application: { ...after.application, id: randomUUID() } },
    { clerk: { ...after.clerk, id: randomUUID() } },
    { clerk: { ...after.clerk, acceptedScores: 2 } },
    { journey: { ...after.journey, truncated: true } },
    { journey: { ...after.journey, pending: true } },
    { journey: { ...after.journey, proofs: after.journey.proofs.slice(1) } },
    {
      journey: {
        ...after.journey,
        proofs: after.journey.proofs.map((p) =>
          p.id === "evals" ? { ...p, runs: [observed.runId, "another-run"] } : p,
        ),
      },
    },
  ])
    assert.throws(() => compareAttribution(before, { ...after, ...change }, observed));
  assert.throws(() => compareAttribution(after, after, observed));
});
