import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DepartmentScenario } from "../../packages/ministry/src/testing/department-scenarios.js";
import type { P3Harness, Visitor } from "./harness.js";

type Action = (h: P3Harness, v: Visitor, s: DepartmentScenario) => Promise<void>;
async function applicationRun(h: P3Harness, old: Set<string>, version = "v2") {
  return h.waitFor("application run", async () =>
    (await h.services.runs()).find(
      (run) => !old.has(run.id) && run.function.slug.endsWith(`application-${version}`),
    ),
  );
}
async function waiting(h: P3Harness, id: string, operation: string) {
  return h.waitFor(`native ${operation}`, async () =>
    (await h.services.trace(id)).childrenSpans.find(
      (span) => span.stepOp === operation && span.status === "WAITING",
    ),
  );
}
export const applicationActions: Record<string, Action> = {
  complete: async (h, v, s) => {
    const id = await v.create(s.input.profile);
    await v.complete(id);
    assert.equal(await h.count(id, "completed"), 1);
    const evidence = await h.ledger().evidence(id);
    assert.equal(
      evidence.attempts.filter((row) => row.kind === "consultant").length,
      s.expected.consultantAttempts,
    );
    for (const kind of ["stamp", "permit"])
      assert.equal(evidence.effects.filter((row) => row.kind === kind).length, 3);
    assert.equal(
      (
        await h.sql("SELECT count(*)::int AS n FROM @department_reports WHERE application_id=$1", [
          id,
        ])
      ).rows[0].n,
      3,
    );
  },
  exhaust: async (h, v, s) => {
    const id = await v.create(s.input.profile);
    await v.status(id, "failed");
    const attempts = (await h.ledger().evidence(id)).attempts.filter(
      (row) => row.kind === "consultant",
    );
    assert.equal(attempts.length, 3);
    assert.ok(attempts.every((row) => row.outcome === "failed"));
    // Recovery may invoke a new child, but no fourth actual attempt is admitted.
    await h.services.send("ministry/v2.application.resume", h.signal(id));
    assert.equal(await h.count(id, "completed"), 0);
  },
  reject: async (h, v, s) => {
    const id = await v.create(s.input.profile);
    await v.status(id, "rejected");
    assert.equal(await h.count(id, "completed"), 0);
  },
  missing: async (h, v, s) => {
    const id = await v.create(s.input.profile);
    await v.status(id, "failed");
    const observations = (await h.ledger().evidence(id)).observations;
    assert.ok(
      observations.some(
        (row) => row.value.status === "failed" && row.value.missing.includes("legal"),
      ),
    );
    assert.equal(await h.count(id, "completed"), 0);
    assert.equal(await h.count(id, "recovery_requested"), 0);
  },
  restart: async (h, v) => {
    await h.arm("after-v2-assessment");
    const id = await v.create();
    await h.ready("after-v2-assessment");
    await h.services.stopApp(true);
    await h.services.restartApp();
    await v.complete(id);
    assert.equal(await h.count(id, "report_recorded"), 3);
    assert.equal(await h.count(id, "completed"), 1);
    const receipts = await h.sql(
      "SELECT effect_name FROM @effect_receipts WHERE application_id=$1 AND effect_name LIKE 'assess-%'",
      [id],
    );
    assert.equal(receipts.rows.length, 3);
  },
  "early-report": async (h, v) => {
    await h.arm("before-v2-join");
    const id = await v.create();
    await h.ready("before-v2-join");
    await h.waitFor("three report hints sent before join", async () =>
      (
        await h.sql(
          "SELECT count(*)::int AS n FROM @outbox WHERE application_id=$1 AND topic='ministry/v2.report.recorded' AND status='sent'",
          [id],
        )
      ).rows[0].n === 3
        ? true
        : undefined,
    );
    const previous = new Set((await h.services.runs()).map((run) => run.id));
    await h.services.send("ministry/v2.department.requested", {
      ...(await h.job(id, "demo-other")),
      jobKey: "assessment",
    });
    await h.waitFor("duplicate department consumed while reviewing", async () =>
      (await h.services.runs()).find(
        (run) =>
          !previous.has(run.id) &&
          run.function.slug.endsWith("records-department-v2") &&
          run.status.toUpperCase() === "COMPLETED",
      ),
    );
    assert.equal(await h.count(id, "report_recorded"), 3);
    assert.equal(
      (await h.ledger().evidence(id)).effects.filter((row) => row.kind === "stamp").length,
      3,
    );
    await h.release("before-v2-join");
    await v.complete(id);
    assert.equal(await h.count(id, "completed"), 1);
  },
  "lost-report": async (h, v) => {
    await h.arm("before-v2-review-wait");
    await h.arm("lose-report-signal", "next");
    const id = await v.create();
    await h.ready("before-v2-review-wait");
    await h.waitFor("three committed reports", async () =>
      (await h.count(id, "report_recorded")) === 3 ? true : undefined,
    );
    await h.release("before-v2-review-wait");
    await v.complete(id);
    assert.equal(
      (
        await h.sql(
          "SELECT count(*)::int AS n FROM @outbox WHERE application_id=$1 AND topic='ministry/v2.report.recorded' AND status='sent'",
          [id],
        )
      ).rows[0].n,
      0,
    );
    const observations = (await h.ledger().evidence(id)).observations;
    assert.ok(
      observations.some(
        (row) => row.step_id.startsWith("report-wake-") && row.value.matched === false,
      ),
    );
  },
  "expired-join": async (h, _v, s) => {
    await h.arm("before-v2-review-wait");
    await h.arm("lose-report-signal", "next");
    const app = await h.seedReview(s.timingOverrides);
    await h.services.send("ministry/v2.application.resume", h.signal(app.id));
    await h.ready("before-v2-review-wait");
    const final = await h
      .commands()
      .perform(
        { applicationId: app.id, workflowVersion: "v2", effectName: "timely-final-report" },
        { kind: "record_report", department: "legal", approved: true },
      );
    assert.equal(final.receipt.outcome, "accepted");
    await h.waitFor("overall database deadline", async () =>
      (
        await h.sql(
          "SELECT clock_timestamp()>=overall_due_at AS due FROM @applications WHERE id=$1",
          [app.id],
        )
      ).rows[0].due
        ? true
        : undefined,
    );
    await h.release("before-v2-review-wait");
    await h.waitFor("native join rereads expired state", async () =>
      (await h.ledger().evidence(app.id)).observations.find(
        (row) => row.step_id === "join-1" && row.value.status === "expired",
      ),
    );
    assert.ok(
      (await h.ledger().evidence(app.id)).observations.some(
        (row) => row.step_id === "report-wake-0" && row.value.matched === false,
      ),
    );
  },
  "early-signature": async (h, v) => {
    await h.arm("before-v2-signature-wait");
    const id = await v.create();
    await h.ready("before-v2-signature-wait");
    await v.mutate(id, "signature");
    await h.waitFor(
      "signature sent before listener",
      async () =>
        (
          await h.sql(
            "SELECT id FROM @outbox WHERE application_id=$1 AND topic='ministry/v2.application.signed' AND status='sent'",
            [id],
          )
        ).rows[0],
    );
    await h.release("before-v2-signature-wait");
    await v.status(id, "completed");
  },
  signature: async (h, v) => {
    const old = new Set((await h.services.runs()).map((run) => run.id));
    const id = await v.create();
    await v.status(id, "awaiting_signature");
    const run = await applicationRun(h, old);
    await waiting(h, run.id, "WAIT_FOR_EVENT");
    await v.mutate(id, "signature");
    await v.status(id, "completed");
    const waits = (await readFile(join(h.services.logDirectory, "waits.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.ok(waits.some((row) => row.applicationId === id && row.matched));
  },
  withdraw: async (h, v) => {
    const old = new Set((await h.services.runs()).map((run) => run.id));
    const id = await v.create();
    await v.status(id, "awaiting_signature");
    const run = await applicationRun(h, old);
    await waiting(h, run.id, "WAIT_FOR_EVENT");
    await v.mutate(id, "signature");
    await waiting(h, run.id, "SLEEP");
    await v.mutate(id, "withdrawal");
    await h.waitFor("native cancellation", async () =>
      (await h.services.runs()).find(
        (item) => item.id === run.id && item.status.toUpperCase() === "CANCELLED",
      ),
    );
    await v.status(id, "withdrawn");
    assert.equal(await h.count(id, "completed"), 0);
  },
  "fail-fast": async (h, v) => {
    const id = await v.create();
    await v.complete(id);
    const original = (
      await h.sql(
        "SELECT effect_name,receipt FROM @effect_receipts WHERE application_id=$1 AND receipt->>'operation'='complete' AND receipt->>'outcome'='accepted'",
        [id],
      )
    ).rows[0];
    const replay = await h
      .commands()
      .perform(
        { applicationId: id, workflowVersion: "v2", effectName: original.effect_name },
        { kind: "complete" },
      );
    assert.equal(replay.receipt.id, original.receipt.id);
    assert.equal(replay.receipt.outcome, "accepted");
    const old = new Set((await h.services.runs()).map((run) => run.id));
    await h.services.send("ministry/v2.completion.checked", h.signal(id));
    await h.waitFor("permanent rejection", async () =>
      (await h.services.runs()).find(
        (run) =>
          !old.has(run.id) &&
          run.function.slug.endsWith("completion-check-v2") &&
          run.status.toUpperCase() === "FAILED",
      ),
    );
    assert.equal(
      (await h.ledger().evidence(id)).attempts.filter((row) => row.kind === "validation").length,
      1,
    );
    assert.equal(
      (
        await h.sql(
          "SELECT receipt->>'outcome' AS outcome FROM @effect_receipts WHERE application_id=$1 AND effect_name='check-completed-application'",
          [id],
        )
      ).rows[0].outcome,
      "already_completed",
    );
    assert.equal(await h.count(id, "completed"), 1);
  },
  upgrade: async (h, v) => {
    await h.services.restartApp("v1");
    await h.arm("before-signature-wait");
    const oldId = await v.create();
    await h.ready("before-signature-wait");
    await h.services.stopApp(true);
    await h.services.restartApp("v2");
    await v.mutate(oldId, "signature");
    await v.status(oldId, "completed");
    const newId = await v.create();
    await v.complete(newId);
    const versions = (
      await h.sql(
        "SELECT workflow_version FROM @applications WHERE id=ANY($1::uuid[]) ORDER BY workflow_version",
        [[oldId, newId]],
      )
    ).rows.map((row) => row.workflow_version);
    assert.deepEqual(versions, ["v1", "v2"]);
  },
};
