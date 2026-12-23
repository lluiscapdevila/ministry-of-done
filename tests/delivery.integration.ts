import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Pool } from "pg";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { OutboxRelay, type Publisher } from "../packages/ministry/src/adapters/outbox-relay.js";
import {
  deskMigrations,
  domainMigration,
  migrate,
} from "../packages/ministry/src/adapters/postgres/migrate.js";
import { Outbox } from "../packages/ministry/src/adapters/postgres/outbox.js";
import { Recovery } from "../packages/ministry/src/adapters/postgres/recovery.js";
import { Sessions } from "../packages/ministry/src/adapters/postgres/sessions.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import { CommandError } from "../packages/ministry/src/application/contracts.js";
import { requestApplication } from "../packages/ministry/src/domain/model.js";
import { command, LocalServices, root } from "../scripts/local-services.js";

const services = new LocalServices();
const schema = services.deskSchema;
let pool: Pool;
let competitor: Pool;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const api = () =>
  createCommands(new PostgresMinistryStore(pool, schema, { admission: "test-bypass" }));
const relayOnce = (outbox: Outbox, publish: Publisher) => new OutboxRelay(outbox, publish).tick();
const request = (commandId = randomUUID()) => ({
  kind: "request",
  scenario: "standard",
  commandId,
});
async function message() {
  const commands = api();
  const owner = await commands.createSession();
  const result = await commands.execute(owner, request());
  return {
    owner,
    application: result.application,
    id: (await sql("SELECT id FROM @outbox WHERE application_id=$1", [result.application.id]))
      .rows[0].id as string,
  };
}
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 12 });
  competitor = new Pool({ connectionString: services.databaseUrl, max: 1 });
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
});
after(async () => {
  await competitor?.end();
  await pool?.end();
  await services.close();
});
test("a failed retry write drains sibling publications before the tick rejects", async () => {
  const first = await message();
  const second = await message();
  const outbox = new Outbox(pool, schema);
  outbox.fail = async () => {
    throw new Error("retry write failed");
  };
  let delivered = false;
  await assert.rejects(
    relayOnce(outbox, async (event) => {
      if (event.id === first.id) throw new Error("publish failed");
      await setImmediate();
      delivered = event.id === second.id;
    }),
    /retry write failed/,
  );
  assert.ok(delivered);
  assert.equal(
    (await sql("SELECT status FROM @outbox WHERE id=$1", [second.id])).rows[0].status,
    "sent",
  );
});
test("closing a sibling harness drops only its own schemas on a shared database", async () => {
  const sibling = new LocalServices();
  const previous = process.env.MINISTRY_TEST_DATABASE_URL;
  process.env.MINISTRY_TEST_DATABASE_URL = services.databaseUrl;
  try {
    await sibling.start({ workflows: false, mode: "desk" });
    await migrate(pool, sibling.deskSchema, await deskMigrations(join(root, "migrations")));
    assert.equal(await services.store.attempt("isolation", "counter"), 1);
    assert.equal(await sibling.store.attempt("isolation", "counter"), 1);
    await message();
  } finally {
    if (previous === undefined) delete process.env.MINISTRY_TEST_DATABASE_URL;
    else process.env.MINISTRY_TEST_DATABASE_URL = previous;
    await sibling.close();
  }
  assert.equal(await services.store.attempt("isolation", "counter"), 2);
  assert.equal((await sql("SELECT count(*)::int AS n FROM @command_receipts")).rows[0].n, 1);
  const remaining = await pool.query("SELECT nspname FROM pg_namespace WHERE nspname IN ($1, $2)", [
    sibling.namespace,
    sibling.deskSchema,
  ]);
  assert.equal(remaining.rowCount, 0);
});

test("P1 upgrade preserves existing receipts and original outbox IDs", async () => {
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  await migrate(pool, schema, [await domainMigration(join(root, "migrations"))]);
  const original = await message();
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
  const [claimed] = await new Outbox(pool, schema).claim();
  assert.equal(claimed?.id, original.id);
  assert.equal((await sql("SELECT count(*)::int AS n FROM @command_receipts")).rows[0].n, 1);
});
test("two relay instances claim disjoint batches and release transactions before publishing", async () => {
  for (let i = 0; i < 10; i++) await message();
  const first = new Outbox(pool, schema);
  const second = new Outbox(competitor, schema);
  const batches = await Promise.all([first.claim(), second.claim()]);
  assert.equal(new Set(batches.flat().map((row) => row.id)).size, 10);
  await Promise.all(batches.flat().map((row) => first.acknowledge(row)));
  await message();
  await relayOnce(second, async () => {
    // With a one-connection pool this blocks if publication holds the claim transaction.
    await competitor.query("SELECT 1");
  });
  assert.equal(
    (await sql("SELECT count(*)::int AS n FROM @outbox WHERE status='sent'")).rows[0].n,
    11,
  );
});
test("expired leases fence stale acknowledgements and failures; attempt history survives redrive", async () => {
  const original = await message();
  const first = new Outbox(pool, schema);
  const second = new Outbox(competitor, schema);
  const [stale] = await first.claim();
  assert.ok(stale);
  await sql("UPDATE @outbox SET lease_until=clock_timestamp()-interval '1 second'");
  const [current] = await second.claim();
  assert.ok(current);
  assert.notEqual(current.lease_token, stale.lease_token);
  assert.equal(await first.acknowledge(stale), false);
  assert.equal(await first.fail(stale), false);
  await second.fail(current);
  await sql("UPDATE @outbox SET next_attempt_at=clock_timestamp()");
  const [third] = await first.claim();
  assert.ok(third);
  await sql("UPDATE @outbox SET lease_until=clock_timestamp()-interval '1 second'");
  assert.equal((await second.claim()).length, 0);
  assert.equal((await first.health()).blocked, 1);
  assert.equal(await first.redrive(original.id), true);
  const [fourth] = await second.claim();
  assert.ok(fourth);
  assert.equal(fourth.id, original.id);
  assert.equal(fourth.attempts, 4);
  assert.equal(fourth.cycle_attempts, 1);
  assert.equal(await second.acknowledge(fourth), true);
  assert.deepEqual(
    (await sql("SELECT outcome FROM @outbox_attempts ORDER BY attempt")).rows.map((r) => r.outcome),
    ["lease_expired", "unconfirmed", "lease_expired", "accepted"],
  );
});
test("publisher failure has a bounded budget, visible health, and original-ID redrive", async () => {
  const original = await message();
  const outbox = new Outbox(pool, schema);
  for (let i = 0; i < 3; i++) {
    await relayOnce(outbox, async () => {
      throw new Error("Unavailable publisher");
    });
    await sql("UPDATE @outbox SET next_attempt_at=clock_timestamp()");
  }
  assert.equal((await outbox.health()).blocked, 1);
  assert.equal((await outbox.claim()).length, 0);
  await outbox.redrive(original.id);
  await relayOnce(outbox, async (row) => assert.equal(row.id, original.id));
  assert.equal((await outbox.health()).blocked, 0);
});
test("session credentials are hashed, expire, and global issuance survives cookie churn", async () => {
  const sessions = new Sessions(pool, schema);
  const cookie = await sessions.issue();
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(await sessions.resolve(cookie.split(";")[0]));
  assert.equal(
    await sessions.resolve(`${cookie.split(";")[0]}; ${cookie.split(";")[0]}`),
    undefined,
  );
  const token = cookie.split(";")[0]?.split("=")[1];
  assert.notEqual(
    (await sql("SELECT credential_hash FROM @session_credentials")).rows[0].credential_hash,
    token,
  );
  const issued = await Promise.allSettled(Array.from({ length: 60 }, () => sessions.issue()));
  assert.equal(issued.filter((r) => r.status === "fulfilled").length, 59);
  await sql("UPDATE @session_credentials SET expires_at=clock_timestamp()-interval '1 second'");
  assert.equal(await sessions.resolve(cookie.split(";")[0]), undefined);
});
test("concurrent requests enforce shared global and per-session active caps; receipts still replay", async () => {
  const commands = createCommands(new PostgresMinistryStore(pool, schema));
  const other = createCommands(new PostgresMinistryStore(competitor, schema));
  const owners = await Promise.all(Array.from({ length: 25 }, () => commands.createSession()));
  const results = await Promise.allSettled(
    owners.map((owner, i) => (i % 2 ? commands : other).execute(owner, request())),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 20);
  for (const result of results)
    if (result.status === "rejected") assert.equal(result.reason.code, "limit_exhausted");
  // Free all active capacity through domain commands, then exercise the owner limit.
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const owner = owners[i];
    if (result?.status === "fulfilled" && owner)
      await commands.execute(owner, {
        kind: "withdraw",
        applicationId: result.value.application.id,
        commandId: randomUUID(),
      });
  }
  const owner = owners[0];
  assert.ok(owner);
  const intent = request();
  const first = await commands.execute(owner, intent);
  await commands.execute(owner, request());
  await assert.rejects(
    commands.execute(owner, request()),
    (error) => error instanceof CommandError && error.code === "limit_exhausted",
  );
  assert.deepEqual((await commands.execute(owner, intent)).receipt, first.receipt);
});
test("recovery is bounded, does not bypass blocked delivery, and recognizes a late healthy worker", async () => {
  const commands = api();
  const recovery = new Recovery(pool, schema, commands);
  const original = await message();
  await sql(
    "INSERT INTO @workflow_progress(application_id,last_seen_at) VALUES($1,clock_timestamp()-interval '40 seconds')",
    [original.application.id],
  );
  await recovery.tick();
  assert.equal(
    (await sql("SELECT count(*)::int AS n FROM @outbox")).rows[0].n,
    1,
    "pending delivery blocks a parallel recovery event",
  );
  for (let i = 0; i < 6; i++) {
    await sql("UPDATE @outbox SET status='sent',sent_at=clock_timestamp()");
    await sql("UPDATE @workflow_progress SET last_seen_at=clock_timestamp()-interval '40 seconds'");
    await recovery.tick();
  }
  assert.equal(
    (await sql("SELECT count(*)::int AS n FROM @outbox WHERE topic='ministry/application.resume'"))
      .rows[0].n,
    5,
  );
  assert.equal((await new Outbox(pool, schema).health()).recovery_blocked, 1);
  await recovery.observe(original.application.id);
  assert.equal((await new Outbox(pool, schema).health()).recovery_blocked, 0);
  assert.equal(
    (await sql("SELECT recovery_generation FROM @workflow_progress")).rows[0].recovery_generation,
    6,
    "heartbeat does not replenish recovery budget",
  );
});
test("periodic recovery expires missed overall deadlines without a workflow worker", async () => {
  const commands = api();
  const owner = await commands.createSession();
  const store = new PostgresMinistryStore(pool, schema, { admission: "test-bypass" });
  const expired = requestApplication(randomUUID(), owner.sessionId, Date.now() - 700000);
  await store.transaction((tx) => tx.insertApplication(expired));
  const recovery = new Recovery(pool, schema, commands);
  await recovery.tick();
  await recovery.tick();
  assert.equal((await commands.snapshot(owner, expired.id)).status, "expired");
  assert.equal(
    (
      await sql("SELECT count(*)::int AS n FROM @audit_entries WHERE application_id=$1", [
        expired.id,
      ])
    ).rows[0].n,
    1,
  );
});

test("expired-lease cleanup skips a locked message before touching its attempt history", async () => {
  await message();
  const outbox = new Outbox(pool, schema);
  const [claimed] = await outbox.claim();
  assert.ok(claimed);
  await sql("UPDATE @outbox SET lease_until=clock_timestamp()-interval '1 second'");
  const holder = await pool.connect();
  const bounded = new Pool({
    connectionString: services.databaseUrl,
    max: 1,
    statement_timeout: 1000,
  });
  try {
    await holder.query("BEGIN");
    await holder.query(`SELECT id FROM "${schema}".outbox WHERE id=$1 FOR UPDATE`, [claimed.id]);
    assert.equal((await new Outbox(bounded, schema).claim()).length, 0);
    // The competing claim must not have locked/rewritten history while the message was locked.
    const history = await holder.query(
      `SELECT outcome FROM "${schema}".outbox_attempts WHERE lease_token=$1 FOR UPDATE NOWAIT`,
      [claimed.lease_token],
    );
    assert.equal(history.rows[0].outcome, "claimed");
  } finally {
    await holder.query("ROLLBACK");
    holder.release();
    await bounded.end();
  }
  assert.equal((await outbox.claim())[0]?.attempts, 2);
});

test("operator redrive records history and retains original message identity", async () => {
  const original = await message();
  await sql("UPDATE @outbox SET status='blocked',attempts=3,cycle_attempts=3");
  await writeFile(
    join(services.logDirectory, "runtime.json"),
    JSON.stringify({ databaseUrl: services.databaseUrl, schema }),
    { mode: 0o600 },
  );
  const output = await command(
    process.execPath,
    ["--import", "tsx", "scripts/operator.ts", services.namespace, "redrive", original.id],
    { quiet: true },
  );
  assert.ok(output.includes(original.id));
  assert.equal(
    (await sql("SELECT status FROM @outbox WHERE id=$1", [original.id])).rows[0].status,
    "pending",
  );
  assert.equal(
    (await sql("SELECT previous_attempts FROM @outbox_redrives WHERE message_id=$1", [original.id]))
      .rows[0].previous_attempts,
    3,
  );
});
test("mutation budgets are shared across pools and cookie changes, with bounded windows", async () => {
  const sessions = new PostgresMinistryStore(pool, schema);
  const second = new PostgresMinistryStore(competitor, schema);
  const owner = await api().createSession();
  const results = await Promise.allSettled(
    Array.from({ length: 61 }, (_, i) =>
      (i % 2 ? sessions : second).transaction((tx) => tx.admitCommand(owner.sessionId)),
    ),
  );
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 60);
  await sql("UPDATE @request_budgets SET used=599 WHERE scope='mutations'");
  const fresh = await Promise.all(Array.from({ length: 5 }, () => api().createSession()));
  const global = await Promise.allSettled(
    fresh.map((session) => second.transaction((tx) => tx.admitCommand(session.sessionId))),
  );
  assert.equal(global.filter((item) => item.status === "fulfilled").length, 1);
  await sql("UPDATE @request_budgets SET window_start=clock_timestamp()-interval '61 seconds'");
  await sessions.transaction((tx) => tx.admitCommand(owner.sessionId));
  assert.equal(
    (await sql("SELECT used FROM @request_budgets WHERE scope='mutations'")).rows[0].used,
    1,
  );
});
