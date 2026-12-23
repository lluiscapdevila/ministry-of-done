import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { chmod } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { after, before, beforeEach, type TestContext, test } from "node:test";
import { Pool } from "pg";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { inTransaction } from "../packages/ministry/src/adapters/postgres/connection.js";
import { readDossier } from "../packages/ministry/src/adapters/postgres/dossier.js";
import {
  deskMigrations,
  migrate,
  verifyMigrations,
} from "../packages/ministry/src/adapters/postgres/migrate.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import {
  CommandError,
  type MinistryTransaction,
} from "../packages/ministry/src/application/contracts.js";
import { policyV1, requestApplication } from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";
import { createHttpApp } from "../packages/ministry/src/runtime/http-app.js";
import { Lifecycle, listen } from "../packages/ministry/src/runtime/lifecycle.js";
import { createServices } from "../packages/ministry/src/runtime/services.js";
import { createDeskClient } from "../packages/ministry/src/workflows/desk-client.js";
import { probeDeployment } from "../scripts/cloud-checks.js";
import { command, LocalServices, root } from "../scripts/local-services.js";

import { faultLink } from "./postgres-faults.js";

const services = new LocalServices(),
  schema = services.deskSchema;
let pool: Pool;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const migrations = () => deskMigrations(join(root, "migrations"));
const api = (accepting = () => true) =>
  createCommands(
    new PostgresMinistryStore(pool, schema, { admission: "required", accepting }),
    "v2",
  );
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 8 });
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await migrate(pool, schema, await migrations());
});
after(async () => {
  await pool?.end();
  await services.close();
});
test("closed intake rejects new applications but preserves original receipt replay and withdrawal", async () => {
  let accepting = true;
  const commands = api(() => accepting),
    owner = await commands.createSession(),
    request = { kind: "request", commandId: randomUUID(), scenario: "standard" };
  const saved = await commands.execute(owner, request);
  accepting = false;
  assert.equal((await commands.execute(owner, request)).receipt.id, saved.receipt.id);
  await assert.rejects(
    commands.execute(owner, { ...request, commandId: randomUUID() }),
    (error: unknown) => error instanceof CommandError && error.code === "intake_unavailable",
  );
  const withdrawn = await commands.execute(owner, {
    kind: "withdraw",
    commandId: randomUUID(),
    applicationId: saved.application.id,
  });
  assert.equal(withdrawn.application.status, "withdrawn");
  assert.equal((await sql("SELECT * FROM @applications")).rowCount, 1);
});
test("runtime migration verification detects missing/checksum drift without DDL privileges", async () => {
  const role = `runtime_${randomUUID().replaceAll("-", "")}`;
  await pool.query(`CREATE ROLE "${role}"`);
  let restricted: Pool | undefined;
  try {
    await pool.query(
      `GRANT USAGE ON SCHEMA "${schema}" TO "${role}"; GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA "${schema}" TO "${role}"; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA "${schema}" TO "${role}"`,
    );
    await pool.query(`REVOKE INSERT,UPDATE ON "${schema}".schema_migrations FROM "${role}"`);
    restricted = new Pool({ connectionString: services.databaseUrl, options: `-c role=${role}` });
    await verifyMigrations(restricted, schema, await migrations());
    await assert.rejects(
      restricted.query(`CREATE TABLE "${schema}".forbidden(id int)`),
      /permission denied/,
    );
    await assert.rejects(
      restricted.query(`UPDATE "${schema}".schema_migrations SET checksum='forbidden'`),
      /permission denied/,
    );
    const commands = createCommands(new PostgresMinistryStore(restricted, schema), "v2");
    await commands.execute(await commands.createSession(), {
      kind: "request",
      commandId: randomUUID(),
      scenario: "standard",
    });
    await sql(
      "UPDATE @schema_migrations SET checksum='changed' WHERE version='0005-dossier-indexes'",
    );
    await assert.rejects(
      verifyMigrations(restricted, schema, await migrations()),
      /missing or changed/,
    );
    await sql("DELETE FROM @schema_migrations WHERE version='0001-domain'");
    await assert.rejects(
      verifyMigrations(restricted, schema, await migrations()),
      /missing or changed: 0001-domain/,
    );
  } finally {
    await restricted?.end();
    await pool.query(`DROP OWNED BY "${role}"; DROP ROLE "${role}"`);
  }
});
async function seedSigned() {
  const store = new PostgresMinistryStore(pool, schema),
    commands = createCommands(store, "v2"),
    owner = await commands.createSession();
  const now = await store.transaction((tx) => tx.now());
  let app = requestApplication(randomUUID(), owner.sessionId, now - 10000, {
    scenario: "standard",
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
  app = transition(app, { kind: "sign", sessionId: owner.sessionId }, now - 9996).application;
  await store.transaction((tx) => tx.insertApplication(app));
  return {
    app,
    owner,
    effect: { applicationId: app.id, workflowVersion: "v2", effectName: "complete" },
  };
}
test("real pg_dump/pg_restore preserves completion certificate, active commands and replay identity", async () => {
  const { app, owner, effect } = await seedSigned();
  await api().perform(effect, { kind: "complete" });
  const request = { kind: "request", commandId: randomUUID(), scenario: "standard" };
  const pending = await api().execute(owner, request);
  const before = await readDossier(pool, schema, app.id, owner.sessionId);
  const dump = join(services.logDirectory, "recovery.dump");
  const bin = process.env.PG_BINDIR ?? (await command("pg_config", ["--bindir"], { quiet: true }));
  await command(
    join(bin, "pg_dump"),
    [
      "--format=custom",
      "--no-owner",
      "--no-acl",
      `--schema=${schema}`,
      `--file=${dump}`,
      services.databaseUrl,
    ],
    { quiet: true },
  );
  await chmod(dump, 0o600);
  // Only this test's random, stopped namespace is replaced. Never a shared or managed schema.
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  await command(
    join(bin, "pg_restore"),
    ["--exit-on-error", "--no-owner", "--no-acl", `--dbname=${services.databaseUrl}`, dump],
    { quiet: true },
  );
  await verifyMigrations(pool, schema, await migrations());
  const restored = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.deepEqual(restored.certificate, before.certificate);
  assert.deepEqual(restored.timeline, before.timeline);
  assert.deepEqual(restored.facts, before.facts);
  assert.equal((await api().execute(owner, request)).receipt.id, pending.receipt.id);
  assert.equal((await api().snapshot(owner, pending.application.id)).status, "queued");
  assert.equal(
    (
      await api().execute(owner, {
        kind: "withdraw",
        commandId: randomUUID(),
        applicationId: app.id,
      })
    ).application.status,
    "completed",
  );
});
function captureEvents(t: TestContext) {
  const events: unknown[] = [];
  for (const level of ["error", "log"] as const)
    t.mock.method(console, level, (line: string) => events.push(JSON.parse(line)));
  return events;
}
function wire(url: string, headers: Record<string, string>, body?: string): Promise<Response> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      url,
      { method: body === undefined ? "GET" : "POST", headers },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () =>
          resolve(
            new Response(Buffer.concat(chunks).toString(), {
              status: response.statusCode ?? 500,
              headers: Object.fromEntries(
                Object.entries(response.headers).map(([key, value]) => [
                  key,
                  Array.isArray(value) ? value.join(",") : (value ?? ""),
                ]),
              ),
            }),
          ),
        );
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}
test("public HTTP composition has no Serve route, enforces canonical Host/origin and exposes dependency/drain readiness", {
  timeout: 15000,
}, async (t) => {
  const events = captureEvents(t);
  const link = await faultLink(t, services.databaseUrl);
  const runtime = createServices(link.pool, {
    schema,
    client: createDeskClient({ isDev: true, baseUrl: "http://127.0.0.1:9" }),
  });
  let workerReady = false;
  const lifecycle = new Lifecycle({ end: async () => {} }, runtime.jobs);
  const app = createHttpApp(runtime, {
    origin: "https://ministry.example",
    execution: "cloud",
    revision: "a".repeat(40),
    workerReady: () => workerReady,
    accepting: () => workerReady,
    draining: () => lifecycle.draining,
  });
  const server = await listen(app, 0, "127.0.0.1");
  lifecycle.server = server;
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${url}/readyz`)).status, 503);
    assert.equal((await fetch(`${url}/healthz`)).status, 200);
    assert.equal((await fetch(`${url}/`)).status, 403);
    const headers = {
      host: "ministry.example",
      origin: "https://ministry.example",
      "content-type": "application/json",
    };
    assert.equal((await wire(`${url}/api/inngest`, headers)).status, 404);
    assert.equal(
      (await wire(`${url}/api/session`, { ...headers, origin: "https://other.example" }, "{}"))
        .status,
      403,
    );
    const response = await wire(`${url}/api/session`, headers, "{}");
    assert.equal(response.status, 201);
    assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly; Secure; SameSite=Strict/);
    workerReady = true;
    for (const job of runtime.jobs) job.healthy = true;
    assert.equal((await fetch(`${url}/readyz`)).status, 200);
    // Exercise the real health DTOs over loopback. No external credentials or DNS.
    const request: typeof fetch = (target, options) =>
      fetch(new URL(new URL(String(target)).pathname, url), options);
    const probe = () =>
      probeDeployment("https://ministry.example", "a".repeat(40), "open", request);
    await probe();
    link.faults.offline = true;
    const idleError = once(link.pool, "error");
    link.disconnect();
    await idleError;
    for (let i = 0; i < 2; i++) {
      const unavailable = await fetch(`${url}/readyz`);
      assert.equal(unavailable.status, 503);
      assert.deepEqual(await unavailable.json(), { error: "dependencies_unavailable" });
      assert.equal((await fetch(`${url}/healthz`)).status, 200);
    }
    link.faults.offline = false;
    await probe();
    assert.deepEqual(events, [
      { component: "database", status: "unavailable", phase: "idle" },
      { component: "database", status: "unavailable", phase: "acquire" },
      { component: "database", status: "recovered" },
    ]);
    lifecycle.draining = true;
    await assert.rejects(probe());
    assert.equal((await fetch(`${url}/readyz`)).status, 503);
    lifecycle.draining = false;
    await sql("ALTER TABLE @outbox RENAME TO unavailable_outbox");
    assert.deepEqual(await (await fetch(`${url}/readyz`)).json(), {
      error: "dependencies_unavailable",
    });
    assert.equal((await fetch(`${url}/healthz`)).status, 200);
  } finally {
    await lifecycle.stop();
  }
});

test("leased client errors abort before commit, preserve the original failure and detach on release", {
  timeout: 10000,
}, async (t) => {
  const events = captureEvents(t);
  const single = new Pool({ connectionString: services.databaseUrl, max: 1 });
  const loss = new Error("sensitive disconnect detail");
  const original = new Error("work failed");
  try {
    for (const failure of [loss, original]) {
      await assert.rejects(
        inTransaction(single, schema, async (client) => {
          client.emit("error", loss);
          client.emit("error", loss);
          if (failure === original) throw original;
        }),
        (error) => error === failure,
      );
      assert.equal(single.totalCount, 0);
    }
    const first = await inTransaction(single, schema, async (client) => client);
    for (let i = 0; i < 12; i++) {
      await inTransaction(single, schema, async (client) => {
        assert.equal(client, first);
        assert.equal(client.listenerCount("error"), 1);
      });
      assert.equal(first.listenerCount("error"), 1); // Only pg-pool's idle handler.
    }
    assert.deepEqual(events, [
      { component: "database", status: "unavailable", phase: "work" },
      { component: "database", status: "unavailable", phase: "work" },
      { component: "database", status: "recovered" },
    ]);
  } finally {
    await single.end();
  }
});

test("TCP losses between statements, during queries and on rollback discard only the leased client", {
  timeout: 15000,
}, async (t) => {
  const link = await faultLink(t, services.databaseUrl);
  const events: unknown[] = [];
  t.mock.method(console, "error", (line: string) => events.push(JSON.parse(line)));
  const original = new Error("sensitive business failure");
  for (const phase of ["gap", "query", "rollback"] as const) {
    await assert.rejects(
      inTransaction(link.pool, schema, async (client) => {
        await client.query("INSERT INTO sessions(id) VALUES(gen_random_uuid())");
        if (phase === "gap") {
          const ended = new Promise<void>((resolve) => client.once("end", resolve));
          link.disconnect();
          await ended;
          return;
        }
        link.faults.loseNextReply = true;
        if (phase === "rollback") throw original;
        await client.query("SELECT 1");
      }),
      phase === "rollback"
        ? (error: unknown) => error === original
        : /Connection terminated unexpectedly/,
    );
    assert.equal(link.pool.totalCount, 0);
    assert.equal(link.pool.waitingCount, 0);
    await inTransaction(link.pool, schema, async (client) => {
      assert.equal((await client.query("SELECT * FROM sessions")).rowCount, 0);
    });
  }
  assert.deepEqual(events, [
    { component: "database", status: "unavailable", phase: "work" },
    { component: "database", status: "unavailable", phase: "work" },
    { component: "database", status: "unavailable", phase: "rollback" },
    { component: "database", status: "rollback_failed" },
  ]);
});

test("lost COMMIT acknowledgement leaves one durable completion and replays its original receipt", {
  timeout: 10000,
}, async (t) => {
  const events = captureEvents(t);
  const { app, owner, effect } = await seedSigned();
  const link = await faultLink(t, services.databaseUrl);
  let attempts = 0;
  class LostReplyStore extends PostgresMinistryStore {
    override transaction<T>(work: (tx: MinistryTransaction) => Promise<T>) {
      return super.transaction(async (tx) => {
        attempts++;
        const result = await work(tx);
        link.faults.loseNextReply = true; // PostgreSQL processes COMMIT before its reply is dropped.
        return result;
      });
    }
  }
  const interrupted = createCommands(new LostReplyStore(link.pool, schema), "v2");
  await assert.rejects(
    interrupted.perform(effect, { kind: "complete" }),
    /Connection terminated unexpectedly/,
  );
  assert.equal(attempts, 1);
  assert.equal(link.pool.totalCount, 0);
  const before = await readDossier(pool, schema, app.id, owner.sessionId);
  assert.ok(before.certificate);
  const replay = await createCommands(new PostgresMinistryStore(link.pool, schema), "v2").perform(
    effect,
    { kind: "complete" },
  );
  assert.deepEqual(events, [
    { component: "database", status: "unavailable", phase: "commit" },
    { component: "database", status: "recovered" },
  ]);
  const audit = await sql("SELECT receipt_id FROM @audit_entries WHERE kind='completed'");
  assert.deepEqual(audit.rows, [{ receipt_id: replay.receipt.id }]);
  assert.deepEqual(
    (await sql("SELECT receipt_id FROM @outbox WHERE topic='ministry/v2.application.completed'"))
      .rows,
    audit.rows,
  );
  assert.deepEqual(
    (await readDossier(pool, schema, app.id, owner.sessionId)).certificate,
    before.certificate,
  );
});
