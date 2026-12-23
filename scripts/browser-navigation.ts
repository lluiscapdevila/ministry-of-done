import assert from "node:assert/strict";
import type { Page } from "playwright";

export async function openPanel(page: Page, panel: "case" | "cases" | "how") {
  await page.locator("#menu-toggle").click();
  await page.locator(`#open-${panel}`).click();
  assert.equal(await page.locator(`#${panel}-dialog`).isVisible(), true);
}

export async function closePanel(page: Page, returnTo: "menu-toggle" | "collect" = "menu-toggle") {
  await page.keyboard.press("Escape");
  // The dialog loses its open attribute before the close handler restores keyboard focus.
  await page.waitForFunction(
    (id) => !document.querySelector("dialog[open]") && document.activeElement?.id === id,
    returnTo,
  );
}

export async function chooseScenario(page: Page, scenario: string) {
  await openPanel(page, "cases");
  await page.locator("#scenario").selectOption(scenario);
}

export async function startScenario(page: Page, scenario: string) {
  await chooseScenario(page, scenario);
  await page.locator("#start-case").click();
}
