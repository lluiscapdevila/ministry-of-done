import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Pool } from "pg";
import { createFeedback } from "../packages/ministry/src/adapters/clerk-feedback.js";
import {
  disabledLiveClerk,
  fixtureClerk,
  validateClerkOutput,
} from "../packages/ministry/src/adapters/clerks/fixture.js";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { PostgresClerks } from "../packages/ministry/src/adapters/postgres/clerks.js";
import {
  departmentMigrations,
  deskMigrations,
  migrate,
} from "../packages/ministry/src/adapters/postgres/migrate.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import type {
  ClerkFault,
  Explanation,
} from "../packages/ministry/src/application/clerk-contracts.js";
import { ClerkService } from "../packages/ministry/src/application/clerks.js";
import { CommandError } from "../packages/ministry/src/application/contracts.js";
import { policyV1, requestApplication } from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";
import { LocalServices, root } from "../scripts/local-services.js";
import { countQueries } from "./query-counts.js";

const services = new LocalServices(),
  schema = services.deskSchema;
let pool: Pool, store: PostgresMinistryStore, clerks: PostgresClerks;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
const api = () => createCommands(store, "v2");
const feedback = () => createFeedback(pool, schema);
before(async () => {
  await services.start({ workflows: false, mode: "desk" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 12 });
  store = new PostgresMinistryStore(pool, schema, { admission: "test-bypass" });
  clerks = new PostgresClerks(pool, schema);
});
beforeEach(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
});
after(async () => {
  await pool?.end();
  await services.close();
});
async function complete() {
  const owner = await api().createSession();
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
  const result = await api().perform(
    { applicationId: app.id, workflowVersion: "v2", effectName: "complete" },
    { kind: "complete" },
  );
  assert.equal(result.application.status, "completed");
  return { owner, app: result.application };
}
async function prepare(fault: ClerkFault = "none") {
  const data = await complete();
  const explanation = await clerks.prepare(data.app.id, "original", fault, "plain-v1");
  return { ...data, explanation };
}
function service() {
  return new ClerkService(
    clerks,
    fixtureClerk(async (id) => (await clerks.load(id)).fixture),
    validateClerkOutput,
  );
}
async function ready() {
  const data = await prepare();
  await service().generate(data.explanation);
  const explanation = await clerks.attribute(data.explanation.id, "original", {
    experimentName: "clerk-v1",
    variant: "plain-v1",
  });
  return { ...data, explanation };
}
const body = (explanation: Explanation, rating = 4) => ({
  commandId: randomUUID(),
  explanationId: explanation.id,
  rating,
});
const conflict = (error: unknown) =>
  error instanceof CommandError && error.code === "command_conflict";
test("P3 upgrade preserves completed facts and receipts; clerk context and attribution are immutable", async () => {
  await sql(`DROP SCHEMA "${schema}" CASCADE`);
  await migrate(pool, schema, await departmentMigrations(join(root, "migrations")));
  const data = await complete();
  const before = (await sql("SELECT * FROM @applications WHERE id=$1", [data.app.id])).rows;
  await migrate(pool, schema, await deskMigrations(join(root, "migrations")));
  const first = await clerks.prepare(data.app.id, "first", "none", "plain-v1");
  const second = await clerks.prepare(data.app.id, "second", "invalid-output", "formal-v1");
  assert.deepEqual(first, second);
  await assert.rejects(
    sql("UPDATE @clerk_explanations SET original_run_id='stolen' WHERE id=$1", [first.id]),
    /immutable/,
  );
  await assert.rejects(clerks.claim(first.id, "other", "fixture", 0), /mismatch/);
  await assert.rejects(
    clerks.attribute(first.id, "first", { experimentName: "wrong", variant: "plain-v1" }),
    /mismatch/,
  );
  assert.deepEqual(
    (await sql("SELECT * FROM @applications WHERE id=$1", [data.app.id])).rows,
    before,
  );
});
test("concurrent equivalent feedback creates one rating and one score; same command replays its receipt", async () => {
  const { owner, app, explanation } = await ready();
  const command = body(explanation);
  const results = await Promise.all([
    feedback()(owner, app.id, command),
    feedback()(owner, app.id, command),
    feedback()(owner, app.id, { ...command, commandId: randomUUID() }),
  ]);
  assert.equal(results[0]?.receipt.id, results[1]?.receipt.id);
  assert.equal(new Set(results.map((r) => r.feedback?.id)).size, 1);
  assert.equal((await sql("SELECT * FROM @clerk_feedback")).rowCount, 1);
  assert.equal(
    (await sql("SELECT * FROM @audit_entries WHERE kind='feedback_recorded'")).rowCount,
    1,
  );
  assert.equal(
    (await sql("SELECT * FROM @outbox WHERE topic='ministry/clerk.score.clarity'")).rowCount,
    1,
  );
  assert.equal((await api().snapshot(owner, app.id)).version, app.version);
});
test("competing ratings conflict, foreign sessions cannot write, and browser attribution is rejected", async () => {
  const { owner, app, explanation } = await ready();
  const commands = [body(explanation, 1), body(explanation, 5)];
  const results = await Promise.allSettled(
    commands.map((command) => feedback()(owner, app.id, command)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected" && conflict(r.reason)).length, 1);
  await assert.rejects(
    feedback()(await api().createSession(), app.id, body(explanation)),
    (error: unknown) => error instanceof CommandError && error.code === "not_found",
  );
  await assert.rejects(
    async () => feedback()(owner, app.id, { ...body(explanation), runId: "forged" }),
    /Unrecognized key/,
  );
});
test("feedback, receipt and score intent roll back together when outbox insertion fails", async () => {
  const { owner, app, explanation } = await ready();
  const command = body(explanation);
  await sql(
    `CREATE FUNCTION @reject_score() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.topic='ministry/clerk.score.clarity' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_score BEFORE INSERT ON @outbox FOR EACH ROW EXECUTE FUNCTION @reject_score()`,
  );
  await assert.rejects(feedback()(owner, app.id, command), /injected failure/);
  assert.equal((await sql("SELECT * FROM @clerk_feedback")).rowCount, 0);
  assert.equal(
    (await sql("SELECT * FROM @command_receipts WHERE command_id=$1", [command.commandId]))
      .rowCount,
    0,
  );
  await sql("DROP TRIGGER reject_score ON @outbox");
  await feedback()(owner, app.id, command);
  assert.equal((await sql("SELECT * FROM @clerk_scores WHERE metric='clarity'")).rowCount, 1);
});
test("feedback shares command namespace and replay bypasses exhausted mutation admission", async () => {
  const { owner, app, explanation } = await ready();
  const command = body(explanation);
  const first = await feedback()(owner, app.id, command);
  await assert.rejects(
    api().execute(owner, { kind: "inquire", applicationId: app.id, commandId: command.commandId }),
    conflict,
  );
  await sql("UPDATE @request_budgets SET used=100000");
  assert.equal((await feedback()(owner, app.id, command)).receipt.id, first.receipt.id);
  await assert.rejects(
    feedback()(owner, app.id, { ...command, commandId: randomUUID() }),
    (error: unknown) => error instanceof CommandError && error.code === "limit_exhausted",
  );
});
test("concurrent claims reserve once; expired calls retain budget and fence late results", async () => {
  const { explanation } = await prepare();
  const claims = await Promise.all([
    clerks.claim(explanation.id, "original", "fixture", 0),
    clerks.claim(explanation.id, "original", "fixture", 0),
  ]);
  assert.deepEqual(claims.map((x) => x.state).sort(), ["busy", "started"]);
  const claim = claims.find((x) => x.state === "started");
  assert.ok(claim?.state === "started");
  await sql("UPDATE @clerk_attempts SET lease_until=clock_timestamp()-interval '1 second'");
  const recovered = await clerks.claim(explanation.id, "original", "fixture", 0);
  assert.equal(recovered.state, "finished");
  assert.equal((await clerks.load(explanation.id)).failure, "timeout_uncertain");
  assert.equal(
    await clerks.finish(explanation.id, claim.id, {
      output: { text: "late" },
      failure: null,
      retryable: false,
    }),
    false,
  );
  assert.equal((await sql("SELECT calls FROM @clerk_budget")).rows[0].calls, 1);
});
test("shared call limit survives session churn and permits only one final concurrent reservation", async () => {
  const a = await prepare(),
    b = await prepare();
  await sql("UPDATE @clerk_budget SET calls=99");
  const claims = await Promise.all(
    [a, b].map((x) => clerks.claim(x.explanation.id, "original", "fixture", 0)),
  );
  assert.equal(claims.filter((x) => x.state === "started").length, 1);
  assert.equal((await sql("SELECT calls FROM @clerk_budget")).rows[0].calls, 100);
  const loser = claims.find((x) => x.state === "finished");
  assert.ok(loser?.state === "finished");
  assert.equal(loser.explanation.failure, "budget_exhausted");
});
test("live or unknown-price adapters fail closed before calling a provider", async () => {
  for (const mode of ["live", "fixture"] as const) {
    const { explanation } = await prepare();
    let called = false;
    const clerk = {
      ...disabledLiveClerk(),
      mode,
      explain: async () => {
        called = true;
        return { text: "unexpected" };
      },
    };
    const result = await new ClerkService(clerks, clerk, validateClerkOutput).generate(explanation);
    assert.equal(called, false);
    assert.equal(result.state, "finished");
    if (result.state === "finished") assert.equal(result.explanation.failure, "live_disabled");
  }
  assert.equal((await sql("SELECT calls FROM @clerk_budget")).rows[0].calls, 0);
});
for (const [fault, failure, attempts] of [
  ["invalid-output", "invalid_output", 1],
  ["provider-error", "provider_error", 2],
  ["timeout", "timeout_uncertain", 1],
] as const)
  test(`${fault} remains visible without changing the completed application`, async () => {
    const { app, owner, explanation } = await prepare(fault);
    if (attempts === 2) await assert.rejects(service().generate(explanation));
    await service().generate(explanation);
    const saved = await clerks.attribute(explanation.id, "original", {
      experimentName: "clerk-v1",
      variant: "plain-v1",
    });
    assert.equal(saved.failure, failure);
    assert.equal((await sql("SELECT * FROM @clerk_attempts")).rowCount, attempts);
    assert.deepEqual(await api().snapshot(owner, app.id), app);
    const scores = (await sql("SELECT * FROM @clerk_scores")).rows;
    assert.equal(scores.length, fault === "invalid-output" ? 1 : 0);
  });
test("transient error recovers within two attempts and persisted successful output does not call again", async () => {
  const { explanation } = await prepare("transient");
  await assert.rejects(service().generate(explanation));
  await service().generate(explanation);
  await service().generate(explanation);
  assert.equal((await clerks.load(explanation.id)).status, "ready");
  assert.equal((await sql("SELECT calls FROM @clerk_budget")).rows[0].calls, 2);
});

test("exhausted attribution stays visible without replacing successful output; late recovery clears only the failure marker", async () => {
  const { explanation } = await prepare();
  await service().generate(explanation);
  await clerks.workflowFailed(explanation.applicationId, "other");
  assert.equal((await clerks.load(explanation.id)).attributionFailed, false);
  await clerks.workflowFailed(explanation.applicationId, "original");
  const failed = await clerks.load(explanation.id);
  assert.equal(failed.status, "ready");
  assert.equal(failed.attributionFailed, true);
  assert.ok(failed.output);
  await clerks.attribute(explanation.id, "original", {
    experimentName: "clerk-v1",
    variant: explanation.variant,
  });
  assert.equal((await clerks.load(explanation.id)).attributionFailed, false);
  const scores = (await sql("SELECT id FROM @clerk_scores")).rows;
  assert.ok(scores[0]);
  await clerks.scoreFailed(scores[0].id, explanation.applicationId);
  assert.ok(
    (await sql("SELECT failed_at FROM @clerk_scores WHERE id=$1", [scores[0].id])).rows[0]
      .failed_at,
  );
  await clerks.acknowledge(scores[0].id);
  await clerks.scoreFailed(scores[0].id, explanation.applicationId);
  assert.equal(
    (await sql("SELECT failed_at FROM @clerk_scores WHERE id=$1", [scores[0].id])).rows[0]
      .failed_at,
    null,
  );
});

test("deadline sweep exposes abandoned attribution and incomplete score delivery", async () => {
  const { app } = await complete();
  const id = randomUUID();
  await sql(
    `INSERT INTO @clerk_explanations(id,application_id,original_run_id,variant,experiment_version,mode,facts,fixture,status,output,created_at,deadline_at)
    VALUES($1,$2,'original','plain-v1','clerk-v1','fixture',$3,'none','ready',$4,clock_timestamp()-interval '2 minutes',clock_timestamp()-interval '1 minute')`,
    [
      id,
      app.id,
      { status: "completed", departments: ["records", "legal", "compliance"], reportCount: 3 },
      { text: "Completed" },
    ],
  );
  await sql(
    "INSERT INTO @clerk_scores(id,explanation_id,metric,value,created_at) VALUES($1,$2,'concise',1,clock_timestamp()-interval '2 minutes')",
    [randomUUID(), id],
  );
  await clerks.expire();
  const saved = await clerks.load(id);
  assert.equal(saved.status, "ready");
  assert.equal(saved.attributionFailed, true);
  assert.ok((await sql("SELECT failed_at FROM @clerk_scores")).rows[0].failed_at);
});

test("workflow failure closes reserved attempts as uncertain and preserves their consumed budget", async () => {
  const { explanation } = await prepare();
  const claim = await clerks.claim(explanation.id, "original", "fixture", 0);
  assert.equal(claim.state, "started");
  await clerks.workflowFailed(explanation.applicationId, "original");
  assert.equal(
    (await sql("SELECT status FROM @clerk_attempts")).rows[0].status,
    "timeout_uncertain",
  );
  assert.equal((await sql("SELECT calls FROM @clerk_budget")).rows[0].calls, 1);
  assert.equal((await clerks.claim(explanation.id, "original", "fixture", 0)).state, "finished");
});

test("score delivery reads only its authorized intent and original attribution", async () => {
  const { app, explanation } = await ready();
  const id = (
    await sql("SELECT id FROM @clerk_scores WHERE explanation_id=$1 LIMIT 1", [explanation.id])
  ).rows[0].id;
  const { result, statements } = await countQueries(pool, (observed) =>
    new PostgresClerks(observed, schema).score(id, app.id),
  );
  assert.equal(statements.length, 1);
  assert.equal(result.runId, explanation.originalRunId);
  assert.deepEqual(result.experiment, explanation.experimentRef);
  await assert.rejects(clerks.score(id, randomUUID()), /Missing score intent/);
  const pending = await prepare(),
    unattributed = randomUUID();
  await sql(
    "INSERT INTO @clerk_scores(id,explanation_id,metric,value) VALUES($1,$2,'schema-valid',1)",
    [unattributed, pending.explanation.id],
  );
  await assert.rejects(clerks.score(unattributed, pending.app.id), /Missing attribution/);
});
