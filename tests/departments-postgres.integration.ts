import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Pool } from "pg";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { JourneyLog } from "../packages/ministry/src/adapters/postgres/journey.js";
import {
  deskMigrations,
  migrate,
  verticalSliceMigrations,
} from "../packages/ministry/src/adapters/postgres/migrate.js";
import { Recovery } from "../packages/ministry/src/adapters/postgres/recovery.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import { WorkflowLedger } from "../packages/ministry/src/adapters/postgres/workflow-ledger.js";
import {
  CommandError,
  type MinistryStore,
} from "../packages/ministry/src/application/contracts.js";
import {
  type Application,
  policyV1,
  requestApplication,
} from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";
import { recordWorkflowFailure } from "../packages/ministry/src/workflows/application.js";
import { recordJourneyFailure } from "../packages/ministry/src/workflows/journey.js";
import { assessConsultation } from "../packages/ministry/src/workflows/journey-review.js";
import { LocalServices, root, waitFor } from "../scripts/local-services.js";

import { countQueries } from "./query-counts.js";

const services = new LocalServices();
const schema = services.deskSchema;
let pool: Pool;
let store: PostgresMinistryStore;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const api = (version: "v1" | "v2" = "v2") => createCommands(store, version);
const effect = (id: string, name: string) => ({
  applicationId: id,
  workflowVersion: "v2",
  effectName: name,
});
const ledger = () => new WorkflowLedger(pool, schema);
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 10, application_name: schema });
  store = new PostgresMinistryStore(pool, schema, { admission: "test-bypass" });
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
});
after(async () => {
  await pool?.end();
  await services.close();
});
async function request(version: "v1" | "v2" = "v2", scenario = "standard") {
  const commands = api(version);
  const owner = await commands.createSession();
  const command = { kind: "request", scenario, commandId: randomUUID() };
  return { owner, command, ...(await commands.execute(owner, command)) };
}
async function seed(completeReports = false, overall = false) {
  const owner = await api().createSession();
  const now = await store.transaction((tx) => tx.now());
  let app = requestApplication(randomUUID(), owner.sessionId, now - 10000, {
    scenario: "standard",
    workflowVersion: "v2",
    policy: policyV1,
  });
  app = transition(app, { kind: "begin_review" }, now - 9999).application;
  for (const department of completeReports
    ? app.policy.requiredDepartments
    : (["records", "compliance"] as const))
    app = transition(
      app,
      { kind: "record_report", department, approved: true },
      now - 9998,
    ).application;
  app = { ...app, reviewDueAt: now + 1500, overallDueAt: overall ? now + 1500 : app.overallDueAt };
  await store.transaction((tx) => tx.insertApplication(app));
  return app;
}
async function deadline(app: Application) {
  await waitFor(
    "database deadline elapsed",
    async () =>
      (await store.transaction((tx) => tx.now())) >= (app.reviewDueAt ?? 0) ? true : undefined,
    5000,
  );
}
async function blocked() {
  await waitFor(
    "real competing row lock",
    async () =>
      (
        await pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",
          [schema],
        )
      ).rows[0],
  );
}
function barrier() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

test("P2 upgrade preserves v1 receipts and routes new v2 intents without mutating saved scenarios", async () => {
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  await migrate(pool, schema, await verticalSliceMigrations(join(root, "migrations")));
  const old = await request("v1");
  const intent = (
    await sql("SELECT id,topic FROM @outbox WHERE application_id=$1", [old.application.id])
  ).rows[0];
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
  assert.equal((await api("v1").execute(old.owner, old.command)).receipt.id, old.receipt.id);
  assert.deepEqual(
    (await sql("SELECT id,topic FROM @outbox WHERE application_id=$1", [old.application.id]))
      .rows[0],
    intent,
  );
  const next = await request();
  assert.equal(
    (await sql("SELECT topic FROM @outbox WHERE application_id=$1", [next.application.id])).rows[0]
      .topic,
    "ministry/v2.application.requested",
  );
  await assert.rejects(
    sql("UPDATE @applications SET scenario='flaky-consultant',version=version+1 WHERE id=$1", [
      next.application.id,
    ]),
    /immutable/,
  );
  await assert.rejects(
    async () =>
      api().execute(next.owner, {
        kind: "request",
        scenario: "arbitrary-fault",
        commandId: randomUUID(),
      }),
    (error: unknown) => error instanceof CommandError && error.code === "invalid_input",
  );
});
test("inquiry intake atomically limits twenty intents; receipt replay does not consume another slot", async () => {
  const { application, owner } = await request();
  const command = { kind: "inquire", applicationId: application.id, commandId: randomUUID() };
  const [a, b] = await Promise.all([api().execute(owner, command), api().execute(owner, command)]);
  assert.equal(a.receipt.id, b.receipt.id);
  for (let i = 1; i < 20; i++) await api().execute(owner, { ...command, commandId: randomUUID() });
  await assert.rejects(
    api().execute(owner, { ...command, commandId: randomUUID() }),
    (error: unknown) => error instanceof CommandError && error.code === "limit_exhausted",
  );
  assert.equal((await api().execute(owner, command)).receipt.id, a.receipt.id);
  assert.equal(
    (
      await sql("SELECT count(*)::int AS n FROM @inquiries WHERE application_id=$1", [
        application.id,
      ])
    ).rows[0].n,
    20,
  );
  assert.equal(
    (
      await sql(
        "SELECT count(*)::int AS n FROM @audit_entries WHERE application_id=$1 AND kind='inquiry_requested'",
        [application.id],
      )
    ).rows[0].n,
    20,
  );
  assert.equal(await ledger().reply(application.id, "newest"), 20);
  assert.equal(await ledger().reply(application.id, "duplicate"), 20);
  assert.equal((await ledger().evidence(application.id)).replies.length, 1);
  const other = await api().createSession();
  await assert.rejects(
    api().execute(other, { ...command, commandId: randomUUID() }),
    (error: unknown) => error instanceof CommandError && error.code === "not_found",
  );
});
test("journey checkpoints read only their own fact and wait for the intended desk", async () => {
  const {
    application: { id },
  } = await request("v2", "ministry-journey-v1");
  const claim = await ledger().begin({
    applicationId: id,
    kind: "stamp",
    jobKey: "first",
    runId: "run",
  });
  assert.equal(claim.state, "started");
  assert.equal(await ledger().stampStarted(id, "other"), false);
  assert.equal(await ledger().stampStarted(id, "first"), true);
  await ledger().finish(claim.id, true);
  const reads = await countQueries(pool, async (observed) => {
    const work = new WorkflowLedger(observed, schema);
    assert.deepEqual(await work.effectKeys(id, "stamp"), ["first"]);
    assert.deepEqual(await work.effectKeys(id, "permit"), []);
    assert.equal(await work.stampStarted(id, "first"), true);
    assert.equal(await work.archiveCount(id), 0);
  });
  assert.equal(reads.statements.length, 4);
  assert.equal(reads.total, 16); // BEGIN, local settings, fact, COMMIT per checkpoint.
});
test("consultant budget remains three across parent runs and successful work replays one effect", async () => {
  const { application } = await request();
  const work = {
    applicationId: application.id,
    kind: "consultant" as const,
    jobKey: "legal-assessment",
    runId: "first-parent",
  };
  for (let ordinal = 1; ordinal <= 3; ordinal++) {
    const result = await ledger().begin({ ...work, runId: `parent-${ordinal}` });
    assert.equal(result.state, "started");
    if (result.state !== "started") throw new Error("missing attempt");
    assert.equal(result.ordinal, ordinal);
    await ledger().finish(result.id, false);
  }
  assert.equal((await ledger().begin({ ...work, runId: "recovery" })).state, "exhausted");
  const stamp = await ledger().begin({ ...work, kind: "stamp" });
  assert.equal(stamp.state, "started");
  if (stamp.state !== "started") throw new Error("missing stamp");
  await Promise.all([ledger().finish(stamp.id, true), ledger().finish(stamp.id, true)]);
  assert.equal((await ledger().begin({ ...work, kind: "stamp" })).state, "cached");
  assert.equal((await ledger().evidence(application.id)).effects.length, 1);
});
test("report recorded under its lock before the deadline remains eligible when commit is delayed", async () => {
  const app = await seed();
  const entered = barrier();
  const resume = barrier();
  const paused: MinistryStore = {
    createSession: (id) => store.createSession(id),
    readApplication: (id, owner) => store.readApplication(id, owner),
    transaction: (work) =>
      store.transaction((tx) =>
        work({
          ...tx,
          saveApplication: async (before, decision) => {
            await tx.saveApplication(before, decision);
            entered.release();
            await resume.promise;
          },
        }),
      ),
  };
  const report = createCommands(paused).perform(effect(app.id, "last-report"), {
    kind: "record_report",
    department: "legal",
    approved: true,
  });
  await entered.promise;
  const join = api().perform(effect(app.id, "join-later"), { kind: "finish_review" });
  try {
    await blocked();
    await deadline(app);
  } finally {
    resume.release();
  }
  assert.equal((await report).receipt.outcome, "accepted");
  assert.equal((await join).application.status, "awaiting_signature");
});
for (const overall of [false, true])
  test(`report waiting behind a row lock samples the ${overall ? "overall" : "review"} deadline after acquiring it`, async () => {
    const app = await seed(false, overall);
    const blocker = await pool.connect();
    await blocker.query("BEGIN");
    await blocker.query(`SELECT id FROM "${schema}".applications WHERE id=$1 FOR UPDATE`, [app.id]);
    const report = api().perform(effect(app.id, "late-report"), {
      kind: "record_report",
      department: "legal",
      approved: true,
    });
    try {
      await blocked();
      await deadline(app);
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
    }
    const result = await report;
    assert.equal(result.receipt.outcome, "deadline_elapsed");
    assert.equal(result.application.reports.length, 2);
    const joined = await api().perform(effect(app.id, "join-after-deadline"), {
      kind: "finish_review",
    });
    assert.equal(joined.application.status, overall ? "expired" : "failed");
  });
test("join after the overall deadline expires despite all three timely reports", async () => {
  const app = await seed(true, true);
  await deadline(app);
  const result = await api().perform(effect(app.id, "late-join"), { kind: "finish_review" });
  assert.equal(result.application.status, "expired");
  assert.equal(result.application.reports.length, 3);
});

test("archive receipts require a real approved report and a batch belonging to that application", async () => {
  const a = await seed(true);
  const b = await seed(true);
  const missing = await request();
  await ledger().batch(a.id, "batch-a", 3);
  await ledger().batch(b.id, "batch-b", 3);
  await assert.rejects(ledger().archive(a.id, "records", "batch-b"), /foreign key/);
  await assert.rejects(
    ledger().archive(missing.application.id, "records", "batch-a"),
    (error: unknown) => error instanceof CommandError && error.code === "invalid_input",
  );
  await Promise.all([
    ledger().archive(a.id, "records", "batch-a"),
    ledger().archive(a.id, "records", "batch-a"),
  ]);
  assert.equal((await ledger().evidence(a.id)).archived.length, 1);
});

test("concurrent work claims admit one attempt; expired leases fence late completion and preserve budget", async () => {
  const { application } = await request();
  const work = {
    applicationId: application.id,
    kind: "consultant" as const,
    jobKey: "legal-assessment",
    runId: "first",
  };
  const claims = await Promise.all([
    ledger().begin(work),
    ledger().begin({ ...work, runId: "duplicate" }),
  ]);
  assert.deepEqual(claims.map((claim) => claim.state).sort(), ["busy", "started"]);
  const original = claims.find((claim) => claim.state === "started");
  assert.ok(original && original.state === "started");
  await sql(
    "UPDATE @work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [original.id],
  );
  const replacement = await ledger().begin({ ...work, runId: "recovery" });
  assert.equal(replacement.state, "started");
  if (replacement.state !== "started") throw new Error("Missing replacement");
  assert.equal(replacement.ordinal, 2);
  await ledger().finish(original.id, true);
  assert.equal((await ledger().evidence(application.id)).effects.length, 0);
  await ledger().finish(replacement.id, true);
  assert.equal((await ledger().begin(work)).state, "cached");
  assert.deepEqual(
    (await ledger().evidence(application.id)).attempts.map((row) => row.outcome),
    ["abandoned", "succeeded"],
  );
});

test("successful work committing across lease expiry serializes with a reclaim and returns cached", async () => {
  const { application } = await request();
  const work = {
    applicationId: application.id,
    kind: "consultant" as const,
    jobKey: "legal-assessment",
    runId: "original",
  };
  const claim = await ledger().begin(work);
  if (claim.state !== "started") throw new Error("Missing claim");
  await sql(
    "UPDATE @work_attempts SET lease_expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1",
    [claim.id],
  );
  await sql(`CREATE FUNCTION @hold_effect() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(73531); RETURN NEW; END $$;
    CREATE TRIGGER hold_effect BEFORE INSERT ON @work_effects FOR EACH ROW EXECUTE FUNCTION @hold_effect()`);
  const blocker = await pool.connect();
  await blocker.query("SELECT pg_advisory_lock(73531)");
  const finished = ledger().finish(claim.id, true);
  let reclaimed: ReturnType<WorkflowLedger["begin"]> | undefined;
  try {
    await waitFor(
      "finish after update before commit",
      async () =>
        (
          await pool.query(
            "SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event='advisory'",
            [schema],
          )
        ).rows[0],
    );
    await waitFor("claim expires while successful commit is pending", async () =>
      (
        await sql(
          "SELECT lease_expires_at<=clock_timestamp() AS due FROM @work_attempts WHERE id=$1",
          [claim.id],
        )
      ).rows[0].due
        ? true
        : undefined,
    );
    reclaimed = ledger().begin({ ...work, runId: "reclaim" });
    await waitFor(
      "reclaim blocked behind completion",
      async () =>
        (
          await pool.query(
            "SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock' AND wait_event<>'advisory'",
            [schema],
          )
        ).rows[0],
    );
  } finally {
    await blocker.query("SELECT pg_advisory_unlock(73531)");
    blocker.release();
  }
  assert.equal(await finished, true);
  assert.equal((await reclaimed)?.state, "cached");
  assert.equal((await ledger().evidence(application.id)).attempts.length, 1);
});

test("journey consultant requests two short native retries within Legal's invoke budget", async () => {
  const { application } = await request("v2", "ministry-journey-v1");
  const log = new JourneyLog(pool, schema);
  const assess = () => assessConsultation(ledger(), log, application.id, "consultation");
  for (let i = 0; i < 2; i++)
    await assert.rejects(assess, { name: "RetryAfterError", retryAfter: "3" });
  assert.equal(await assess(), "approved");
});
async function resume(recovery: Recovery, id: string) {
  await sql("UPDATE @outbox SET status='sent',sent_at=clock_timestamp()");
  await sql(
    "INSERT INTO @workflow_progress(application_id,last_seen_at) VALUES($1,clock_timestamp()-interval '40 seconds')",
    [id],
  );
  await recovery.tick();
  const resumed = (
    await sql(
      "SELECT receipt_id FROM @outbox WHERE application_id=$1 AND topic LIKE 'ministry/%application.resume'",
      [id],
    )
  ).rows[0].receipt_id as string;
  return resumed;
}
for (const workflowVersion of ["v1", "v2"] as const) {
  test(`${workflowVersion} recovery fences old failure callbacks and preserves receipt replay`, async () => {
    const {
      application: { id },
      receipt,
    } = await request(workflowVersion);
    const commands = api(workflowVersion);
    const resumed = await resume(new Recovery(pool, schema, commands), id);
    const signal = {
      applicationId: id,
      receiptId: receipt.id,
      workflowVersion,
      policyVersion: "v1" as const,
    };
    const stale = await recordWorkflowFailure(commands, signal, "old");
    assert.equal(stale.receipt.outcome, "invalid_state");
    assert.equal(stale.application.status, "queued");
    assert.deepEqual(await recordWorkflowFailure(commands, signal, "old"), stale);
    const current = { ...signal, receiptId: resumed };
    await assert.rejects(recordWorkflowFailure(commands, current, "old"), /command_conflict/);
    const failed = await recordWorkflowFailure(commands, current, "new");
    assert.equal(failed.application.status, "failed");
    const legacy = await commands.perform(
      { applicationId: id, workflowVersion, effectName: "workflow-failed-legacy" },
      { kind: "fail", reason: "workflow_failed" },
    );
    assert.deepEqual(await recordWorkflowFailure(commands, current, "legacy"), legacy);
  });
}
test("journey failure from the original run cannot terminate a recovered signed case", async () => {
  const { application, receipt, owner } = await request("v2", "ministry-journey-v1");
  const commands = api();
  const recovery = new Recovery(pool, schema, commands);
  const id = application.id;
  const trigger = {
    applicationId: id,
    receiptId: receipt.id,
    workflowVersion: "v2",
    policyVersion: "v1",
  } as const;
  await commands.perform(effect(id, "begin-review"), { kind: "begin_review" });
  const resumed = await resume(recovery, id);
  for (const department of application.policy.requiredDepartments)
    await commands.perform(effect(id, "report"), {
      kind: "record_report",
      department,
      approved: true,
    });
  await commands.perform(effect(id, "finish-review"), { kind: "finish_review" });
  const signed = await commands.execute(owner, {
    kind: "sign",
    commandId: randomUUID(),
    applicationId: id,
  });
  assert.equal(signed.application.status, "reflecting");
  const stale = await recordJourneyFailure(commands, ledger(), trigger, "original");
  assert.deepEqual(stale?.application, signed.application);
  assert.equal(stale?.receipt.outcome, "invalid_state");
  assert.deepEqual(await recordJourneyFailure(commands, ledger(), trigger, "original"), stale);
  assert.equal(
    (await sql("SELECT * FROM @outbox WHERE topic='ministry/v2.application.failed'")).rowCount,
    0,
  );
  const current = await recordJourneyFailure(
    commands,
    ledger(),
    { ...trigger, receiptId: resumed },
    "resumed",
  );
  assert.equal(current?.application.status, "failed");
  assert.equal(current?.receipt.outcome, "workflow_failed");
});
