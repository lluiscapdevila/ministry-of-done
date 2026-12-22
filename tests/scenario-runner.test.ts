import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { clerkScenarios } from "../packages/ministry/src/testing/clerk-scenarios.js";
import { departmentScenarios } from "../packages/ministry/src/testing/department-scenarios.js";
import { deskScenarios } from "../packages/ministry/src/testing/desk-scenarios.js";
import { runBefore, scenarioDeadline } from "../scripts/deadline.js";
import { waitFor } from "../scripts/local-services.js";
import { runScenario } from "../scripts/p3/runner.js";
import { P4Harness } from "../scripts/p4/harness.js";
import { runClerkScenario } from "../scripts/p4/runner.js";
import { runDeskScenario } from "../scripts/p5/runner.js";
import { ScenarioReport } from "../scripts/scenario-report.js";

async function fixture(t: TestContext) {
  const h = new P4Harness();
  await mkdir(h.services.logDirectory, { recursive: true });
  t.after(() => rm(h.services.logDirectory, { recursive: true, force: true }));
  const cancelled = t.mock.method(h.services, "cancelPending", async () => {});
  return {
    h,
    cancelled,
    report: async (id: string) =>
      JSON.parse(await readFile(join(h.services.logDirectory, `${id}.json`), "utf8")),
  };
}

test("P3 setup failure writes evidence and preserves the original error", async (t) => {
  const { h, cancelled, report } = await fixture(t),
    failure = new Error("visitor setup failed");
  t.mock.method(h, "visitor", async () => {
    throw failure;
  });
  const definition = departmentScenarios[0];
  assert.ok(definition);
  await assert.rejects(runScenario(h, definition), (error) => error === failure);
  assert.ok(cancelled.mock.callCount() > 0);
  assert.equal((await report(definition.id)).passed, false);
  assert.equal((await report(definition.id)).error, failure.message);
});

test("P5 browser launch failure writes evidence and cancels native work", async (t) => {
  const { h, cancelled, report } = await fixture(t),
    failure = new Error("browser launch failed");
  t.mock.method(h, "browser", async () => {
    throw failure;
  });
  const definition = deskScenarios[0];
  assert.ok(definition);
  await assert.rejects(runDeskScenario(h, definition), (error) => error === failure);
  assert.ok(cancelled.mock.callCount() > 0);
  assert.equal((await report(definition.id)).passed, false);
});

test("report failure cannot mask the action error or skip cancellation", async (t) => {
  const { h, cancelled } = await fixture(t),
    failure = new Error("action failed");
  t.mock.method(h, "arm", async () => {
    throw failure;
  });
  t.mock.method(h.services, "runs", async () => []);
  await rm(h.services.logDirectory, { recursive: true });
  const definition = clerkScenarios.find((d) => d.action === "restart");
  assert.ok(definition);
  await assert.rejects(
    runClerkScenario(h, definition),
    (error) =>
      error instanceof AggregateError && error.cause === failure && error.errors.length === 2,
  );
  assert.ok(cancelled.mock.callCount() > 0);
});

test("P4 trace settling after the absolute deadline cannot produce passing evidence", async (t) => {
  const { h, report } = await fixture(t),
    definition = clerkScenarios.find((d) => d.action === "restart");
  assert.ok(definition);
  const start = 1000000;
  let now = start;
  t.mock.method(Date, "now", () => now);
  for (const method of ["arm", "ready", "completed"] as const)
    t.mock.method(h, method, async () => ({ app: { id: "application" } }));
  for (const method of ["stopApp", "restartApp"] as const)
    t.mock.method(h.services, method, async () => {});
  t.mock.method(h, "explained", async () => ({
    originalRunId: "original",
    output: { text: "Complete." },
  }));
  t.mock.method(h, "scored", async () => {
    now = start + definition.deadlineMs - 10;
  });
  t.mock.method(h, "sql", async (query: string) => {
    if (query.startsWith("SELECT id,original_run_id"))
      return { rows: [{ original_run_id: "original", output: { text: "Complete." } }] };
    if (query.startsWith("SELECT * FROM @clerk_attempts")) return { rowCount: 1 };
    if (query === "SELECT status FROM @applications") return { rows: [{ status: "completed" }] };
    throw new Error(`Unexpected SQL: ${query}`);
  });
  t.mock.method(h.services, "runs", async () => [
    { id: "run", function: { slug: "clerk-explanation-v1" } },
  ]);
  t.mock.method(h.services, "trace", async () => {
    now = start + definition.deadlineMs + 5;
    return { status: "COMPLETED" };
  });
  await assert.rejects(runClerkScenario(h, definition), /deadline/);
  const result = await report(definition.id);
  assert.equal(result.passed, false);
  assert.equal(result.elapsedMs, definition.deadlineMs + 5);
});

test("deadline interruption drains owned work before returning and clears timers", async () => {
  let release = () => {},
    drained = false;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await assert.rejects(
    runBefore(
      Date.now() + 10,
      async () => {
        await pending;
        drained = true;
      },
      async () => {
        release();
      },
    ),
    /deadline/,
  );
  assert.equal(drained, true);
  assert.equal(
    await runBefore(
      Date.now() + 1000,
      async () => 42,
      async () => {
        throw new Error("unexpected interrupt");
      },
    ),
    42,
  );
});

test("undrained work and failed interruption are bounded and retain the deadline error", async () => {
  const failure = new Error("interrupt failed");
  await assert.rejects(
    runBefore(
      Date.now() + 10,
      () => new Promise<never>(() => {}),
      async () => {
        throw failure;
      },
      10,
    ),
    (error) =>
      error instanceof AggregateError &&
      /deadline/.test(String(error.cause)) &&
      error.errors.includes(failure) &&
      error.errors.length === 3,
  );
});

test("nested service polling and late continuations retain the scenario budget", async (t) => {
  const { h } = await fixture(t);
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  await assert.rejects(
    h.withDeadline(1010, async () =>
      waitFor(
        "service ready",
        async () => {
          now = 1011;
          return true;
        },
        15000,
      ),
    ),
    /deadline/,
  );
  assert.equal(h.remaining(), 15000); // Finalization is outside the expired scope.
  const pending = scenarioDeadline.run(1010, async () => {
    await Promise.resolve();
    assert.throws(() => h.remaining(), /deadline/);
  });
  await pending;
});

test("finalization drains late I/O, skips expired work, and still interrupts before writing", async (t) => {
  const { h, report: read } = await fixture(t);
  let now = 1000,
    drained = false,
    interrupted = false;
  t.mock.method(Date, "now", () => now);
  const report = new ScenarioReport(h.services.logDirectory, { id: "cleanup" });
  report.beginCleanup();
  const lateEvidence = await report.attempt(async () => {
    await Promise.resolve();
    now += 15001;
    drained = true;
    return { trace: "retained" };
  });
  assert.deepEqual(lateEvidence, { trace: "retained" });
  assert.equal(drained, true);
  await report.attempt(async () => {
    assert.fail("expired cleanup must not start");
  });
  await report.interrupt(async () => {
    interrupted = true;
    throw new AggregateError([new Error("native cancellation failed")], "interrupt failed");
  });
  await assert.rejects(report.write({}), /deadline/);
  assert.equal(interrupted, true);
  const saved = await read("cleanup");
  assert.equal(saved.passed, false);
  assert.deepEqual(saved.failures[2], {
    message: "interrupt failed",
    errors: ["native cancellation failed"],
  });
});
