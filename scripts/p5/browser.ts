import assert from "node:assert/strict";
import { join } from "node:path";
import type { Browser, Page } from "playwright";
import type { DeskScenario } from "../../packages/ministry/src/testing/desk-scenarios.js";
import type { Dossier } from "../../packages/ministry/src/ui/dossier-contracts.js";
import { chooseScenario, closePanel, openPanel } from "../browser-navigation.js";
import type { P4Harness } from "../p4/harness.js";
import { exploreOffice, gameState } from "./game.js";
import { arrivalNavigation, paperStage, privateViewsCleared } from "./paper.js";

async function enabled(page: Page, id: string) {
  await page.waitForFunction(
    (id) => !(document.getElementById(id) as HTMLButtonElement).disabled,
    id,
  );
}
async function applicationId(page: Page) {
  const id = await page.evaluate(() => localStorage.getItem("ministry.application"));
  assert.ok(id);
  return id;
}
async function keyboardTo(page: Page, id: string) {
  for (let i = 0; i < 35; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((id) => document.activeElement?.id === id, id)) {
      assert.notEqual(
        await page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).outlineStyle),
        "none",
      );
      return;
    }
  }
  throw new Error(`Keyboard cannot reach ${id}`);
}
async function completed(page: Page) {
  await page.waitForFunction(() => !(document.getElementById("certificate") as HTMLElement).hidden);
  await enabled(page, "feedback");
  assert.equal(await page.locator("#done").isChecked(), true);
}
async function layout(page: Page) {
  const closeButton = page.locator("dialog[open] [data-close]");
  const close = (await closeButton.count()) ? await closeButton.boundingBox() : null;
  if (close)
    assert.ok(
      close.y >= 0 && close.y + close.height <= (page.viewportSize()?.height ?? 0),
      "Dialog close remains on screen while reading",
    );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    "No horizontal overflow",
  );
  for (const id of [
    "request",
    "sign",
    "collect",
    "retry",
    "menu-toggle",
    "withdraw",
    "print-certificate",
    "feedback",
  ]) {
    const box = await page.locator(`#${id}`).boundingBox();
    if (box) assert.ok(box.height >= 44, `${id} has a usable target`);
  }
}
async function lateReadAfterFeedback(page: Page, id: string) {
  let release = () => {},
    captured = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    captured = resolve;
  });
  await page.route(
    `**/api/applications/${id}/evidence`,
    async (route) => {
      captured();
      await held;
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "session_required" }),
      });
    },
    { times: 1 },
  );
  await ready;
  // Feedback leaves the application version unchanged. The version guard cannot reject this old failure.
  const revision = await page.locator("#application-id").textContent();
  await page.locator("#clarity").selectOption("5");
  const feedback = page.waitForResponse((response) => response.url().endsWith(`/${id}/feedback`));
  await page.locator("#feedback").click();
  assert.equal((await feedback).status(), 200);
  await page.waitForFunction(() => !localStorage.getItem("ministry.pending"));
  const late = page.waitForResponse((response) => response.url().endsWith(`/${id}/evidence`));
  release();
  await late;
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.equal(await applicationId(page), id);
  assert.equal(await page.locator("#application-id").textContent(), revision);
  assert.equal(await page.locator("#done").isChecked(), true);
  await page.waitForFunction(() =>
    document.getElementById("clerk-evidence")?.textContent?.includes("Clarity: 5/5"),
  );
}
export async function guided(browser: Browser, h: P4Harness, definition: DeskScenario) {
  const context = await browser.newContext({
    baseURL: h.services.appUrl,
    viewport: { width: 1360, height: 1000 },
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage(),
      errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(h.services.appUrl);
    await enabled(page, "request");
    await page.keyboard.press("Tab");
    assert.equal(
      await page.locator(".skip-link").evaluate((el) => el === document.activeElement),
      true,
    );
    await page.keyboard.press("Enter");
    assert.equal(
      await page.locator("#application-heading").evaluate((el) => el === document.activeElement),
      true,
    );
    await arrivalNavigation(page);
    await exploreOffice(page);
    await gameState(page, "idle");
    await page.screenshot({ path: join(h.services.logDirectory, "game-idle.png"), fullPage: true });
    await chooseScenario(page, definition.scenario);
    assert.equal(await page.locator("#scenario").inputValue(), definition.scenario);
    await keyboardTo(page, "request");
    await page.keyboard.press("Enter");
    await enabled(page, "sign");
    await gameState(page, "awaiting_signature", "approval");
    await paperStage(page, "signature", "sign");
    assert.equal(await page.locator("#paper-stamps .approved").count(), 3);
    await page.screenshot({
      path: join(h.services.logDirectory, "paper-signature.png"),
      fullPage: true,
    });
    const id = await applicationId(page);
    const notReady = await context.request.get(`/api/applications/${id}/certificate`);
    assert.equal(notReady.status(), 409);
    let releaseInitial = () => {},
      capturedInitial = () => {};
    const initialHold = new Promise<void>((resolve) => {
      releaseInitial = resolve;
    });
    const initialReady = new Promise<void>((resolve) => {
      capturedInitial = resolve;
    });
    await page.route(`**/api/applications/${id}/evidence`, async (route) => {
      const response = await route.fetch();
      capturedInitial();
      await initialHold;
      await route.fulfill({ response });
    });
    await page.reload();
    await initialReady;
    assert.equal(
      await page.locator("#request").isDisabled(),
      true,
      "Saved file must load before intake unlocks",
    );
    releaseInitial();
    await enabled(page, "sign");
    // Startup can immediately reconcile again; let every intercepted read finish before removal.
    await page.unrouteAll({ behavior: "wait" });
    assert.equal(await applicationId(page), id);
    await gameState(page, "awaiting_signature", "approval");
    await keyboardTo(page, "sign");
    await page.keyboard.press("Enter");
    await completed(page);
    await gameState(page, "completed", "clerks");
    await paperStage(page, "completion", "collect");
    await page.screenshot({
      path: join(h.services.logDirectory, "game-completed.png"),
      fullPage: true,
    });
    const certificate = await (
      await context.request.get(`/api/applications/${id}/certificate`)
    ).json();
    assert.equal(await page.locator("#certificate-id").textContent(), certificate.id);
    assert.equal(await page.locator("#reports .approved").count(), 3);
    await openPanel(page, "how");
    await keyboardTo(page, "evidence-heading");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#evidence-details").getAttribute("open"), "");
    assert.equal(await page.locator("#primitives li").count(), 12);
    assert.ok(
      (await page.locator("#evidence-section").textContent())?.includes(
        "The clerks use deterministic fixtures. Scores measure the saved explanation",
      ),
    );
    await layout(page);
    await page.screenshot({
      path: join(h.services.logDirectory, "p5-desktop.png"),
      fullPage: true,
    });
    await closePanel(page);
    await keyboardTo(page, "collect");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#certificate").isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "certificate-heading");
    await page.emulateMedia({ media: "print" });
    assert.equal(
      await page
        .locator("#certificate-heading")
        .evaluate((el) => getComputedStyle(el).outlineStyle),
      "none",
    );
    assert.equal(await page.locator("#application-form").isVisible(), false);
    assert.equal(await page.locator("#certificate").isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "certificate-heading");
    assert.equal(await page.locator("#print-certificate").isVisible(), false);
    assert.equal(await page.locator("#office-stage").isVisible(), false);
    assert.equal(await page.locator("#primitive-board").isVisible(), false);
    await page.pdf({ path: join(h.services.logDirectory, "p5-certificate.pdf"), format: "A4" });
    await page.emulateMedia({ media: "screen", reducedMotion: "reduce" });
    await closePanel(page, "collect");
    await page.setViewportSize({ width: 390, height: 844 });
    await layout(page);
    assert.equal(
      await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
      true,
    );
    assert.equal(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll("*")).some(
          (el) => getComputedStyle(el).animationName !== "none",
        ),
      ),
      false,
    );
    await page.screenshot({ path: join(h.services.logDirectory, "p5-mobile.png"), fullPage: true });
    await openPanel(page, "case");
    await layout(page);
    await lateReadAfterFeedback(page, id);
    await page.reload();
    await page.waitForFunction(() =>
      document.getElementById("clerk-evidence")?.textContent?.includes("Clarity: 5/5"),
    );
    assert.equal(await page.locator("#certificate-id").textContent(), certificate.id);
    const stranger = await h.visitor();
    for (const route of ["evidence", "certificate"])
      assert.equal((await stranger.http(`/api/applications/${id}/${route}`)).status, 404);
    await openPanel(page, "case");
    await context.clearCookies();
    await page.waitForFunction(() =>
      document.getElementById("notice")?.textContent?.includes("cannot access"),
    );
    for (const panel of ["certificate", "clerk", "timeline-section", "evidence-section"])
      assert.equal(await page.locator(`#${panel}`).isVisible(), false);
    await privateViewsCleared(page);
    assert.equal(await page.locator("#done").isChecked(), false);
    await gameState(page, "idle");
    assert.deepEqual(errors, []);
    return {
      illustratedGame: {
        rooms: 6,
        primitives: 12,
        explorationReadOnly: true,
        stateProjection: true,
      },
      paperScreens: ["arrival", "signature", "completion"],
      modalNavigation: true,
      sameVersionErrorFenced: true,
      keyboard: true,
      reducedMotion: true,
      mobileWidth: 390,
      print: true,
      reload: true,
      isolated: true,
      completionReceipts: await h.count(id, "completed"),
    };
  } finally {
    await context.close();
  }
}
export async function withdraw(browser: Browser, h: P4Harness) {
  const context = await browser.newContext({ baseURL: h.services.appUrl });
  try {
    const page = await context.newPage();
    await page.goto(h.services.appUrl);
    await enabled(page, "request");
    await page.evaluate(() =>
      localStorage.setItem(
        "ministry.pending",
        JSON.stringify({ path: "/api/inngest", body: { commandId: "forged" } }),
      ),
    );
    let forbidden = false;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/inngest")) forbidden = true;
    });
    await page.reload();
    await enabled(page, "request");
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), null);
    await page.route(
      "**/api/applications",
      (route) =>
        route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({ error: "limit_exhausted" }),
        }),
      { times: 1 },
    );
    await chooseScenario(page, "standard");
    await page.locator("#request").click();
    await page.waitForFunction(
      () => document.getElementById("notice")?.textContent === "limit_exhausted",
    );
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), null);
    await page.reload();
    await enabled(page, "request");
    assert.equal(await page.locator("#retry").isVisible(), false);
    await chooseScenario(page, "standard");
    await page.locator("#request").click();
    await enabled(page, "sign");
    const id = await applicationId(page);
    await page.locator("#sign").click();
    await page.waitForFunction(
      () => document.getElementById("status")?.textContent === "reflecting",
    );
    let release = () => {},
      captured = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      captured = resolve;
    });
    let intercepted = false;
    await page.route(`**/api/applications/${id}/evidence`, async (route) => {
      if (intercepted) {
        await route.continue();
        return;
      }
      intercepted = true;
      const response = await route.fetch();
      captured();
      await held;
      await route.fulfill({ response });
    });
    await ready;
    await page.locator("#withdraw").click();
    await page.waitForFunction(
      () => document.getElementById("status")?.textContent === "withdrawn",
    );
    release();
    await page.waitForResponse((response) => response.url().endsWith(`/${id}/evidence`));
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(await page.locator("#status").textContent(), "withdrawn");
    await gameState(page, "withdrawn", "registry");
    await page.reload();
    await page.waitForFunction(
      () => document.getElementById("status")?.textContent === "withdrawn",
    );
    assert.equal(await page.locator("#done").isChecked(), false);
    assert.equal(await page.locator("#certificate").isVisible(), false);
    assert.equal((await context.request.get(`/api/applications/${id}/certificate`)).status(), 409);
    assert.equal(await h.count(id, "completed"), 0);
    assert.equal(forbidden, false);
    return {
      withdrewDuringReflection: true,
      lateReadFenced: true,
      malformedRetryRejected: true,
      completionReceipts: 0,
    };
  } finally {
    await context.close();
  }
}
export async function concurrent(browser: Browser, h: P4Harness, definition: DeskScenario) {
  const contexts = await Promise.all(
    Array.from({ length: definition.sessions }, () =>
      browser.newContext({ baseURL: h.services.appUrl }),
    ),
  );
  try {
    const pages = await Promise.all(
      contexts.map(async (context) => {
        const page = await context.newPage();
        await page.goto(h.services.appUrl);
        await enabled(page, "request");
        return page;
      }),
    );
    const started = Date.now();
    const timings = await Promise.all(
      pages.map(async (page, index) => {
        const requestedAt = Date.now();
        await chooseScenario(page, "standard");
        await page.locator("#request").click();
        await enabled(page, "sign");
        const signatureObservedAt = Date.now();
        const approval = page.waitForResponse(
          (response) =>
            response.url().endsWith("/signature") && response.request().method() === "POST",
        );
        await page.locator("#sign").click();
        await approval;
        const approvedAt = Date.now();
        await completed(page);
        const elapsedMs = Date.now() - requestedAt,
          id = await applicationId(page);
        assert.ok(
          elapsedMs < definition.targetMs,
          `Session ${index + 1} exceeded ${definition.targetMs}ms: ${elapsedMs}`,
        );
        assert.equal(await h.count(id, "completed"), 1);
        return {
          session: index + 1,
          id,
          elapsedMs,
          approvalReactionMs: approvedAt - signatureObservedAt,
          startOffsetMs: requestedAt - started,
        };
      }),
    );
    assert.equal(new Set(timings.map((row) => row.id)).size, definition.sessions);
    for (const [index, context] of contexts.entries()) {
      const other = timings[(index + 1) % timings.length];
      assert.ok(other);
      for (const route of ["evidence", "certificate"])
        assert.equal(
          (await context.request.get(`/api/applications/${other.id}/${route}`)).status(),
          404,
        );
      const own = timings[index];
      assert.ok(own);
      const response = await context.request.get(`/api/applications/${own.id}/evidence`);
      assert.equal(response.headers()["cache-control"], "no-store");
      const view = (await response.json()) as Dossier;
      assert.equal(view.clerk?.mode, "fixture");
      assert.equal(view.certificate?.applicationId, own.id);
    }
    return {
      timings,
      maximumMs: Math.max(...timings.map((row) => row.elapsedMs)),
      targetMs: definition.targetMs,
      mode: "fixture",
      automatedApproval: true,
      cloud: "deferred",
    };
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
