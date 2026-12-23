import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { openPanel, startScenario } from "../browser-navigation.js";
import type { P3Harness } from "./harness.js";

export async function browserScenario(h: P3Harness) {
  const browser = await h.browser();
  try {
    const context = await browser.newContext({ baseURL: h.services.appUrl });
    const page = await context.newPage();
    await page.goto(h.services.appUrl);
    await openPanel(page, "cases");
    await page.locator("#scenario").selectOption("legal-rejection");
    await page.locator("#start-case").click();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.waitForFunction(() => document.getElementById("status")?.textContent === "rejected");
    assert.equal(await page.locator("#done").isChecked(), false);
    // A rejection cannot silently pin the next application to the same policy.
    for (const dismiss of ["restart", "Escape", "Close"]) {
      if (dismiss !== "restart") {
        await openPanel(page, "cases");
        await page.locator("#scenario").selectOption("legal-rejection");
        if (dismiss === "Escape") await page.keyboard.press("Escape");
        else await page.locator("#cases-dialog [data-close]").click();
      }
      const posted = page.waitForRequest("**/api/applications");
      await page.route(
        "**/api/applications",
        (route) => route.fulfill({ status: 429, json: { error: "limit_exhausted" } }),
        { times: 1 },
      );
      await page.locator("#request").click();
      assert.equal((await posted).postDataJSON().scenario, "ministry-journey-v1");
      await page.waitForSelector("#request:enabled");
      assert.equal(await page.locator("#scenario").inputValue(), "ministry-journey-v1");
    }
    await startScenario(page, "standard");
    await page.waitForFunction(
      () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
    );
    const id = await page.evaluate(() => localStorage.getItem("ministry.application"));
    assert.ok(id);
    await openPanel(page, "case");
    await page.locator("#inquire").click();
    await h.waitFor("browser inquiry answered", async () =>
      (await h.ledger().evidence(id)).replies.length === 1 ? true : undefined,
    );
    await page.reload();
    await page.locator("#sign").click();
    await page.waitForFunction(() => (document.getElementById("done") as HTMLInputElement).checked);
    const evidence = await context.request.get(`/api/applications/${id}/evidence`);
    assert.equal(evidence.status(), 200);
    const text = await evidence.text();
    for (const secret of ["sessionId", "sessionKey", "credential", "digest"])
      assert.equal(text.includes(secret), false);
    const stranger = await h.visitor();
    assert.equal(
      (await stranger.http(`/api/applications/${id}/inquiries`, { commandId: randomUUID() }))
        .status,
      404,
    );
    assert.equal((await stranger.http(`/api/applications/${id}/evidence`)).status, 404);
    assert.equal(
      (
        await context.request.post("/api/applications", {
          headers: { origin: h.services.appUrl },
          data: { commandId: randomUUID(), scenario: "standard", consultantFailures: 999 },
        })
      ).status(),
      400,
    );
    await page.screenshot({ path: join(h.services.logDirectory, "p3-desk.png"), fullPage: true });
  } finally {
    await browser.close();
  }
}
