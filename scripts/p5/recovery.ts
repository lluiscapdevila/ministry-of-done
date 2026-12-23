import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import type { Browser, Page } from "playwright";
import type { Dossier } from "../../packages/ministry/src/ui/dossier-contracts.js";
import { openPanel, startScenario } from "../browser-navigation.js";
import type { P4Harness } from "../p4/harness.js";
import { privateViewsCleared } from "./paper.js";

async function enabled(page: Page, id: string) {
  await page.waitForFunction(
    (id) => !(document.getElementById(id) as HTMLButtonElement).disabled,
    id,
  );
}
async function selected(page: Page) {
  const id = await page.evaluate(() => localStorage.getItem("ministry.application"));
  assert.ok(id);
  return id;
}
async function visibility(page: Page, hidden: boolean) {
  // Dispatch the same browser lifecycle event while making its read-only state deterministic.
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}
function latch() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
async function freshRead(page: Page, id: string) {
  const response = page.waitForResponse((response) => response.url().endsWith(`/${id}/evidence`));
  await visibility(page, false);
  return (await (await response).json()) as Dossier;
}
async function restored(page: Page) {
  await enabled(page, "request");
  assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), null);
  assert.equal(await page.evaluate(() => localStorage.getItem("ministry.application")), null);
  assert.equal(await page.locator("#retry").isVisible(), false);
  await privateViewsCleared(page);
}

async function readRecovery(page: Page) {
  const context = page.context();
  await startScenario(page, "standard");
  await enabled(page, "sign");
  const old = await selected(page);
  await openPanel(page, "case");
  await visibility(page, true);
  await sleep(600); // Drain the single in-flight read before expiring its session.
  await context.clearCookies();
  const confirm = latch(),
    captured = latch();
  await page.route("**/api/session", async (route) => {
    if (route.request().method() === "GET") {
      captured.release();
      await confirm.promise;
    }
    await route.continue();
  });
  await visibility(page, false);
  await captured.promise;
  await privateViewsCleared(page);
  assert.equal(
    await page.locator("#request").isDisabled(),
    true,
    "Intake stays locked until the replacement cookie is confirmed",
  );
  confirm.release();
  await restored(page);
  await page.unroute("**/api/session");
  assert.equal((await context.request.get(`/api/applications/${old}/evidence`)).status(), 404);
  await startScenario(page, "standard");
  await enabled(page, "sign");
  const current = await selected(page);
  assert.notEqual(current, old);
  return current;
}

async function mutationRecovery(page: Page, id: string) {
  await visibility(page, true);
  await sleep(600);
  await page.context().clearCookies();
  let signatures = 0;
  page.on("request", (request) => {
    if (request.url().endsWith(`/${id}/signature`)) signatures++;
  });
  await page.locator("#sign").click();
  await restored(page);
  await visibility(page, false);
  assert.equal(signatures, 1, "A command from the old identity is never replayed automatically");
  assert.equal(
    (await page.context().request.get(`/api/applications/${id}/evidence`)).status(),
    404,
  );
  await startScenario(page, "standard");
  await enabled(page, "sign");
  await page.locator("#sign").click();
  await page.waitForFunction(() => (document.getElementById("done") as HTMLInputElement).checked);
}

async function failedRecovery(page: Page) {
  // A 401 during the initial saved-file read must not be overridden by startup's ready flag.
  let posts = 0;
  await page.route("**/api/session", async (route) => {
    if (route.request().method() === "POST" && ++posts > 1)
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
    else await route.continue();
  });
  await page.route("**/evidence", (route) => route.fulfill({ status: 401, json: {} }), {
    times: 1,
  });
  await page.reload();
  await page.waitForFunction(() =>
    document.getElementById("notice")?.textContent?.includes("could not be restored"),
  );
  assert.equal(await page.locator("#request").isDisabled(), true);
  await privateViewsCleared(page);
  await sleep(1100);
  assert.equal(posts, 2, "Failed recovery does not create an unbounded session-admission loop");
  await page.unroute("**/api/session");
  await page.reload();
  await restored(page);

  // Successful creation alone is insufficient if the browser cannot authenticate the cookie.
  await page.context().clearCookies();
  await page.route("**/api/session", async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ status: 401, json: {} });
    else await route.continue();
  });
  await startScenario(page, "standard");
  await page.waitForFunction(() =>
    document.getElementById("notice")?.textContent?.includes("could not be restored"),
  );
  assert.equal(await page.locator("#request").isDisabled(), true);
  assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), null);
  await page.unroute("**/api/session");
  await page.reload();
  await restored(page);
}

async function expiredRetry(page: Page) {
  await startScenario(page, "standard");
  await enabled(page, "sign");
  const id = await selected(page);
  // Persist the same retry envelope a tab closed after an uncertain withdrawal would retain.
  await page.evaluate(
    (id) =>
      localStorage.setItem(
        "ministry.pending",
        JSON.stringify({
          path: `/api/applications/${id}/withdrawal`,
          body: { commandId: crypto.randomUUID() },
        }),
      ),
    id,
  );
  let replays = 0;
  page.on("request", (request) => {
    if (request.url().endsWith(`/${id}/withdrawal`)) replays++;
  });
  await page.context().clearCookies();
  await page.reload();
  await restored(page);
  assert.equal(replays, 0, "Reload under a new identity discards the old command envelope");
}

export async function recovery(browser: Browser, h: P4Harness) {
  const context = await browser.newContext({ baseURL: h.services.appUrl });
  try {
    const page = await context.newPage(),
      errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let sessions = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/session") && request.method() === "POST") sessions++;
    });
    await page.goto(h.services.appUrl);
    await enabled(page, "request");
    const id = await readRecovery(page);
    assert.equal(sessions, 2, "Exactly one replacement session after a read loses authentication");
    await mutationRecovery(page, id);
    assert.equal(
      sessions,
      3,
      "Exactly one replacement session after a mutation loses authentication",
    );
    await failedRecovery(page);
    await expiredRetry(page);
    assert.deepEqual(errors, []);
    return {
      readRecovery: true,
      mutationRecovery: true,
      newFileCompleted: true,
      oldIdentityIsolated: true,
      confirmationRequired: true,
      failedRecoveryLocked: true,
    };
  } finally {
    await context.close();
  }
}

async function singleFlight(page: Page, id: string) {
  let reads = 0;
  const held = latch(),
    captured = latch();
  await page.route(`**/${id}/evidence`, async (route) => {
    reads++;
    if (reads === 1) {
      captured.release();
      await held.promise;
    }
    await route.continue();
  });
  await visibility(page, false);
  await captured.promise;
  for (let n = 0; n < 4; n++) await visibility(page, false);
  await sleep(600);
  assert.equal(reads, 1, "Repeated wake requests do not overlap an in-flight read");
  const followup = page.waitForResponse((response) => response.url().endsWith(`/${id}/evidence`));
  held.release();
  await followup;
  await page.waitForFunction(() => document.getElementById("status")?.textContent === "completed");
  await sleep(300);
  assert.equal(reads, 2, "Wake requests coalesce into exactly one fresh follow-up");
  await page.unroute(`**/${id}/evidence`);
}

export async function polling(browser: Browser, h: P4Harness) {
  const context = await browser.newContext({ baseURL: h.services.appUrl });
  try {
    const page = await context.newPage(),
      errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let reads = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/evidence")) reads++;
    });
    await page.goto(h.services.appUrl);
    await enabled(page, "request");
    await startScenario(page, "standard");
    await enabled(page, "sign");
    await page.locator("#sign").click();
    await page.waitForFunction(() =>
      document.getElementById("clerk-evidence")?.textContent?.includes("2 score acknowledgements"),
    );
    const id = await selected(page);
    await h.waitFor("settled delivery evidence", async () => {
      const view = await freshRead(page, id);
      return view.facts.pendingDeliveries === 0 ? true : undefined;
    });
    await sleep(150);
    const settledStart = reads;
    await sleep(2200);
    const settledReads = reads - settledStart;
    assert.equal(settledReads, 0, "Settled files no longer fetch a full dossier every 500ms");
    await visibility(page, true);
    const hiddenStart = reads;
    await sleep(1100);
    assert.equal(reads, hiddenStart, "Hidden documents suspend polling");
    await freshRead(page, id);
    assert.equal(reads, hiddenStart + 1, "Returning to the document immediately reconciles");
    await sleep(150);
    await singleFlight(page, id);
    const slowRead = page.waitForResponse(
      (response) => response.url().endsWith(`/${id}/evidence`),
      { timeout: 12000 },
    );
    await slowRead; // Terminal polling slows down; it must not stop completely.
    await page.route(`**/${id}/evidence`, (route) => route.fulfill({ status: 503, json: {} }), {
      times: 1,
    });
    await visibility(page, false);
    await page.waitForFunction(() =>
      document.getElementById("notice")?.textContent?.includes("reconnect"),
    );
    await freshRead(page, id);
    await page.waitForFunction(() => document.getElementById("notice")?.textContent === "");
    // Simulate another tab saving a new retry while this feedback is still in flight.
    const other = await page.evaluate(() =>
      JSON.stringify({
        path: "/api/applications",
        body: { commandId: crypto.randomUUID(), scenario: "standard" },
      }),
    );
    await page.route(
      `**/${id}/feedback`,
      async (route) => {
        await page.evaluate((value) => localStorage.setItem("ministry.pending", value), other);
        await route.continue();
      },
      { times: 1 },
    );
    await openPanel(page, "case");
    await page.locator("#clarity").selectOption("5");
    const next = page.waitForResponse((response) => response.url().endsWith(`/${id}/evidence`), {
      timeout: 2000,
    });
    await page.locator("#feedback").click();
    await next;
    await page.waitForFunction(
      () =>
        document
          .getElementById("clerk-evidence")
          ?.textContent?.includes("3 score acknowledgements"),
      undefined,
      { timeout: 5000 },
    );
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), other);
    assert.deepEqual(errors, []);
    return {
      settledReads,
      observationMs: 2200,
      hiddenPolling: false,
      visibleWake: true,
      serializedReads: true,
      mutationWake: true,
      feedbackScores: 3,
    };
  } finally {
    await context.close();
  }
}
