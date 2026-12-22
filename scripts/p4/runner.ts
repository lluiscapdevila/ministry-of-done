import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createFeedback } from "../../packages/ministry/src/adapters/clerk-feedback.js";
import type { Explanation } from "../../packages/ministry/src/application/clerk-contracts.js";
import type { ClerkScenario } from "../../packages/ministry/src/testing/clerk-scenarios.js";
import { ScenarioReport } from "../scenario-report.js";
import { browserScenario } from "./browser.js";
import type { P4Harness } from "./harness.js";

async function experiment(h: P4Harness, definition: ClerkScenario) {
  const trials: Explanation[] = [];
  for (const variant of ["plain-v1", "formal-v1"] as const)
    for (let i = 0; i < definition.trialsPerVariant; i++) {
      const { app, owner } = await h.completed("none", variant);
      const explanation = await h.explained(app.id);
      assert.equal(explanation.variant, variant);
      assert.equal(explanation.status, "ready");
      assert.equal(explanation.mode, "fixture");
      await h.scored(app.id, 2);
      assert.equal(
        (await h.sql("SELECT * FROM @clerk_feedback WHERE explanation_id=$1", [explanation.id]))
          .rowCount,
        0,
      );
      // A new run and a changed private configuration cannot replace original assignment.
      await h.settings(app.id, "invalid-output", variant === "plain-v1" ? "formal-v1" : "plain-v1");
      await h.services.send("ministry/v2.application.completed", h.signal(app.id));
      const command = { commandId: randomUUID(), explanationId: explanation.id, rating: 5 };
      const feedback = createFeedback(h.pool, h.services.deskSchema);
      await Promise.all([
        feedback(owner, app.id, command),
        feedback(owner, app.id, { ...command, commandId: randomUUID() }),
      ]);
      await h.scored(app.id, 3);
      assert.deepEqual(await h.clerks().load(explanation.id), explanation);
      assert.equal(
        (await h.sql("SELECT * FROM @clerk_attempts WHERE explanation_id=$1", [explanation.id]))
          .rowCount,
        1,
      );
      assert.equal(await h.count(app.id, "completed"), 1);
      trials.push(explanation);
    }
  const wire = await h.wire();
  for (const trial of trials) {
    const target = wire.filter((row) => row.target.run_id === trial.originalRunId);
    for (const metric of ["schema-valid", "concise", "clarity"])
      assert.ok(
        target.some(
          (row) =>
            row.status === 200 && row.metadata.some((m) => m.kind === `inngest.score.${metric}`),
        ),
      );
    assert.ok(
      target.some((row) =>
        row.metadata.some(
          (m) =>
            m.kind === "inngest.experiment" &&
            m.values.name === "clerk-v1" &&
            m.values.variant === trial.variant,
        ),
      ),
    );
    assert.ok(target.every((row) => !row.target.step_id));
  }
  return {
    mode: "fixture",
    trials: trials.map(({ id, originalRunId, variant }) => ({ id, originalRunId, variant })),
    sampleCounts: {
      "plain-v1": definition.trialsPerVariant,
      "formal-v1": definition.trialsPerVariant,
    },
    qualityConclusion: "None: deterministic fixtures test plumbing, not live model performance",
    cloud: "deferred",
  };
}
async function failures(h: P4Harness) {
  for (const [fault, failure, attempts] of [
    ["invalid-output", "invalid_output", 1],
    ["provider-error", "provider_error", 2],
    ["timeout", "timeout_uncertain", 1],
    ["transient", null, 2],
  ] as const) {
    const { app, owner } = await h.completed(fault);
    const explanation = await h.explained(app.id);
    assert.equal(explanation.failure, failure);
    assert.equal(
      (await h.sql("SELECT * FROM @clerk_attempts WHERE explanation_id=$1", [explanation.id]))
        .rowCount,
      attempts,
    );
    assert.deepEqual(await h.commands().snapshot(owner, app.id), app);
    await h.scored(app.id, fault === "transient" ? 2 : fault === "invalid-output" ? 1 : 0);
  }
  return { isolated: true };
}
async function restart(h: P4Harness) {
  await h.arm("after-clerk-generation");
  const { app } = await h.completed();
  await h.ready("after-clerk-generation");
  const before = (
    await h.sql(
      "SELECT id,original_run_id,variant,output FROM @clerk_explanations WHERE application_id=$1",
      [app.id],
    )
  ).rows[0];
  await h.services.stopApp(true);
  await h.services.restartApp();
  const saved = await h.explained(app.id);
  await h.scored(app.id, 2);
  assert.equal(saved.originalRunId, before.original_run_id);
  assert.deepEqual(saved.output, before.output);
  assert.equal(
    (await h.sql("SELECT * FROM @clerk_attempts WHERE explanation_id=$1", [saved.id])).rowCount,
    1,
  );
  return { originalRunId: saved.originalRunId, attempts: 1 };
}
async function scoreRetry(h: P4Harness) {
  await h.arm("lose-score-ack");
  const { app } = await h.completed();
  const explanation = await h.explained(app.id);
  await h.scored(app.id, 2);
  const rows = (await h.wire()).filter((row) => row.target.run_id === explanation.originalRunId);
  const writes = rows
    .flatMap((row) => row.metadata)
    .filter((m) => m.kind.startsWith("inngest.score."));
  assert.ok(writes.length > 2);
  assert.equal(new Set(writes.map((m) => `${m.kind}:${m.values.value}`)).size, 2);
  assert.equal(
    (await h.sql("SELECT * FROM @clerk_scores WHERE explanation_id=$1", [explanation.id])).rowCount,
    2,
  );
  return { writes: writes.length, intents: 2 };
}
async function exhaustion(h: P4Harness) {
  await h.arm("after-clerk-generation");
  const first = await h.completed();
  await h.ready("after-clerk-generation");
  await h.arm(`fail-attribution-${first.app.id}`);
  await h.release("after-clerk-generation");
  await h.waitFor(
    "attribution failure receipt",
    async () =>
      (
        await h.sql(
          "SELECT id FROM @clerk_explanations WHERE application_id=$1 AND attribution_failed",
          [first.app.id],
        )
      ).rows[0],
    30000,
  );
  const row = (
    await h.sql("SELECT id FROM @clerk_explanations WHERE application_id=$1", [first.app.id])
  ).rows[0];
  const explanation = await h.clerks().load(row.id);
  assert.equal(explanation.status, "ready");
  assert.equal(explanation.experimentRef, null);
  await h.arm("after-clerk-generation");
  const second = await h.completed();
  await h.ready("after-clerk-generation");
  await h.arm(`fail-scores-${second.app.id}`);
  await h.release("after-clerk-generation");
  await h.explained(second.app.id);
  await h.waitFor(
    "score failure receipts",
    async () => {
      const result = (
        await h.sql(
          "SELECT count(*)::int AS n FROM @clerk_scores s JOIN @clerk_explanations e ON e.id=s.explanation_id WHERE e.application_id=$1 AND s.failed_at IS NOT NULL AND s.accepted_at IS NULL",
          [second.app.id],
        )
      ).rows[0];
      return result.n === 2 ? true : undefined;
    },
    30000,
  );
  for (const entry of [first, second])
    assert.deepEqual(await h.commands().snapshot(entry.owner, entry.app.id), entry.app);
  return {
    attributionFailureVisible: true,
    unconfirmedScoreDeliveries: 2,
    businessStateUnchanged: true,
  };
}
export async function runClerkScenario(h: P4Harness, definition: ClerkScenario) {
  const report = new ScenarioReport(h.services.logDirectory, definition);
  let observed: unknown;
  try {
    observed = await h.withDeadline(report.started + definition.deadlineMs, async () => {
      const actions = {
        exhaustion,
        experiment,
        failures,
        restart,
        "score-retry": scoreRetry,
        browser: browserScenario,
      };
      const result = await actions[definition.action](h, definition);
      const applications = (await h.sql("SELECT status FROM @applications")).rows;
      assert.equal(applications.length, definition.expectedApplications);
      assert.ok(applications.every((row) => row.status === "completed"));
      await h.waitFor("clerk native traces settle", async () => {
        const runs = (await h.services.runs()).filter((r) => r.function.slug.includes("clerk-"));
        const traces = await Promise.all(runs.map((r) => h.services.trace(r.id)));
        return traces.every((trace) =>
          ["COMPLETED", "FAILED", "CANCELLED"].includes(trace.status.toUpperCase()),
        )
          ? true
          : undefined;
      });
      return result;
    });
  } catch (error) {
    report.fail(error);
  }
  report.beginCleanup();
  const runs = await report.attempt(async () =>
    Promise.all(
      (await h.services.runs()).map(async (run) => ({
        ...run,
        trace: await h.services.trace(run.id),
      })),
    ),
  );
  await report.interrupt(() => h.interrupt());
  await report.write({ observed, runs });
  return observed;
}
