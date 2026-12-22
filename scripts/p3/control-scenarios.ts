import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { P3Harness } from "./harness.js";

async function attempts(h: P3Harness, id: string, kind: string, count: number) {
  return h.waitFor(
    `${count} completed ${kind} jobs`,
    async () => {
      const rows = (await h.ledger().evidence(id)).attempts.filter(
        (row) => row.kind === kind && row.outcome === "succeeded",
      );
      return rows.length === count ? rows : undefined;
    },
    20000,
  );
}
export const controlActions: Record<string, (h: P3Harness) => Promise<void>> = {
  queue: async (h) => {
    const { app } = await h.seedClosed();
    const { app: other } = await h.seedClosed();
    const before = new Set((await h.services.runs()).map((run) => run.id));
    await h.arm("stamp-active");
    await h.services.send("ministry/v2.stamp.requested", await h.job(app.id, "demo-blocker"));
    await h.ready("stamp-active");
    await h.services.send("ministry/v2.stamp.requested", await h.job(app.id, "demo-routine"));
    await h.services.send("ministry/v2.stamp.requested", await h.job(app.id, "demo-minister"));
    const backlog = await h.waitFor("two native queued stamp runs", async () => {
      const queued = (await h.services.runs()).filter(
        (run) =>
          !before.has(run.id) &&
          run.function.slug.endsWith("stamp-v2") &&
          run.status.toUpperCase() === "QUEUED",
      );
      return queued.length === 2 ? queued : undefined;
    });
    await h.ledger().observe(app.id, "scenario", "queue-backlog", backlog);
    await h.services.send("ministry/v2.stamp.requested", await h.job(other.id, "demo-other"));
    const independent = await attempts(h, other.id, "stamp", 1);
    assert.equal((await h.ledger().evidence(app.id)).attempts[0]?.outcome, "running");
    await h.release("stamp-active");
    const rows = await attempts(h, app.id, "stamp", 3);
    assert.deepEqual(
      rows.map((row) => row.job_key),
      ["records-demo-blocker", "records-demo-minister", "records-demo-routine"],
    );
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].started_at >= rows[i - 1].finished_at);
    assert.ok(independent[0].finished_at < rows[0].finished_at);
  },
  throttle: async (h) => {
    const { app } = await h.seedClosed();
    const { app: other } = await h.seedClosed();
    for (const job of ["demo-blocker", "demo-routine", "demo-minister"] as const)
      await h.services.send("ministry/v2.permit.requested", await h.job(app.id, job));
    await h.services.send("ministry/v2.permit.requested", await h.job(other.id, "demo-other"));
    const independent = await attempts(h, other.id, "permit", 1);
    const rows = await attempts(h, app.id, "permit", 3);
    // Pinned scheduler has sub-second ticks. The native 3-second budget allows one second of quantization.
    for (let i = 1; i < rows.length; i++)
      assert.ok(rows[i].started_at.getTime() - rows[i - 1].started_at.getTime() >= 2000);
    assert.ok(independent[0].started_at < rows[2].started_at);
  },
  debounce: async (h) => {
    const first = await h.seedClosed();
    const second = await h.seedClosed();
    const api = h.commands();
    const old = new Set((await h.services.runs()).map((run) => run.id));
    for (const target of [first, second, first, first])
      await api.execute(target.owner, {
        kind: "inquire",
        commandId: randomUUID(),
        applicationId: target.app.id,
      });
    await h.waitFor("latest replies per key", async () => {
      const a = await h.ledger().evidence(first.app.id);
      const b = await h.ledger().evidence(second.app.id);
      return a.replies.length === 1 && b.replies.length === 1 ? { a, b } : undefined;
    });
    assert.deepEqual(
      (await h.ledger().evidence(first.app.id)).replies.map((row) => row.sequence),
      [3],
    );
    const runs = await h.waitFor("two debounce executions", async () => {
      const runs = (await h.services.runs()).filter(
        (run) => !old.has(run.id) && run.function.slug.endsWith("inquiry-v2"),
      );
      return runs.length === 2 && runs.every((run) => run.status.toUpperCase() === "COMPLETED")
        ? runs
        : undefined;
    });
    assert.equal(runs.length, 2);
    // A late duplicate of an older hint must read the newest authoritative sequence.
    await h.services.send("ministry/v2.inquiry.requested", {
      ...h.signal(first.app.id),
      sequence: 1,
    });
    await h.waitFor("late hint handled", async () =>
      (await h.services.runs()).filter(
        (run) =>
          !old.has(run.id) &&
          run.function.slug.endsWith("inquiry-v2") &&
          run.status.toUpperCase() === "COMPLETED",
      ).length === 3
        ? true
        : undefined,
    );
    assert.deepEqual(
      (await h.ledger().evidence(first.app.id)).replies.map((row) => row.sequence),
      [3],
    );
  },
  archive: async (h) => {
    const { app } = await h.seedClosed();
    const { app: partial } = await h.seedClosed();
    for (const department of app.policy.requiredDepartments)
      await h.services.send("ministry/v2.report.recorded", { ...h.signal(app.id), department });
    await h.services.send("ministry/v2.report.recorded", {
      ...h.signal(partial.id),
      department: "records",
    });
    await h.waitFor("full dossier and timeout flush", async () => {
      const a = await h.ledger().evidence(app.id);
      const b = await h.ledger().evidence(partial.id);
      return a.archived.length === 3 && b.archived.length === 1 ? true : undefined;
    });
    assert.deepEqual(
      (await h.ledger().evidence(app.id)).batches.map((row) => row.input_count),
      [3],
    );
    assert.deepEqual(
      (await h.ledger().evidence(partial.id)).batches.map((row) => row.input_count),
      [1],
    );
    const previousRuns = new Set((await h.services.runs()).map((run) => run.id));
    const originalArchive = (await h.ledger().evidence(app.id)).archived;
    for (const department of app.policy.requiredDepartments)
      await h.services.send("ministry/v2.report.recorded", { ...h.signal(app.id), department });
    await h.waitFor("duplicate dossier completed", async () =>
      (await h.services.runs()).find(
        (run) =>
          !previousRuns.has(run.id) &&
          run.function.slug.endsWith("archive-v2") &&
          run.status.toUpperCase() === "COMPLETED",
      ),
    );
    assert.equal((await h.ledger().evidence(app.id)).batches.length, 2);
    assert.deepEqual((await h.ledger().evidence(app.id)).archived, originalArchive);
  },
};
