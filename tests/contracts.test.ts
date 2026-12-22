import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { readLocalConfig } from "../packages/ministry/src/config.js";
import { ProbeStore } from "../packages/ministry/src/testing/probe-store.js";
import {
  assertCounts,
  scenarioSchema,
  scenarios,
} from "../packages/ministry/src/testing/scenarios.js";
import { forbiddenImports } from "../scripts/boundaries.js";
import { remainingUntil } from "../scripts/deadline.js";
import { LocalServices } from "../scripts/local-services.js";

const local = {
  INNGEST_DEV: "1",
  INNGEST_BASE_URL: "http://127.0.0.1:8288",
  MINISTRY_DATABASE_URL: "postgresql://test@127.0.0.1:5432/test",
  MINISTRY_SCHEMA: "p0_test",
  MINISTRY_PORT: "3000",
};
test("P0 rejects Cloud credentials, remote URLs, unsafe schemas and implicit Cloud mode", () => {
  assert.equal(readLocalConfig(local).MINISTRY_PORT, 3000);
  for (const override of [
    { INNGEST_DEV: "0" },
    { INNGEST_BASE_URL: "https://api.inngest.com" },
    { MINISTRY_DATABASE_URL: "postgresql://test@production.example/test" },
    { INNGEST_SIGNING_KEY: "test-only-key" },
    { MINISTRY_SCHEMA: 'p0_x"; DROP DATABASE anything;' },
  ])
    assert.throws(() => readLocalConfig({ ...local, ...override }));
});
test("scenario contracts require bounded execution and detect incorrect effects", () => {
  assert.equal(new Set(scenarios.map((scenario) => scenario.id)).size, scenarios.length);
  const scenario = scenarios[0];
  assert.ok(scenario);
  assert.throws(() => scenarioSchema.parse({ ...scenario, timeoutMs: Infinity }));
  assert.throws(() => assertCounts(scenario, { prepared: 2, transient: 3, completed: 1 }));
  assert.throws(() =>
    assertCounts(scenario, { prepared: 1, transient: 3, completed: 1, unexpected: 1 }),
  );
});
test("deadline budgets are shared and cannot accept a late result", () => {
  assert.equal(remainingUntil(1000, 900), 100);
  assert.throws(() => remainingUntil(1000, 1000));
  assert.throws(() => remainingUntil(1000, 1001));
});
test("failed Postgres startup removes its temporary directory", async () => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), "ministry-startup-test-"));
  const previousBin = process.env.PG_BINDIR;
  const previousDatabase = process.env.MINISTRY_TEST_DATABASE_URL;
  process.env.PG_BINDIR = "/nonexistent-ministry-p0-bin";
  delete process.env.MINISTRY_TEST_DATABASE_URL;
  try {
    const services = new LocalServices(temporaryRoot);
    await assert.rejects(services.start(), /P0 startup failed/);
    await services.cancelPending();
    await services.close();
    assert.deepEqual(await readdir(temporaryRoot), []);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
    if (previousBin === undefined) delete process.env.PG_BINDIR;
    else process.env.PG_BINDIR = previousBin;
    if (previousDatabase === undefined) delete process.env.MINISTRY_TEST_DATABASE_URL;
    else process.env.MINISTRY_TEST_DATABASE_URL = previousDatabase;
  }
});
test("boundary check rejects infrastructure dependencies and indirect escapes", () => {
  const filename = resolve("packages/ministry/src/domain/state.ts");
  for (const source of [
    'import pg from "pg";',
    'export * from "../adapters/store.js";',
    'const sdk = import("inngest");',
    'import fs from "node:fs";',
  ])
    assert.equal(forbiddenImports(filename, source).length, 1);
  assert.deepEqual(forbiddenImports(filename, 'import type { State } from "./types.js";'), []);
});

for (const failingOperation of ["drop", "close"] as const) {
  test(`cleanup can retry a failed ${failingOperation} without repeating completed work`, async (t) => {
    const services = new LocalServices();
    services.store = new ProbeStore(local.MINISTRY_DATABASE_URL, "p0_cleanup");
    const closePool = services.store.close.bind(services.store);
    let dropAttempts = 0;
    let closeAttempts = 0;
    t.mock.method(services.store, "drop", async () => {
      dropAttempts++;
      if (failingOperation === "drop" && dropAttempts === 1) throw new Error("transient drop");
    });
    t.mock.method(services.store, "close", async () => {
      closeAttempts++;
      if (failingOperation === "close" && closeAttempts === 1) throw new Error("transient close");
      await closePool();
    });
    const first = services.close();
    assert.equal(services.close(), first);
    await assert.rejects(first, /transient/);
    assert.equal(closeAttempts, failingOperation === "drop" ? 0 : 1);
    await services.close();
    await services.close();
    assert.equal(dropAttempts, failingOperation === "drop" ? 2 : 1);
    assert.equal(closeAttempts, failingOperation === "close" ? 2 : 1);
  });
}

test("v2 jobs accept native invoke metadata but reject unknown business fields and excessive jobs", async () => {
  const { jobSchema } = await import("../packages/ministry/src/workflows/contracts.js");
  const job = {
    applicationId: "123e4567-e89b-42d3-a456-426614174000",
    sessionKey: "123e4567-e89b-42d3-a456-426614174001",
    receiptId: "123e4567-e89b-42d3-a456-426614174002",
    workflowVersion: "v2",
    policyVersion: "v1",
    department: "legal",
    jobKey: "assessment",
    minister: false,
  };
  assert.deepEqual(jobSchema.parse({ ...job, _inngest: { caller: "native" } }), job);
  assert.throws(() => jobSchema.parse({ ...job, consultantFailures: 999 }));
  assert.throws(() => jobSchema.parse({ ...job, jobKey: "unbounded-job-1000" }));
  assert.throws(() => jobSchema.parse({ ...job, workflowVersion: "v1" }));
});
