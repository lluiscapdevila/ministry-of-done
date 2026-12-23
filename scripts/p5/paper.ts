import assert from "node:assert/strict";
import type { Page } from "playwright";
import { closePanel } from "../browser-navigation.js";

export async function paperStage(page: Page, stage: string, action: string) {
  assert.equal(await page.locator("#application-paper").getAttribute("data-stage"), stage);
  assert.equal(await page.locator(".primary-action:visible").count(), 1);
  assert.equal(await page.locator(`#${action}`).isVisible(), true);
  assert.equal(await page.locator("#primitive-board").isVisible(), false);
  assert.equal(await page.locator("dialog[open]").count(), 0);
}

export async function arrivalNavigation(page: Page) {
  await paperStage(page, "arrival", "request");
  await page.locator("#menu-toggle").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#menu-toggle").getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#menu-toggle").getAttribute("aria-expanded"), "false");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "open-cases");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#cases-dialog").isVisible(), true);
  assert.equal(await page.locator("#scenario option").count(), 6);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "scenario");
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(
        () =>
          document.activeElement === document.body ||
          document.activeElement?.closest("dialog")?.id === "cases-dialog",
      ),
      true,
      "Native dialog keeps background controls inert; browser chrome may receive focus",
    );
  }
  await closePanel(page);
}

export async function privateViewsCleared(page: Page) {
  assert.equal(await page.locator("dialog[open]").count(), 0);
  for (const id of ["tick-cost", "certificate-cost", "receipt-detail"])
    assert.equal(await page.locator(`#${id}`).textContent(), "");
  assert.equal(
    await page.locator('#workflow-button.complete, #proof-lights [data-proof="Exercised"]').count(),
    0,
  );
  assert.equal(await page.locator("#workflow-runs").textContent(), "—");
  assert.equal(await page.locator("#workflow-ticks").textContent(), "0");
  assert.equal(await page.locator("#room-stage").textContent(), "");
  assert.equal(await page.locator("#certificate-id").textContent(), "");
  assert.equal(await page.locator("#timeline li").count(), 0);
  assert.equal(await page.locator("#primitives li").count(), 0);
}
