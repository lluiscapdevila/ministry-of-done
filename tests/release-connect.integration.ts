import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { chooseScenario, openPanel } from "../scripts/browser-navigation.js";
import { LocalServices, waitFor } from "../scripts/local-services.js";

test("local native Connect completes a browser application without Serve and drains on SIGTERM", {
  timeout: 90000,
}, async () => {
  const services = new LocalServices();
  const browser = await chromium.launch();
  let started = false;
  try {
    await services.start({ mode: "desk", transport: "connect" });
    started = true;
    await waitFor("Connect readiness", async () =>
      (await fetch(`${services.appUrl}/readyz`)).ok ? true : undefined,
    );
    assert.equal((await fetch(`${services.appUrl}/api/inngest`)).status, 404);
    const page = await browser.newPage();
    await page.goto(services.appUrl);
    await chooseScenario(page, "standard");
    await page.locator("#request").click();
    await page.waitForFunction(
      () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
    );
    assert.deepEqual(await services.stopApp(), { exitCode: 0, signal: null });
    await services.restartApp();
    await waitFor("in-flight reconnect", async () =>
      (await fetch(`${services.appUrl}/readyz`)).ok ? true : undefined,
    );
    await page.reload();
    await page.waitForFunction(
      () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
    );
    await page.locator("#sign").click();
    await page.waitForFunction(
      () => !(document.getElementById("feedback") as HTMLButtonElement).disabled,
    );
    assert.equal(await page.locator("#done").isChecked(), true);
    await page.locator("#collect").click();
    assert.equal(await page.locator("#certificate").isVisible(), true);
    const before = await page.locator("#certificate-id").textContent();
    assert.deepEqual(await services.stopApp(), { exitCode: 0, signal: null });
    await services.restartApp();
    await waitFor("reconnected worker readiness", async () =>
      (await fetch(`${services.appUrl}/readyz`)).ok ? true : undefined,
    );
    await page.reload();
    await page.waitForFunction(
      () => !(document.getElementById("certificate") as HTMLElement).hidden,
    );
    assert.equal(await page.locator("#certificate-id").textContent(), before);
    await openPanel(page, "case");
    await page.screenshot({
      path: join(services.logDirectory, "p6-connect-desk.png"),
      fullPage: true,
    });
    const traces = [];
    for (const run of await services.runs())
      traces.push({ run, trace: await services.trace(run.id) });
    await writeFile(
      join(services.logDirectory, "p6-connect-traces.json"),
      JSON.stringify({ execution: "local-connect", cloudVerified: false, traces }, null, 2),
    );
  } finally {
    await browser.close();
    try {
      if (started) await services.cancelPending();
    } finally {
      await services.close();
    }
  }
});
