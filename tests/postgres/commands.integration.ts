import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createCommands } from "../../packages/ministry/src/adapters/commands.js";
import { domainMigration, migrate } from "../../packages/ministry/src/adapters/postgres/migrate.js";
import { PostgresMinistryStore } from "../../packages/ministry/src/adapters/postgres/store.js";
import type { CommandResult } from "../../packages/ministry/src/application/contracts.js";
import { root, waitFor } from "../../scripts/local-services.js";
import { countQueries } from "../query-counts.js";
import {
  api,
  count,
  effect,
  pausedWrites,
  pool,
  request,
  schema,
  seed,
  store,
  visitor,
  waitForLock,
} from "./fixture.js";

before(async () => {
  const migration = await domainMigration(join(root, "migrations"));
  await Promise.all([migrate(pool, schema, [migration]), migrate(pool, schema, [migration])]);
});
after(async () => {
  await pool.end();
});

test("migration replay preserves data; checksum drift and a failing migration roll back", async () => {
  const owner = await api.createSession();
  const original = await api.execute(owner, request());
  const migration = await domainMigration(join(root, "migrations"));
  await migrate(pool, schema, [migration]);
  assert.equal((await api.snapshot(owner, original.application.id)).version, 1);
  await assert.rejects(
    migrate(pool, schema, [{ ...migration, sql: `${migration.sql}\n-- changed` }]),
    /checksum mismatch/,
  );
  await assert.rejects(
    migrate(pool, schema, [
      {
        version: "0002-fault",
        sql: "CREATE TABLE rollback_probe(id int); SELECT missing_function();",
      },
    ]),
  );
  const result = await pool.query("SELECT to_regclass($1) AS table_name", [
    `${schema}.rollback_probe`,
  ]);
  assert.equal(result.rows[0]?.table_name, null);
  assert.equal(
    (await pool.query(`SELECT count(*)::int AS n FROM "${schema}".schema_migrations`)).rows[0]?.n,
    1,
  );
});

test("concurrent duplicate requests commit one application, receipt, audit and launch intent", async () => {
  const owner = await api.createSession();
  const command = request();
  const results = await Promise.all(Array.from({ length: 8 }, () => api.execute(owner, command)));
  const first = results[0];
  assert.ok(first);
  for (const result of results) assert.deepEqual(result.receipt, first.receipt);
  assert.equal(await count("command_receipts", first.application.id), 1);
  assert.equal(await count("audit_entries", first.application.id), 1);
  assert.equal(await count("outbox", first.application.id), 1);
  const events = await pool.query(
    `SELECT payload,topic FROM "${schema}".outbox WHERE application_id=$1`,
    [first.application.id],
  );
  assert.equal(events.rows[0]?.topic, "ministry/application.requested");
  assert.equal(events.rows[0]?.payload.workflowVersion, "v1");
  assert.equal(events.rows[0]?.payload.policyVersion, "v1");
});

test("command IDs bind normalized intent within a session and may be reused by another session", async () => {
  const owner = await api.createSession();
  const other = await api.createSession();
  const command = request();
  const first = await api.execute(owner, command);
  const equivalent = await api.execute(owner, {
    scenario: "standard",
    commandId: command.commandId.toUpperCase(),
    kind: "request",
  });
  assert.deepEqual(equivalent.receipt, first.receipt);
  await assert.rejects(
    api.execute(owner, visitor("withdraw", first.application.id, command.commandId)),
    { code: "command_conflict" },
  );
  const second = await api.execute(other, command);
  assert.notEqual(second.application.id, first.application.id);
});

test("foreign and unknown applications are indistinguishable for reads and mutations", async () => {
  const owner = await api.createSession();
  const other = await api.createSession();
  const result = await api.execute(owner, request());
  for (const id of [result.application.id, randomUUID()]) {
    await assert.rejects(api.snapshot(other, id), { code: "not_found" });
    for (const kind of ["sign", "withdraw"] as const)
      await assert.rejects(api.execute(other, visitor(kind, id)), { code: "not_found" });
  }
  assert.equal(await count("command_receipts", result.application.id), 1);
  assert.equal((await api.snapshot(owner, result.application.id)).status, "queued");
});

test("visitor and worker boundaries reject extra authority, arbitrary scenarios and malformed inputs", async () => {
  const owner = await api.createSession();
  for (const input of [
    { ...request(), sessionId: randomUUID() },
    { ...request(), scenario: "arbitrary-event" },
    { ...request(), policy: {} },
    { ...request(), commandId: "bad-id" },
    { ...request(), kind: "complete" },
    { ...request(), reflectionMs: 0 },
  ])
    assert.throws(() => api.execute(owner, input), { code: "invalid_input" });
  assert.throws(
    () =>
      api.perform(effect(randomUUID(), "complete"), { kind: "complete", approvedByModel: true }),
    { code: "invalid_input" },
  );
  assert.throws(
    () =>
      api.perform(
        { ...effect(randomUUID(), "complete"), workflowVersion: "unsupported" },
        { kind: "complete" },
      ),
    { code: "invalid_input" },
  );
  const existing = await api.execute(owner, request());
  await assert.rejects(
    api.perform(
      { ...effect(existing.application.id, "complete"), workflowVersion: "v2" },
      { kind: "complete" },
    ),
    { code: "version_conflict" },
  );
});

test("authorized rejection receipts remain stable when later state would allow the action", async () => {
  const { owner, application } = await seed("reviewing");
  const command = visitor("sign", application.id);
  const rejected = await api.execute(owner, command);
  assert.equal(rejected.receipt.outcome, "invalid_state");
  for (const department of application.policy.requiredDepartments)
    await api.perform(effect(application.id, `record-${department}`), {
      kind: "record_report",
      department,
      approved: true,
    });
  await api.perform(effect(application.id, "finish-review"), { kind: "finish_review" });
  const { result: replay, statements } = await countQueries(pool, (observed) =>
    createCommands(
      new PostgresMinistryStore(observed, schema, { admission: "test-bypass" }),
    ).execute(owner, command),
  );
  assert.equal(statements.length, 4); // Session lock, application lock/read, receipt.
  assert.equal(statements.filter((sql) => sql.startsWith("SELECT a.*")).length, 1);
  assert.deepEqual(replay.receipt, rejected.receipt);
  assert.equal(replay.application.status, "awaiting_signature");
  assert.ok(replay.application.version > replay.receipt.applicationVersion);
  assert.equal(
    (await api.execute(owner, visitor("sign", application.id))).receipt.outcome,
    "accepted",
  );
});

test("concurrent conflicting intent for one command ID has one winner and one conflict", async () => {
  const { owner, application } = await seed("awaiting_signature");
  const commandId = randomUUID();
  const results = await Promise.allSettled([
    api.execute(owner, visitor("sign", application.id, commandId)),
    api.execute(owner, visitor("withdraw", application.id, commandId)),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const failure = results.find((result) => result.status === "rejected");
  assert.ok(failure?.status === "rejected");
  assert.equal(failure.reason.code, "command_conflict");
  assert.equal(await count("command_receipts", application.id), 1);
});

test("concurrent duplicate signatures store one signature and one wake-up intent", async () => {
  const { owner, application } = await seed("awaiting_signature");
  const command = visitor("sign", application.id);
  const results = await Promise.all(Array.from({ length: 6 }, () => api.execute(owner, command)));
  for (const result of results) assert.deepEqual(result.receipt, results[0]?.receipt);
  assert.equal(await count("signatures", application.id), 1);
  assert.equal(await count("outbox", application.id), 1);
  assert.equal(results[0]?.application.status, "reflecting");
});

test("workflow receipts deduplicate effects, reject changed payloads and forbid a new completion", async () => {
  const { owner, application } = await seed("reflecting");
  const context = effect(application.id, "complete-application");
  const results = await Promise.all(
    Array.from({ length: 6 }, () => api.perform(context, { kind: "complete" })),
  );
  for (const result of results) assert.deepEqual(result.receipt, results[0]?.receipt);
  await assert.rejects(api.perform(context, { kind: "expire" }), { code: "command_conflict" });
  const newAttempt = await api.perform(effect(application.id, "complete-again"), {
    kind: "complete",
  });
  assert.equal(newAttempt.receipt.outcome, "already_completed");
  assert.equal(await count("effect_receipts", application.id), 2);
  assert.equal(await count("outbox", application.id), 1);
  assert.equal((await api.snapshot(owner, application.id)).status, "completed");
  const completion = await pool.query(
    `SELECT count(*)::int AS n FROM "${schema}".audit_entries WHERE application_id=$1 AND kind='completed'`,
    [application.id],
  );
  assert.equal(completion.rows[0]?.n, 1);
});

for (const winner of ["withdraw", "complete"] as const)
  test(`${winner} commits first under a real lock race; the other cannot overwrite it`, {
    timeout: 15000,
  }, async () => {
    const { owner, application } = await seed("reflecting");
    const pause = pausedWrites();
    const first =
      winner === "withdraw"
        ? pause.api.execute(owner, visitor("withdraw", application.id))
        : pause.api.perform(effect(application.id, "complete-first"), { kind: "complete" });
    try {
      await pause.entered.promise;
      const second =
        winner === "withdraw"
          ? api.perform(effect(application.id, "complete-second"), { kind: "complete" })
          : api.execute(owner, visitor("withdraw", application.id));
      await waitForLock();
      pause.resume.release();
      const [won, lost] = await Promise.all([first, second]);
      assert.equal(won.receipt.outcome, "accepted");
      assert.equal(lost.receipt.outcome, winner === "withdraw" ? "terminal" : "already_completed");
      assert.equal(
        (await api.snapshot(owner, application.id)).status,
        winner === "withdraw" ? "withdrawn" : "completed",
      );
      assert.equal(await count("outbox", application.id), 1);
    } finally {
      pause.resume.release();
      await first;
    }
  });

test("deadline is read after the lock, not at transaction start", { timeout: 15000 }, async () => {
  const now = await store.transaction((tx) => tx.now());
  const due = now + 1000;
  const { owner, application } = await seed("awaiting_signature", undefined, {
    signatureDueAt: due,
  });
  const blocker = await pool.connect();
  await blocker.query("BEGIN");
  try {
    await blocker.query(`SELECT id FROM "${schema}".applications WHERE id=$1 FOR UPDATE`, [
      application.id,
    ]);
    const signing = api.execute(owner, visitor("sign", application.id));
    const waiting = await waitForLock();
    assert.ok(
      waiting.xact_start.getTime() < due,
      "the blocked transaction must have begun before expiry",
    );
    await waitFor(
      "database signature deadline reached",
      async () => {
        const observed = await pool.query<{ expired: boolean }>(
          "SELECT clock_timestamp() >= $1::timestamptz AS expired",
          [new Date(due)],
        );
        return observed.rows[0]?.expired ? true : undefined;
      },
      3000,
    );
    await blocker.query("COMMIT");
    const result = await signing;
    assert.equal(result.application.status, "expired");
    assert.equal(result.receipt.outcome, "deadline_elapsed");
    assert.equal(await count("signatures", application.id), 0);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
});

test("late expiry and signatures never overwrite withdrawal; unknown IDs are not recreated", async () => {
  const { owner, application } = await seed("awaiting_signature");
  const command = visitor("withdraw", application.id);
  const withdrawn = await api.execute(owner, command);
  assert.deepEqual((await api.execute(owner, command)).receipt, withdrawn.receipt);
  assert.equal(
    (await api.perform(effect(application.id, "expire-late"), { kind: "expire" })).receipt.outcome,
    "terminal",
  );
  assert.equal(
    (await api.execute(owner, visitor("sign", application.id))).receipt.outcome,
    "terminal",
  );
  await assert.rejects(api.perform(effect(randomUUID(), "expire-unknown"), { kind: "expire" }), {
    code: "not_found",
  });
});

test("overall expiration commits once and later workflow effects cannot reopen the application", async () => {
  const now = await store.transaction((tx) => tx.now());
  const { owner, application } = await seed("queued", undefined, { overallDueAt: now - 1 });
  const context = effect(application.id, "expire-application");
  const first = await api.perform(context, { kind: "expire" });
  assert.equal(first.application.status, "expired");
  assert.equal(first.receipt.outcome, "accepted");
  assert.deepEqual((await api.perform(context, { kind: "expire" })).receipt, first.receipt);
  assert.equal(
    (await api.perform(effect(application.id, "review-too-late"), { kind: "begin_review" })).receipt
      .outcome,
    "terminal",
  );
  assert.equal((await api.snapshot(owner, application.id)).version, application.version + 1);
  assert.equal(await count("outbox", application.id), 1);
});

test("expiry winning the row lock rejects a concurrent signature without recording it", {
  timeout: 15000,
}, async () => {
  const now = await store.transaction((tx) => tx.now());
  const { owner, application } = await seed("awaiting_signature", undefined, {
    signatureDueAt: now - 1,
  });
  const pause = pausedWrites();
  const expiry = pause.api.perform(effect(application.id, "expire-before-signature"), {
    kind: "expire",
  });
  try {
    await pause.entered.promise;
    const signing = api.execute(owner, visitor("sign", application.id));
    await waitForLock();
    pause.resume.release();
    const [expired, signed] = await Promise.all([expiry, signing]);
    assert.equal(expired.receipt.outcome, "accepted");
    assert.equal(expired.application.status, "expired");
    assert.equal(signed.receipt.outcome, "terminal");
    assert.equal(signed.application.status, "expired");
    assert.equal(await count("signatures", application.id), 0);
    assert.equal(await count("outbox", application.id), 1);
  } finally {
    pause.resume.release();
    await expiry;
  }
});

test("forced outbox failure rolls back the state, receipt and audit; retry can then commit", async () => {
  const owner = await api.createSession();
  const command = request();
  await pool.query(`CREATE FUNCTION "${schema}".fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected outbox failure'; END; $$;
    CREATE TRIGGER fail_outbox BEFORE INSERT ON "${schema}".outbox FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_outbox()`);
  try {
    await assert.rejects(api.execute(owner, command), /injected outbox failure/);
    const rows = await pool.query(
      `SELECT count(*)::int AS n FROM "${schema}".applications WHERE session_id=$1`,
      [owner.sessionId],
    );
    assert.equal(rows.rows[0]?.n, 0);
    assert.equal(
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM "${schema}".command_receipts WHERE command_id=$1`,
          [command.commandId],
        )
      ).rows[0]?.n,
      0,
    );
  } finally {
    await pool.query(
      `DROP TRIGGER fail_outbox ON "${schema}".outbox; DROP FUNCTION "${schema}".fail_outbox()`,
    );
  }
  const result = await api.execute(owner, command);
  assert.equal(result.receipt.outcome, "accepted");
  assert.equal(await count("audit_entries", result.application.id), 1);
  assert.equal(await count("outbox", result.application.id), 1);
});

test("database constraints reject terminal resurrection and foreign signatures", async () => {
  const { owner, application } = await seed("reflecting");
  await api.perform(effect(application.id, "complete-application"), { kind: "complete" });
  await assert.rejects(
    pool.query(
      `UPDATE "${schema}".applications SET status='reflecting',terminal_at=NULL,version=version+1 WHERE id=$1`,
      [application.id],
    ),
    /Terminal applications are immutable/,
  );
  const target = await seed("awaiting_signature");
  await assert.rejects(
    pool.query(
      `INSERT INTO "${schema}".signatures(application_id,session_id,recorded_at) VALUES($1,$2,clock_timestamp())`,
      [target.application.id, owner.sessionId],
    ),
    { code: "23503" },
  );
});

test("failed completion persistence leaves the application mutable and safe for retry", async () => {
  const { owner, application } = await seed("reflecting");
  const context = effect(application.id, "complete-application");
  await pool.query(`CREATE FUNCTION "${schema}".fail_completion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected completion persistence failure'; END; $$;
    CREATE TRIGGER fail_completion BEFORE INSERT ON "${schema}".outbox FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_completion()`);
  try {
    await assert.rejects(
      api.perform(context, { kind: "complete" }),
      /injected completion persistence failure/,
    );
    assert.equal((await api.snapshot(owner, application.id)).status, "reflecting");
    assert.equal((await api.snapshot(owner, application.id)).version, application.version);
    for (const table of ["effect_receipts", "audit_entries", "outbox"])
      assert.equal(await count(table, application.id), 0);
  } finally {
    await pool.query(
      `DROP TRIGGER fail_completion ON "${schema}".outbox; DROP FUNCTION "${schema}".fail_completion()`,
    );
  }
  assert.equal((await api.perform(context, { kind: "complete" })).receipt.outcome, "accepted");
  assert.equal(await count("audit_entries", application.id), 1);
});

test("a signature winning the row lock remains valid when expiry runs after its approval window", {
  timeout: 15000,
}, async () => {
  const now = await store.transaction((tx) => tx.now());
  const due = now + 1000;
  const { owner, application } = await seed("awaiting_signature", undefined, {
    signatureDueAt: due,
  });
  const pause = pausedWrites();
  const signing = pause.api.execute(owner, visitor("sign", application.id));
  try {
    await pause.entered.promise;
    const expiring = api.perform(effect(application.id, "expire-after-signature"), {
      kind: "expire",
    });
    await waitForLock();
    await waitFor(
      "approval window closes while signature owns the lock",
      async () => {
        const observed = await pool.query<{ expired: boolean }>(
          "SELECT clock_timestamp() >= $1::timestamptz AS expired",
          [new Date(due)],
        );
        return observed.rows[0]?.expired ? true : undefined;
      },
      3000,
    );
    pause.resume.release();
    const [signed, expiry] = await Promise.all([signing, expiring]);
    assert.equal(signed.receipt.outcome, "accepted");
    assert.ok((signed.application.signature?.recordedAt ?? Infinity) < due);
    assert.equal(expiry.receipt.outcome, "not_due");
    assert.equal(expiry.application.status, "reflecting");
    assert.equal(await count("signatures", application.id), 1);
  } finally {
    pause.resume.release();
    await signing;
  }
});

test("a lost HTTP response after commit replays the original receipt without another effect", {
  timeout: 15000,
}, async () => {
  const owner = await api.createSession();
  const command = request();
  let committed: CommandResult | undefined;
  let dropResponse = true;
  const server = createServer((incoming, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
      const result = await api.execute(owner, JSON.parse(Buffer.concat(chunks).toString()));
      if (dropResponse) {
        committed = result;
        dropResponse = false;
        response.destroy();
        return;
      }
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(result));
    })().catch((error: unknown) => response.destroy(error instanceof Error ? error : undefined));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const send = () =>
    fetch(`http://127.0.0.1:${address.port}/test-only-request`, {
      method: "POST",
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(3000),
    });
  try {
    await assert.rejects(send());
    assert.ok(committed);
    const response = await send();
    assert.equal(response.status, 200);
    const replay = (await response.json()) as CommandResult;
    assert.deepEqual(replay.receipt, committed.receipt);
    assert.equal(await count("audit_entries", committed.application.id), 1);
    assert.equal(await count("outbox", committed.application.id), 1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("request and worker replays retain snapshots with one application read", async () => {
  const owner = await api.createSession(),
    command = request();
  const created = await api.execute(owner, command);
  const action = { kind: "begin_review" } as const,
    context = effect(created.application.id, "begin-review");
  const reviewed = await api.perform(context, action);
  const recorded = (observed: typeof pool) =>
    createCommands(new PostgresMinistryStore(observed, schema, { admission: "test-bypass" }));
  const requestReplay = await countQueries(pool, (observed) =>
    recorded(observed).execute(owner, command),
  );
  assert.deepEqual(requestReplay.result.receipt, created.receipt);
  assert.equal(requestReplay.result.application.status, "reviewing");
  assert.equal(requestReplay.statements.length, 4);
  const effectReplay = await countQueries(pool, (observed) =>
    recorded(observed).perform(context, action),
  );
  assert.deepEqual(effectReplay.result, reviewed);
  assert.equal(effectReplay.statements.length, 3); // Application lock/read and effect receipt.
});
