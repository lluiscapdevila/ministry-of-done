import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { createCommands } from "../packages/ministry/src/adapters/commands.js";
import { Outbox } from "../packages/ministry/src/adapters/postgres/outbox.js";
import { PostgresMinistryStore } from "../packages/ministry/src/adapters/postgres/store.js";
import {
  type DeskResult,
  type DeskSnapshot,
  standardDeskScenario,
} from "../packages/ministry/src/ui/contracts.js";
import { chooseScenario } from "../scripts/browser-navigation.js";
import { armHook, readyHook } from "../scripts/hook-files.js";
import { LocalServices, waitFor } from "../scripts/local-services.js";

const services = new LocalServices();
const schema = services.deskSchema;
const limit = { timeout: standardDeskScenario.deadlineMs };
let pool: Pool;
let browser: Browser;
const sql = (query: string, values: unknown[] = []) =>
  pool.query(query.replaceAll("@", `"${schema}".`), values);
async function visitor() {
  const context = await browser.newContext({ baseURL: services.appUrl });
  const page = await context.newPage();
  await page.goto(services.appUrl);
  await page.waitForFunction(
    () => !(document.getElementById("request") as HTMLButtonElement).disabled,
  );
  await chooseScenario(page, "standard");
  return { context, page };
}
async function post(context: BrowserContext, path: string, body: unknown) {
  return context.request.post(path, { data: body, headers: { origin: services.appUrl } });
}
async function request(context: BrowserContext) {
  const response = await post(context, "/api/applications", {
    commandId: randomUUID(),
    scenario: standardDeskScenario.id,
  });
  assert.equal(response.status(), 202, await response.text());
  return ((await response.json()) as DeskResult).application;
}
async function status(context: BrowserContext, id: string, expected: string) {
  return waitFor(
    `application reaches ${expected}`,
    async () => {
      const response = await context.request.get(`/api/applications/${id}`);
      assert.equal(response.status(), 200);
      const snapshot = (await response.json()) as DeskSnapshot;
      return snapshot.status === expected ? snapshot : undefined;
    },
    40000,
  );
}
async function sign(context: BrowserContext, id: string) {
  const result = await post(context, `/api/applications/${id}/signature`, {
    commandId: randomUUID(),
  });
  assert.equal(result.status(), 200, await result.text());
  return ((await result.json()) as DeskResult).application;
}
async function counts(id: string) {
  return (
    await sql(
      `SELECT
    (SELECT count(*)::int FROM @department_reports WHERE application_id=$1) AS reports,
    (SELECT count(*)::int FROM @audit_entries WHERE application_id=$1 AND kind='completed') AS completions,
    (SELECT count(*)::int FROM @audit_entries WHERE application_id=$1 AND kind='requested') AS requests`,
      [id],
    )
  ).rows[0];
}
const arm = (name: string) => armHook(services.logDirectory, name);
const ready = (name: string) =>
  readyHook<{ applicationId?: string; id?: string }>(services.logDirectory, name);
async function selected(page: Page) {
  return waitFor(
    "selected application",
    async () =>
      (await page.evaluate(() => localStorage.getItem("ministry.application"))) ?? undefined,
  );
}
before(async () => {
  await services.start({ mode: "desk", testHooks: true, workflowVersion: "v1" });
  pool = new Pool({ connectionString: services.databaseUrl, max: 4 });
  browser = await chromium.launch();
});
after(async () => {
  try {
    if (pool && browser) {
      const runs = await waitFor(
        "all desk runs terminal",
        async () => {
          const values = await services.runs();
          return values.every((run) =>
            ["COMPLETED", "CANCELLED", "FAILED"].includes(run.status.toUpperCase()),
          )
            ? values
            : undefined;
        },
        15000,
      );
      assert.equal(
        runs.filter(
          (run) =>
            run.function.slug.endsWith("application-v1") && run.status.toUpperCase() === "FAILED",
        ).length,
        1,
      );
      await writeFile(
        join(services.logDirectory, "desk-evidence.json"),
        JSON.stringify(
          {
            scenarioVersion: standardDeskScenario.version,
            runs: await Promise.all(
              runs.map(async (run) => ({ ...run, trace: await services.trace(run.id) })),
            ),
            applications: (
              await sql("SELECT id,status,version FROM @applications ORDER BY created_at")
            ).rows,
          },
          null,
          2,
        ),
      );
    }
  } finally {
    try {
      if (services.inngestUrl) await services.cancelPending();
    } finally {
      await browser?.close();
      await pool?.end();
      await services.close();
    }
  }
});

test(
  "real browser completes the standard scenario and reloads canonical stored state",
  limit,
  async () => {
    const { context, page } = await visitor();
    try {
      const cookies = await context.cookies();
      const cookie = cookies.find((item) => item.name === "__Host-ministry");
      assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Strict");
      assert.equal(await page.evaluate(() => document.cookie), "");
      await page.locator("#request").click();
      const id = await selected(page);
      await page.locator("#sign").waitFor({ state: "visible" });
      await page.waitForFunction(
        () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
      );
      await page.reload();
      await page.waitForFunction(
        () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
      );
      await page.locator("#sign").click();
      await page.waitForFunction(
        () => (document.getElementById("done") as HTMLInputElement).checked,
      );
      await page.reload();
      await page.waitForFunction(
        () => (document.getElementById("done") as HTMLInputElement).checked,
      );
      assert.equal(await selected(page), id);
      const snapshot = await status(context, id, standardDeskScenario.expected.status);
      assert.equal("sessionId" in snapshot, false);
      assert.deepEqual(await counts(id), {
        reports: standardDeskScenario.expected.reports,
        completions: standardDeskScenario.expected.completions,
        requests: 1,
      });
      await page.screenshot({
        path: join(services.logDirectory, "completed-desk.png"),
        fullPage: true,
      });
    } finally {
      await context.close();
    }
  },
);
test(
  "worker crash after committed assessment resumes without repeating the business effect",
  limit,
  async () => {
    const { context, page } = await visitor();
    try {
      await arm("after-assessment");
      await page.locator("#request").click();
      const hook = await ready("after-assessment");
      const id = hook.applicationId;
      assert.ok(id);
      assert.equal((await counts(id)).reports, 1);
      await services.stopApp(true);
      await services.restartApp(); // The same PostgreSQL and Inngest processes remain alive.
      await page.reload();
      await status(context, id, "awaiting_signature");
      await sign(context, id);
      await status(context, id, "completed");
      assert.deepEqual(await counts(id), { reports: 3, completions: 1, requests: 1 });
      assert.equal(
        (
          await sql(
            "SELECT count(*)::int AS n FROM @effect_receipts WHERE application_id=$1 AND effect_name='assess-records'",
            [id],
          )
        ).rows[0].n,
        1,
      );
    } finally {
      await context.close();
    }
  },
);
test(
  "signature accepted before listener registration still completes from authoritative state",
  limit,
  async () => {
    const { context } = await visitor();
    try {
      await arm("before-signature-wait");
      const app = await request(context);
      await ready("before-signature-wait");
      await sign(context, app.id);
      await waitFor(
        "signature accepted before wait registration",
        async () =>
          (
            await sql(
              "SELECT id FROM @outbox WHERE application_id=$1 AND topic='ministry/application.signed' AND status='sent'",
              [app.id],
            )
          ).rows[0],
      );
      await writeFile(join(services.logDirectory, "before-signature-wait.release"), "release");
      await status(context, app.id, "completed");
      const waits = (await readFile(join(services.logDirectory, "waits.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { applicationId: string; matched: boolean });
      assert.ok(waits.some((wait) => wait.applicationId === app.id));
      assert.equal((await counts(app.id)).completions, 1);
    } finally {
      await context.close();
    }
  },
);
test(
  "real event acceptance followed by lost relay acknowledgement redelivers the original ID",
  limit,
  async () => {
    const { context } = await visitor();
    try {
      await arm("lose-publication-ack");
      const app = await request(context);
      const hook = await ready("lose-publication-ack");
      await waitFor("original outbox message acknowledged on retry", async () => {
        const row = (await sql("SELECT id,attempts,status FROM @outbox WHERE id=$1", [hook.id]))
          .rows[0];
        return row?.status === "sent" && row.attempts === 2 ? row : undefined;
      });
      await status(context, app.id, "awaiting_signature");
      await sign(context, app.id);
      await status(context, app.id, "completed");
      assert.deepEqual(await counts(app.id), { reports: 3, completions: 1, requests: 1 });
      assert.deepEqual(
        (
          await sql("SELECT outcome FROM @outbox_attempts WHERE message_id=$1 ORDER BY attempt", [
            hook.id,
          ])
        ).rows.map((row) => row.outcome),
        ["unconfirmed", "accepted"],
      );
    } finally {
      await context.close();
    }
  },
);
test(
  "withdrawal during reflection cancels the real run and can never complete",
  limit,
  async () => {
    const { context } = await visitor();
    try {
      const previous = new Set((await services.runs()).map((run) => run.id));
      const app = await request(context);
      await status(context, app.id, "awaiting_signature");
      const run = await waitFor("application run", async () =>
        (await services.runs()).find(
          (item) => !previous.has(item.id) && item.function.slug.endsWith("application-v1"),
        ),
      );
      await waitFor("registered signature listener", async () =>
        (await services.trace(run.id)).childrenSpans.find(
          (span) => span.stepOp === "WAIT_FOR_EVENT" && span.status === "WAITING",
        ),
      );
      const reflected = await sign(context, app.id);
      assert.ok(reflected.reflectionDueAt && reflected.reflectionDueAt > Date.now());
      const sleeping = await waitFor("native reflection sleep", async () =>
        (await services.trace(run.id)).childrenSpans.find(
          (span) => span.stepOp === "SLEEP" && span.status === "WAITING",
        ),
      );
      assert.equal(sleeping.name, "wait-for-reflection-deadline-0");
      await writeFile(
        join(services.logDirectory, "reflection-sleep.json"),
        JSON.stringify({ runId: run.id, span: sleeping }),
      );
      const withdrawn = await post(context, `/api/applications/${app.id}/withdrawal`, {
        commandId: randomUUID(),
      });
      assert.equal(withdrawn.status(), 200);
      await waitFor("native cancellation", async () =>
        (await services.runs()).find(
          (run) => !previous.has(run.id) && run.status.toUpperCase() === "CANCELLED",
        ),
      );
      await status(context, app.id, "withdrawn");
      assert.equal((await counts(app.id)).completions, 0);
    } finally {
      await context.close();
    }
  },
);
test(
  "lost browser response survives reload and retries the same durable command",
  limit,
  async () => {
    const { context, page } = await visitor();
    try {
      let committedId = "";
      let responseLost = false;
      await page.route(
        "**/api/applications",
        async (route) => {
          const response = await route.fetch();
          committedId = ((await response.json()) as DeskResult).application.id;
          await route.abort("failed");
          responseLost = true;
        },
        { times: 1 },
      );
      await page.locator("#request").click();
      await waitFor("response lost after durable acceptance", async () =>
        responseLost ? true : undefined,
      );
      await page.waitForFunction(() =>
        document.getElementById("notice")?.textContent?.includes("could not be confirmed"),
      );
      // Exhaust shared new-command admission after the request committed but before its retry.
      await sql("UPDATE @request_budgets SET used=600 WHERE scope='mutations'");
      const original = await page.evaluate(() => localStorage.getItem("ministry.pending"));
      assert.ok(original);
      await page.reload();
      await page.waitForFunction(
        () => !(document.getElementById("retry") as HTMLButtonElement).disabled,
      );
      assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), original);
      await page.locator("#retry").click();
      await waitFor("retry selected original application", async () =>
        (await page.evaluate(() => localStorage.getItem("ministry.application"))) === committedId
          ? true
          : undefined,
      );
      assert.equal(
        (await sql("SELECT used FROM @request_budgets WHERE scope='mutations'")).rows[0].used,
        600,
      );
      await sql("UPDATE @request_budgets SET used=1 WHERE scope='mutations'");
      await status(context, committedId, "awaiting_signature");
      await sign(context, committedId);
      await status(context, committedId, "completed");
      assert.deepEqual(await counts(committedId), { reports: 3, completions: 1, requests: 1 });
    } finally {
      await sql("UPDATE @request_budgets SET used=1 WHERE scope='mutations'");
      await context.close();
    }
  },
);
test(
  "HTTP boundary enforces ownership, origin, private DTOs, strict bodies and absent worker routes",
  limit,
  async () => {
    const first = await visitor();
    const second = await visitor();
    try {
      const app = await request(first.context);
      assert.equal((await second.context.request.get(`/api/applications/${app.id}`)).status(), 404);
      assert.equal(
        (
          await post(second.context, `/api/applications/${app.id}/signature`, {
            commandId: randomUUID(),
          })
        ).status(),
        404,
      );
      assert.equal((await fetch(`${services.appUrl}/api/applications/${app.id}`)).status, 401);
      const missingOrigin = await first.context.request.post("/api/applications", {
        data: { commandId: randomUUID(), scenario: "standard" },
      });
      assert.equal(missingOrigin.status(), 403);
      assert.equal(
        (
          await first.context.request.post("/api/applications", {
            headers: { origin: "https://attacker.invalid" },
            data: {},
          })
        ).status(),
        403,
      );
      assert.equal(
        (
          await post(first.context, "/api/applications", {
            commandId: randomUUID(),
            scenario: "standard",
            sessionId: randomUUID(),
          })
        ).status(),
        400,
      );
      assert.equal(
        (
          await post(first.context, "/api/applications", {
            commandId: randomUUID(),
            scenario: "fault",
          })
        ).status(),
        400,
      );
      assert.equal(
        (await post(first.context, "/api/applications", { text: "x".repeat(9000) })).status(),
        413,
      );
      assert.equal(
        (
          await post(first.context, `/api/applications/${app.id}/complete`, {
            commandId: randomUUID(),
          })
        ).status(),
        404,
      );
      assert.equal((await post(first.context, "/api/inngest", {})).status(), 403);
      const evidence = await first.context.request.get(`/api/applications/${app.id}/evidence`);
      assert.equal(evidence.headers()["cache-control"], "no-store");
      assert.equal((await evidence.text()).includes("sessionId"), false);
      await post(first.context, `/api/applications/${app.id}/withdrawal`, {
        commandId: randomUUID(),
      });
    } finally {
      await first.context.close();
      await second.context.close();
    }
  },
);
test("exhausted real SDK retries record one guarded workflow failure", limit, async () => {
  const { context } = await visitor();
  try {
    await arm("fail-assessment");
    const app = await request(context);
    await status(context, app.id, "failed");
    const attempts = (
      await readFile(join(services.logDirectory, "assessment-attempts.jsonl"), "utf8")
    )
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { applicationId: string });
    assert.equal(attempts.filter((item) => item.applicationId === app.id).length, 3);
    assert.equal(
      (
        await sql(
          "SELECT count(*)::int AS n FROM @audit_entries WHERE application_id=$1 AND kind='failed' AND outcome='workflow_failed'",
          [app.id],
        )
      ).rows[0].n,
      1,
    );
    assert.equal((await counts(app.id)).completions, 0);
  } finally {
    await rm(join(services.logDirectory, "fail-assessment.arm"), { force: true });
    await context.close();
  }
});

test("cancellation signals must match both workflow and policy versions", limit, async () => {
  const { context } = await visitor();
  try {
    const app = await request(context);
    await status(context, app.id, "awaiting_signature");
    const signal = {
      applicationId: app.id,
      workflowVersion: "v1",
      policyVersion: "v1",
      receiptId: randomUUID(),
    };
    await services.send("ministry/application.withdrawn", { ...signal, workflowVersion: "v2" });
    await services.send("ministry/application.withdrawn", { ...signal, policyVersion: "v2" });
    await sign(context, app.id);
    await status(context, app.id, "completed");
    assert.equal((await counts(app.id)).completions, 1);
  } finally {
    await context.close();
  }
});

test(
  "a persisted early completion rejection cannot poison a later deadline observation",
  limit,
  async () => {
    const { context } = await visitor();
    try {
      const app = await request(context);
      await status(context, app.id, "awaiting_signature");
      await sign(context, app.id);
      const commands = createCommands(new PostgresMinistryStore(pool, schema));
      const early = await commands.perform(
        { applicationId: app.id, workflowVersion: "v1", effectName: "complete-application-0" },
        { kind: "complete" },
      );
      assert.equal(early.receipt.outcome, "not_due");
      await status(context, app.id, "completed");
      assert.equal((await counts(app.id)).completions, 1);
      assert.equal(
        (
          await commands.perform(
            { applicationId: app.id, workflowVersion: "v1", effectName: "complete-application-0" },
            { kind: "complete" },
          )
        ).receipt.id,
        early.receipt.id,
      );
      const effects = (
        await sql(
          "SELECT effect_name,receipt->>'outcome' AS outcome FROM @effect_receipts WHERE application_id=$1 AND effect_name LIKE 'complete-application-%' ORDER BY effect_name",
          [app.id],
        )
      ).rows;
      assert.equal(effects[0].outcome, "not_due");
      assert.ok(effects.some((effect) => effect.outcome === "accepted"));
    } finally {
      await context.close();
    }
  },
);

test(
  "a stored signature with an unavailable wake-up transport is recovered by the next timeout",
  limit,
  async () => {
    const { context } = await visitor();
    let id: string | undefined;
    try {
      await arm("before-signature-wait");
      const app = await request(context);
      id = app.id;
      await ready("before-signature-wait");
      await writeFile(join(services.logDirectory, "lose-signature-signal.arm"), app.id);
      await sign(context, app.id);
      await waitFor(
        "failed signature publication",
        async () =>
          (
            await sql(
              "SELECT id FROM @outbox WHERE application_id=$1 AND topic='ministry/application.signed' AND attempts>0 AND status IN('pending','blocked')",
              [app.id],
            )
          ).rows[0],
      );
      await writeFile(join(services.logDirectory, "before-signature-wait.release"), "release");
      await status(context, app.id, "completed");
      assert.equal(
        (
          await sql(
            "SELECT count(*)::int AS n FROM @outbox WHERE application_id=$1 AND topic='ministry/application.signed' AND status='sent'",
            [app.id],
          )
        ).rows[0].n,
        0,
      );
      const waits = (await readFile(join(services.logDirectory, "waits.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { applicationId: string; matched: boolean });
      assert.ok(waits.some((wait) => wait.applicationId === app.id && !wait.matched));
      assert.equal((await counts(app.id)).completions, 1);
    } finally {
      await rm(join(services.logDirectory, "lose-signature-signal.arm"), { force: true });
      await writeFile(join(services.logDirectory, "before-signature-wait.release"), "release");
      if (id) {
        const messages = (
          await sql("SELECT id FROM @outbox WHERE application_id=$1 AND status='blocked'", [id])
        ).rows;
        for (const row of messages) await new Outbox(pool, schema).redrive(row.id);
      }
      await context.close();
    }
  },
);
