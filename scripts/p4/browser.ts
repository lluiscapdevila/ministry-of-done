import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { chooseScenario, openPanel } from "../browser-navigation.js";
import type { P4Harness } from "./harness.js";
export async function browserScenario(h: P4Harness) {
  const browser = await h.browser();
  try {
    const context = await browser.newContext({ baseURL: h.services.appUrl }),
      page = await context.newPage();
    await page.goto(h.services.appUrl);
    await chooseScenario(page, "standard");
    await page.locator("#request").click();
    await page.waitForFunction(
      () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
    );
    const id = await page.evaluate(() => localStorage.getItem("ministry.application"));
    assert.ok(id);
    await h.settings(id, "unsafe-text", "plain-v1");
    await page.locator("#sign").click();
    await page.waitForFunction(
      () => !(document.getElementById("feedback") as HTMLButtonElement).disabled,
    );
    assert.ok((await page.locator("#clerk-text").textContent())?.includes("<img"));
    assert.equal(await page.locator("#clerk-text img").count(), 0);
    assert.ok(
      (await page.locator("#clerk-evidence").textContent())?.includes("No clarity feedback yet"),
    );
    const explanation = await h.explained(id);
    const stranger = await h.visitor();
    assert.equal((await stranger.http(`/api/applications/${id}/clerk`)).status, 404);
    assert.equal(
      (
        await stranger.http(`/api/applications/${id}/feedback`, {
          commandId: randomUUID(),
          explanationId: explanation.id,
          rating: 5,
        })
      ).status,
      404,
    );
    const forged = await context.request.post(`/api/applications/${id}/feedback`, {
      headers: { origin: h.services.appUrl },
      data: { commandId: randomUUID(), explanationId: explanation.id, rating: 5, runId: "forged" },
    });
    assert.equal(forged.status(), 400);
    let lost = false;
    await page.route(`**/api/applications/${id}/feedback`, async (route) => {
      if (!lost) {
        lost = true;
        await route.fetch();
        await route.abort("failed");
      } else await route.continue();
    });
    await openPanel(page, "case");
    await page.locator("#clarity").selectOption("5");
    await page.locator("#feedback").click();
    await page.waitForFunction(() =>
      document.getElementById("notice")?.textContent?.includes("same command ID"),
    );
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.equal(await page.locator("#retry").isVisible(), true);
    const pending = await page.evaluate(() => localStorage.getItem("ministry.pending"));
    assert.ok(pending);
    await page.reload();
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), pending);
    await page.locator("#retry").click();
    await page.waitForFunction(() => !localStorage.getItem("ministry.pending"));
    await page.waitForFunction(() =>
      document.getElementById("clerk-evidence")?.textContent?.includes("Clarity: 5/5"),
    );
    assert.equal(await page.locator("#done").isChecked(), true);
    assert.equal(await page.locator("#clarity").inputValue(), "5");
    assert.equal(
      (await h.sql("SELECT * FROM @clerk_feedback WHERE explanation_id=$1", [explanation.id]))
        .rowCount,
      1,
    );
    await h.scored(id, 3);
    await page.waitForFunction(() =>
      document
        .getElementById("clerk-evidence")
        ?.textContent?.includes("3 local score acknowledgements"),
    );
    await openPanel(page, "case");
    await page.screenshot({ path: join(h.services.logDirectory, "p4-desk.png"), fullPage: true });
    return { plainText: true, feedbackReceipts: 1, mode: "fixture" };
  } finally {
    await browser.close();
  }
}
