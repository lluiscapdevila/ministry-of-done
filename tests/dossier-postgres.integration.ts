import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Pool } from "pg";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { inTransaction } from "../packages/ministry/src/adapters/postgres/connection.js";
import {
  projectDossier,
  readCertificateView,
  readDossier,
  timelineLimit,
} from "../packages/ministry/src/adapters/postgres/dossier.js";
import { JourneyLog } from "../packages/ministry/src/adapters/postgres/journey.js";
import { deskMigrations, migrate } from "../packages/ministry/src/adapters/postgres/migrate.js";
import { readApplication } from "../packages/ministry/src/adapters/postgres/records.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import { CommandError } from "../packages/ministry/src/application/contracts.js";
import { policyV1, requestApplication } from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";
import { createHttpApp } from "../packages/ministry/src/runtime/http-app.js";
import { createServices } from "../packages/ministry/src/runtime/services.js";
import { createDeskClient } from "../packages/ministry/src/workflows/desk-client.js";
import { LocalServices, root } from "../scripts/local-services.js";
import { reflectingFixture } from "../scripts/reflecting-fixture.js";
import { countQueries } from "./query-counts.js";

const services = new LocalServices(),
  schema = services.deskSchema;
let pool: Pool, store: PostgresMinistryStore;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const api = () => createCommands(store, "v2");
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 8 });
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
async function approval(scenario: "standard" | "ministry-journey-v1") {
  const owner = await api().createSession(),
    now = await store.transaction((tx) => tx.now());
  let app = requestApplication(randomUUID(), owner.sessionId, now - 10000, {
    scenario,
    workflowVersion: "v2",
    policy: policyV1,
  });
  app = transition(app, { kind: "begin_review" }, now - 9999).application;
  for (const department of app.policy.requiredDepartments)
    app = transition(
      app,
      { kind: "record_report", department, approved: true },
      now - 9998,
    ).application;
  app = transition(app, { kind: "finish_review" }, now - 9997).application;
  return { owner, app, now };
}
async function reflecting() {
  const { owner, app: waiting, now } = await approval("standard");
  const app = transition(
    waiting,
    { kind: "sign", sessionId: owner.sessionId },
    now - 9996,
  ).application;
  await store.transaction((tx) => tx.insertApplication(app));
  return { owner, app };
}
const finish = (id: string) =>
  api().perform(
    { applicationId: id, workflowVersion: "v2", effectName: "complete" },
    { kind: "complete" },
  );
test("certificate requires the canonical completion receipt and is stable across reads", async () => {
  const { owner, app } = await reflecting();
  assert.deepEqual(await readCertificateView(pool, schema, app.id, owner.sessionId), {
    certificate: null,
    certificateUnavailable: false,
  });
  const result = await finish(app.id);
  const first = await readDossier(pool, schema, app.id, owner.sessionId);
  const focused = await countQueries(pool, (observed) =>
    readCertificateView(observed, schema, app.id, owner.sessionId),
  );
  assert.deepEqual(focused.result, {
    certificate: first.certificate,
    certificateUnavailable: false,
  });
  assert.equal(focused.statements.length, 2); // Authorized application + canonical completion proof.
  const full = await countQueries(pool, (observed) =>
    readDossier(observed, schema, app.id, owner.sessionId),
  );
  assert.equal(full.statements.length - focused.statements.length, 5);
  assert.equal(first.application.status, "completed");
  assert.equal(first.certificate?.id, result.receipt.id);
  assert.equal(first.certificate?.completedAt, result.application.terminalAt);
  assert.equal(first.certificate?.signedAt, app.signature?.recordedAt);
  assert.deepEqual(first.certificate?.departments, app.policy.requiredDepartments);
  assert.deepEqual(
    first.certificate,
    (await readDossier(pool, schema, app.id, owner.sessionId)).certificate,
  );
  // P5 adds no write side effect while producing its view.
  assert.equal((await sql("SELECT * FROM @audit_entries")).rowCount, 1);
});
test("owner-only projection omits private identities, payloads and raw workflow metadata", async () => {
  const { owner, app } = await reflecting();
  await sql(
    "INSERT INTO @workflow_observations(application_id,run_id,step_id,value) VALUES($1,'private-run','report-wake-1',$2)",
    [app.id, { secret: "private-payload", runId: "private-run", sessionId: owner.sessionId }],
  );
  const stranger = await api().createSession();
  await assert.rejects(
    readDossier(pool, schema, app.id, stranger.sessionId),
    (error: unknown) => error instanceof CommandError && error.code === "not_found",
  );
  await assert.rejects(
    readCertificateView(pool, schema, app.id, stranger.sessionId),
    (error: unknown) => error instanceof CommandError && error.code === "not_found",
  );
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.facts.reportWaits, 1);
  for (const forbidden of [
    owner.sessionId,
    "private-payload",
    "private-run",
    "sessionId",
    "digest",
    "originalRunId",
  ])
    assert.ok(!JSON.stringify(view).includes(forbidden));
  assert.equal(view.facts.reports, 3);
  assert.equal(view.facts.stamps, 0);
  assert.ok(
    view.departments.every((department) => department.approved && department.stampedAt === null),
  );
});
test("one snapshot cannot combine an old application with a concurrent completion receipt", async () => {
  const { owner, app } = await reflecting();
  const view = await inTransaction(
    pool,
    schema,
    async (client) => {
      const saved = await readApplication(client, app.id, owner.sessionId);
      assert.ok(saved);
      await finish(app.id); // A separate real transaction commits while this read is open.
      return projectDossier(client, saved);
    },
    "snapshot",
  );
  assert.equal(view.application.status, "reflecting");
  assert.equal(view.facts.receipts, 0);
  assert.equal(view.certificate, null);
  assert.ok((await readDossier(pool, schema, app.id, owner.sessionId)).certificate);
});
test("snapshot mode rejects writes and rolls back before returning the pooled connection", async () => {
  await assert.rejects(
    inTransaction(pool, schema, (client) => client.query("DELETE FROM audit_entries"), "snapshot"),
    /read-only transaction/,
  );
  assert.equal(
    await inTransaction(
      pool,
      schema,
      async (client) =>
        (await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only,
    ),
    "off",
  );
});
test("bounded latest history has deterministic tie ordering and does not hide certificate authority", async () => {
  const { owner, app } = await reflecting();
  const completed = await finish(app.id);
  const instant = (completed.application.terminalAt ?? 0) + 1;
  const ids = Array.from({ length: timelineLimit + 7 }, () => randomUUID()).sort();
  for (const id of ids)
    await sql(
      "INSERT INTO @audit_entries VALUES($1,$2,'command_rejected','terminal','completed','completed',$3,to_timestamp($4/1000.0))",
      [id, app.id, completed.application.version, instant],
    );
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.timeline.total, ids.length + 1);
  assert.equal(view.timeline.truncated, true);
  assert.deepEqual(
    view.timeline.entries.map((entry) => entry.id),
    ids.slice(-timelineLimit),
  );
  assert.equal(view.certificate?.id, completed.receipt.id);
});
test("missing proof never creates a certificate from a completed status alone", async () => {
  const { owner, app } = await reflecting();
  await finish(app.id);
  await sql("DELETE FROM @outbox");
  await sql("DELETE FROM @audit_entries");
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.application.status, "completed");
  assert.equal(view.certificate, null);
  assert.equal(view.certificateUnavailable, true);
  assert.deepEqual(await readCertificateView(pool, schema, app.id, owner.sessionId), {
    certificate: null,
    certificateUnavailable: true,
  });
});
test("withdrawal stays closed and has no completion certificate", async () => {
  const { owner, app } = await reflecting();
  await api().execute(owner, { kind: "withdraw", applicationId: app.id, commandId: randomUUID() });
  await finish(app.id);
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.application.status, "withdrawn");
  assert.equal(view.certificate, null);
  assert.equal(view.certificateUnavailable, false);
});
test("P4 to P5 index upgrade and replay preserve canonical records", async () => {
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  const migrations = await deskMigrations(join(root, "migrations"));
  await migrate(
    pool,
    schema,
    migrations.filter((m) => m.version < "0005-dossier-indexes"),
  );
  const { owner, app } = await reflecting();
  await finish(app.id);
  const before = await readDossier(pool, schema, app.id, owner.sessionId);
  await migrate(pool, schema, migrations);
  await migrate(pool, schema, migrations);
  const after = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.deepEqual({ ...after, capturedAt: 0 }, { ...before, capturedAt: 0 });
  const indexes = (
    await pool.query("SELECT indexname FROM pg_indexes WHERE schemaname=$1", [schema])
  ).rows.map((row) => row.indexname);
  assert.ok(indexes.includes("archive_batches_application"));
  assert.ok(indexes.includes("outbox_application_status"));
});

test("certificate HTTP statuses and legacy clerk diagnostics preserve ownership and database time", async (t) => {
  const { owner, app } = await reflecting(),
    stranger = await api().createSession();
  const runtime = createServices(pool, {
    schema,
    client: createDeskClient({ isDev: true, baseUrl: "http://127.0.0.1:9" }),
  });
  const sessions = runtime.sessions;
  t.mock.method(sessions, "resolve", async (cookie: string | undefined) =>
    cookie === "owner" ? owner : cookie === "stranger" ? stranger : undefined,
  );
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const http = createHttpApp(runtime, {
    origin: `http://127.0.0.1:${address.port}`,
    execution: "local",
    localServe: false,
    revision: "test",
    workerReady: () => false,
    draining: () => false,
    accepting: () => true,
  });
  server.on("request", http);
  const get = (endpoint: string, cookie = "owner", id = app.id) =>
    fetch(`http://127.0.0.1:${address.port}/api/applications/${id}/${endpoint}`, {
      headers: { cookie },
    });
  assert.equal((await get("certificate")).status, 409);
  assert.equal((await get("certificate", "stranger")).status, 404);
  assert.equal((await get("clerk", "stranger")).status, 404);
  assert.equal((await get("clerk", "none")).status, 401);
  const completed = await finish(app.id);
  const originalNow = Date.now;
  const clock = t.mock.method(Date, "now", () => originalNow() + 120000);
  assert.equal(await (await get("clerk")).json(), null);
  clock.mock.restore();
  // Even a host behind the DB must report a genuinely overdue missing explanation.
  const now = await store.transaction((tx) => tx.now());
  const stale = transition(
    reflectingFixture(randomUUID(), owner.sessionId, now - 70000),
    { kind: "complete" },
    now - 77000,
  ).application;
  assert.equal(stale.status, "completed");
  await store.transaction((tx) => tx.insertApplication(stale));
  const behind = t.mock.method(Date, "now", () => originalNow() - 120000);
  assert.equal(
    (await (await get("clerk", "owner", stale.id)).json()).failure,
    "workflow_not_started",
  );
  behind.mock.restore();
  const certificate = await get("certificate");
  assert.equal(certificate.status, 200);
  assert.equal((await certificate.json()).id, completed.receipt.id);
  await sql("DELETE FROM @outbox");
  await sql("DELETE FROM @audit_entries");
  const missing = await get("certificate");
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), { error: "certificate_unavailable" });
});

test("diagnostic overflow cannot hide the latest scene or a valid signature listener", async () => {
  const { app, owner } = await approval("ministry-journey-v1");
  await store.transaction((tx) => tx.insertApplication(app));
  const read = () => readDossier(pool, schema, app.id, owner.sessionId);
  await sql(
    `INSERT INTO @journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
    SELECT $1,'old-'||n,'journey-v1','copies','scene',0,'{}' FROM generate_series(1,801) n`,
    [app.id],
  );
  assert.equal((await read()).journey?.signatureReady, false);
  await sql(
    `INSERT INTO @journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
    VALUES ($1,'current','journey-v1','archive','scene',0,'{}'),
           ($1,'current','journey-v1','signature-ready','fact',0,'{}')`,
    [app.id],
  );
  const stranger = await api().createSession();
  await assert.rejects(
    readDossier(pool, schema, app.id, stranger.sessionId),
    (e: unknown) => e instanceof CommandError && e.code === "not_found",
  );
  const view = await read();
  assert.equal(view.journey?.truncated, true);
  assert.equal(view.journey?.queue, null);
  assert.equal(view.journey?.observed, 0);
  assert.equal(view.journey?.signatureReady, true);
  assert.equal(view.journey?.scene, "archive");
  assert.equal(view.journey?.automaticReplies, null);
  const log = new JourneyLog(pool, schema);
  assert.equal(await log.hasNoticeCancellation(app.id), false);
  await sql(
    `INSERT INTO @journey_execution(application_id,run_id,function_id,step_id,kind,attempt,detail)
    VALUES ($1,'notice','journey-notice-v1','','run',0,'{}')`,
    [app.id],
  );
  await log.cancelled("notice");
  assert.equal(await log.hasNoticeCancellation(app.id), true);
  await api().execute(owner, { kind: "sign", commandId: randomUUID(), applicationId: app.id });
  const signed = await read();
  assert.equal(signed.application.status, "reflecting");
  assert.equal(signed.journey?.signatureReady, false);
});

test("signature readiness cannot outlive the database deadline", async () => {
  const { app, owner, now } = await approval("ministry-journey-v1");
  await store.transaction((tx) => tx.insertApplication({ ...app, signatureDueAt: now - 1 }));
  await new JourneyLog(pool, schema).fact(app.id, "listener", "signature-ready");
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.application.status, "awaiting_signature");
  assert.equal(view.journey?.signatureReady, false);
  const result = await api().execute(owner, {
    kind: "sign",
    commandId: randomUUID(),
    applicationId: app.id,
  });
  assert.equal(result.application.status, "expired");
});

test("queue stamps come from the exact application and job rather than department totals", async () => {
  const { app, owner } = await approval("ministry-journey-v1");
  const second = await approval("ministry-journey-v1");
  await store.transaction(async (tx) => {
    await tx.insertApplication(app);
    await tx.insertApplication(second.app);
  });
  await sql(
    `INSERT INTO @work_effects(application_id,kind,job_key)
  VALUES ($1,'stamp','journey-records-first'),($1,'stamp','journey-records-other'),
  ($1,'permit','journey-records-minister'),($2,'stamp','journey-records-routine')`,
    [app.id, second.app.id],
  );
  const view = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.equal(view.facts.stamps, 2);
  assert.deepEqual(view.journey?.queue, {
    first: "stamped",
    routine: "absent",
    minister: "absent",
    other: "absent",
    lead: null,
  });
  assert.ok(view.departments.every((r) => r.stampedAt === null));
  assert.equal(view.journey?.observed, 0);
});

test("buffered returns flush once in discovery order and ignore replay and unrelated files", async () => {
  const { app } = await approval("ministry-journey-v1");
  const legacy = await approval("standard");
  await store.transaction(async (tx) => {
    await tx.insertApplication(app);
    await tx.insertApplication(legacy.app);
  });
  const first = {
    applicationId: app.id,
    runId: "original",
    functionId: "journey-v1",
    stepId: "z",
    attempt: 0,
    kind: "returned" as const,
    detail: { memoized: false },
  };
  const batch = [
    first,
    { ...first, stepId: "a" },
    { ...first, applicationId: legacy.app.id },
    { ...first, applicationId: randomUUID() },
  ];
  const { statements } = await countQueries(pool, async (observed) => {
    const log = new JourneyLog(observed, schema);
    await log.recordReturns([]);
    await log.recordReturns(batch);
  });
  assert.equal(statements.length, 1);
  await new JourneyLog(pool, schema).recordReturns([{ ...first, detail: { memoized: true } }]);
  const result = await sql(
    "SELECT step_id,detail FROM @journey_execution ORDER BY recorded_at,ctid",
  );
  assert.deepEqual(
    result.rows,
    ["z", "a"].map((step_id) => ({ step_id, detail: first.detail })),
  );
});

test("Records waits for its own independent desk even after a slow dispatch", async () => {
  const { app } = await approval("ministry-journey-v1");
  await store.transaction((tx) => tx.insertApplication(app));
  const log = new JourneyLog(pool, schema);
  await log.fact(app.id, "owner", "queue-dispatched");
  await sql("UPDATE @journey_execution SET recorded_at=clock_timestamp()-interval '4 seconds'");
  const stamp = {
    applicationId: app.id,
    functionId: "journey-stamp-v1",
    runId: "other",
    kind: "completed" as const,
    stepId: "stamp-paper",
    attempt: 0,
    detail: { job: "other", department: "compliance" },
  };
  await log.record({ ...stamp, runId: "wrong", detail: { job: "routine", department: "records" } });
  let released = false;
  const wait = log.holdDesk(app.id).then(() => {
    released = true;
  });
  await sql("SELECT pg_sleep(2.8)");
  assert.equal(released, false);
  await log.record(stamp);
  await wait;
  assert.equal(released, true);
});
