import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Pool } from "pg";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { admitApplication } from "../packages/ministry/src/adapters/postgres/admission.js";
import { inTransaction } from "../packages/ministry/src/adapters/postgres/connection.js";
import { deskMigrations, migrate } from "../packages/ministry/src/adapters/postgres/migrate.js";
import { Outbox } from "../packages/ministry/src/adapters/postgres/outbox.js";
import { Sessions } from "../packages/ministry/src/adapters/postgres/sessions.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import { CommandError } from "../packages/ministry/src/application/contracts.js";
import { policyV1 } from "../packages/ministry/src/domain/model.js";
import { LocalServices, root, waitFor } from "../scripts/local-services.js";
import { type QueryPlan, scans, seedHistory } from "./admission-history.js";
import { countQueries } from "./query-counts.js";

const services = new LocalServices(),
  schema = services.deskSchema;
let pool: Pool;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const api = () => createCommands(new PostgresMinistryStore(pool, schema), "v2");
const request = () => ({ kind: "request", commandId: randomUUID(), scenario: "standard" });
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 12 });
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
});
after(async () => {
  await pool?.end();
  await services.close();
});
const exhausted = (error: unknown) =>
  error instanceof CommandError && error.code === "limit_exhausted";

async function seedApplications(
  owner: string,
  count: number,
  status: "queued" | "withdrawn",
  ageMs: number,
) {
  await sql(
    `INSERT INTO @applications(id,session_id,scenario,policy,workflow_version,status,version,
      created_at,overall_due_at,terminal_at)
    SELECT md5('capacity-app-'||n)::uuid,$1,'standard',$5,'v2',$3,1,
      statement_timestamp()-$4*interval '1 millisecond',statement_timestamp()+interval '1 hour',
      CASE WHEN $3='withdrawn' THEN statement_timestamp() ELSE NULL END
    FROM generate_series(1,$2::int) n`,
    [owner, count, status, ageMs, JSON.stringify(policyV1)],
  );
}
async function seedCredentials(count: number, lifetimeMs: number, sessionAgeMs = 120000) {
  await sql(
    `INSERT INTO @sessions(id,created_at)
    SELECT md5('capacity-session-'||n)::uuid,statement_timestamp()-$2*interval '1 millisecond'
    FROM generate_series(1,$1::int) n`,
    [count, sessionAgeMs],
  );
  await sql(
    `INSERT INTO @session_credentials(session_id,credential_hash,expires_at)
    SELECT md5('capacity-session-'||n)::uuid,repeat(md5('capacity-token-'||n),2),
      statement_timestamp()+$2*interval '1 millisecond' FROM generate_series(1,$1::int) n`,
    [count, lifetimeMs],
  );
}

async function observeQueries(owner: string) {
  const admission = await countQueries(pool, (observed) =>
    inTransaction(observed, schema, (client) => admitApplication(client, owner)),
  );
  const session = await countQueries(pool, (observed) => new Sessions(observed, schema).issue());
  const health = await countQueries(pool, (observed) => new Outbox(observed, schema).health());
  const queries = [
    admission.queries.find((query) => query.text.includes("AS active")),
    session.queries.find((query) => query.text.includes("AS live")),
    health.queries.find((query) => query.text.includes("AS stalled")),
  ];
  return Promise.all(
    queries.map(async (query) => {
      assert.ok(query);
      const result = await inTransaction(pool, schema, (client) =>
        client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.text}`, query.values),
      );
      const plan = result.rows[0]["QUERY PLAN"][0] as { Plan: QueryPlan; "Execution Time": number };
      return { query, ...plan };
    }),
  );
}

test("retained history does not turn admission or readiness into full-table scans", {
  timeout: 90000,
}, async () => {
  const owner = await api().createSession();
  await api().execute(owner, request());
  const observations: { retained: number; plans: Awaited<ReturnType<typeof observeQueries>> }[] =
    [];
  let prior = 0;
  for (const retained of [10000, 100000]) {
    await seedHistory(pool, schema, prior + 1, retained);
    observations.push({ retained, plans: await observeQueries(owner.sessionId) });
    prior = retained;
  }
  await writeFile(
    join(services.logDirectory, "admission-query-plans.json"),
    JSON.stringify(
      {
        definition: { id: "retained-admission-history", version: 1, historySizes: [10000, 100000] },
        postgres: (await pool.query("SELECT version() AS version")).rows[0].version,
        observations,
      },
      null,
      2,
    ),
  );
  for (const observation of observations)
    for (const plan of observation.plans) {
      for (const scan of scans(plan.Plan)) {
        assert.notEqual(
          scan["Node Type"],
          "Seq Scan",
          `${observation.retained}: ${scan["Relation Name"]}`,
        );
        const visited =
          (scan["Actual Rows"] + (scan["Rows Removed by Filter"] ?? 0)) * scan["Actual Loops"];
        assert.ok(visited < 200, `Visited ${visited} rows of ${scan["Relation Name"]}`);
      }
      assert.ok(
        plan.Plan["Shared Hit Blocks"] + plan.Plan["Shared Read Blocks"] < 200,
        "Reads depend on current work, not retained table pages",
      );
    }
});

test("request-rate admission counts recent terminal files and rejects atomically at thirty", async () => {
  const commands = api(),
    owner = await commands.createSession();
  const initial = request();
  const saved = await commands.execute(owner, initial);
  await commands.execute(owner, {
    kind: "withdraw",
    commandId: randomUUID(),
    applicationId: saved.application.id,
  });
  const owners = await Promise.all(Array.from({ length: 28 }, () => commands.createSession()));
  for (const visitor of owners) {
    const result = await commands.execute(visitor, request());
    await commands.execute(visitor, {
      kind: "withdraw",
      commandId: randomUUID(),
      applicationId: result.application.id,
    });
  }
  const rivals = await Promise.all(Array.from({ length: 4 }, () => commands.createSession()));
  const results = await Promise.allSettled(
    rivals.map((visitor) => commands.execute(visitor, request())),
  );
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  for (const result of results)
    if (result.status === "rejected") assert.ok(exhausted(result.reason));
  assert.equal((await sql("SELECT count(*)::int AS n FROM @applications")).rows[0].n, 30);
  assert.deepEqual((await commands.execute(owner, initial)).receipt, saved.receipt);
  assert.equal((await sql("SELECT count(*)::int AS n FROM @command_receipts")).rows[0].n, 59);
  assert.equal(
    (await sql("SELECT used FROM @request_budgets WHERE scope='mutations'")).rows[0].used,
    59,
  );
});

test("live credential capacity is shared under concurrent issuance and expired history frees capacity", async () => {
  await seedCredentials(99, 3600000);
  const sessions = new Sessions(pool, schema);
  const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => sessions.issue()));
  assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
  for (const result of attempts)
    if (result.status === "rejected") assert.ok(exhausted(result.reason));
  assert.equal((await sql("SELECT count(*)::int AS n FROM @sessions")).rows[0].n, 100);
  await sql("UPDATE @session_credentials SET expires_at=clock_timestamp()-interval '1 second'");
  const cookie = await sessions.issue();
  assert.ok(await sessions.resolve(cookie.split(";")[0]));
  assert.equal((await sql("SELECT count(*)::int AS n FROM @sessions")).rows[0].n, 101);
});

test("admission samples database time after waiting for the global guard", {
  timeout: 15000,
}, async () => {
  const commands = api(),
    owner = await commands.createSession();
  await seedApplications(owner.sessionId, 30, "withdrawn", 59000);
  await seedCredentials(100, 1600);
  const blocker = await pool.connect();
  let pending: Promise<unknown[]> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query(`SELECT id FROM "${schema}".admission_guard WHERE id=1 FOR UPDATE`);
    pending = Promise.all([new Sessions(pool, schema).issue(), commands.execute(owner, request())]);
    await waitFor(
      "both admission callers wait behind the guard",
      async () => {
        const result = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE wait_event_type='Lock' AND query LIKE '%admission_guard%'`);
        return result.rows[0].n === 2 ? true : undefined;
      },
      3000,
    );
    await waitFor(
      "credentials expire and recent applications age out while admission is blocked",
      async () => {
        const result = await sql(`SELECT
        NOT EXISTS(SELECT 1 FROM @session_credentials WHERE expires_at>clock_timestamp()) AND
        NOT EXISTS(SELECT 1 FROM @applications WHERE created_at>clock_timestamp()-interval '1 minute') AS expired`);
        return result.rows[0].expired ? true : undefined;
      },
      3000,
    );
    await blocker.query("COMMIT");
    await pending;
    assert.equal((await sql("SELECT count(*)::int AS n FROM @applications")).rows[0].n, 31);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
    if (pending) await pending;
  }
});

test("admission reads stop at every threshold even when current work is already over capacity", async () => {
  const owner = await api().createSession();
  await seedApplications(owner.sessionId, 1000, "queued", 0);
  await seedCredentials(1000, 3600000, 0);
  const app = await countQueries(pool, (observed) =>
    assert.rejects(
      inTransaction(observed, schema, (client) => admitApplication(client, owner.sessionId)),
      exhausted,
    ),
  );
  const session = await countQueries(pool, (observed) =>
    assert.rejects(new Sessions(observed, schema).issue(), exhausted),
  );
  const applicationRead = app.queries.find((query) => query.text.includes("AS active"));
  const sessionRead = session.queries.find((query) => query.text.includes("AS live"));
  assert.ok(applicationRead && sessionRead);
  for (const [query, expected] of [
    [applicationRead, { active: 20, owned: 2, recent: 30 }],
    [sessionRead, { recent: 60, live: 100 }],
  ] as const) {
    const observed = await inTransaction(pool, schema, (client) =>
      client.query(query.text, query.values),
    );
    assert.deepEqual(observed.rows[0], expected);
    const result = await inTransaction(pool, schema, (client) =>
      client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${query.text}`, query.values),
    );
    const plan = result.rows[0]["QUERY PLAN"][0].Plan as QueryPlan;
    for (const scan of scans(plan))
      assert.ok(scan["Actual Rows"] <= 100, "Bound matching work as well as history");
  }
});

test("readiness retains exact blocked, stalled and active-recovery counts", async () => {
  await seedHistory(pool, schema, 1, 1000);
  const commands = api(),
    owner = await commands.createSession();
  const saved = await commands.execute(owner, request());
  await sql(
    `INSERT INTO @outbox(id,application_id,receipt_id,topic,payload,status,created_at,lease_token,lease_until)
    SELECT md5('health-message-'||n)::uuid,$1,$2,'test/'||n,'{}',status,
      statement_timestamp()-age*interval '1 second',
      CASE WHEN status='leased' THEN md5('lease-'||n)::uuid ELSE NULL END,
      CASE WHEN status='leased' THEN statement_timestamp()+interval '1 minute' ELSE NULL END
    FROM (VALUES (1,'blocked',60),(2,'blocked',60),(3,'pending',60),(4,'pending',60),
      (5,'leased',60),(6,'pending',1),(7,'leased',1),(8,'sent',60)) work(n,status,age)`,
    [saved.application.id, saved.receipt.id],
  );
  await sql("INSERT INTO @workflow_progress(application_id,recovery_blocked) VALUES($1,true)", [
    saved.application.id,
  ]);
  const outbox = new Outbox(pool, schema);
  assert.deepEqual(await outbox.health(), { blocked: 2, stalled: 3, recovery_blocked: 1 });
  const blocked = (await sql("SELECT id FROM @outbox WHERE topic='test/1'")).rows[0].id;
  assert.equal(await outbox.redrive(blocked), true);
  assert.deepEqual(await outbox.health(), { blocked: 1, stalled: 4, recovery_blocked: 1 });
  await commands.execute(owner, {
    kind: "withdraw",
    commandId: randomUUID(),
    applicationId: saved.application.id,
  });
  assert.deepEqual(await outbox.health(), { blocked: 1, stalled: 4, recovery_blocked: 0 });
});

test("additive admission-index upgrade preserves saved credentials, commands and receipts on replay", async () => {
  const migrations = await deskMigrations(join(root, "migrations"));
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  await migrate(
    pool,
    schema,
    migrations.filter((migration) => migration.version < "0006-admission-indexes"),
  );
  await seedHistory(pool, schema, 1, 10000);
  const sessions = new Sessions(pool, schema),
    cookie = await sessions.issue();
  const owner = await sessions.resolve(cookie.split(";")[0]);
  assert.ok(owner);
  const commands = api(),
    intent = request(),
    saved = await commands.execute(owner, intent);
  await migrate(pool, schema, migrations);
  await migrate(pool, schema, migrations);
  assert.deepEqual(await sessions.resolve(cookie.split(";")[0]), owner);
  assert.deepEqual(await commands.execute(owner, intent), saved);
  assert.equal((await sql("SELECT count(*)::int AS n FROM @applications")).rows[0].n, 10001);
  const indexes = (
    await pool.query("SELECT indexname FROM pg_indexes WHERE schemaname=$1", [schema])
  ).rows.map((row) => row.indexname);
  for (const index of [
    "applications_active_session",
    "applications_created_at",
    "sessions_created_at",
    "session_credentials_expires_at",
    "outbox_stalled",
  ])
    assert.ok(indexes.includes(index), index);
});
