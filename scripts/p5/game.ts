import assert from "node:assert/strict";
import type { Page, Request } from "playwright";
import { closePanel, openPanel } from "../browser-navigation.js";

export async function exploreOffice(page: Page) {
  assert.equal(await page.locator("[data-room]").count(), 6);
  assert.equal(await page.locator("[data-mechanism]").count(), 12);
  assert.equal(await page.locator("#mechanism-count").textContent(), "12");
  assert.equal(await page.locator("#mechanism-label").textContent(), "primitives in this workflow");
  assert.equal(await page.locator(".implemented").filter({ hasText: "Exercised" }).count(), 0);
  assert.equal(
    await page.locator(".office-art").evaluate((image) => (image as HTMLImageElement).naturalWidth),
    960,
  );
  const commands: string[] = [];
  const record = (request: Request) => {
    if (request.method() === "POST") commands.push(request.url());
  };
  page.on("request", record);
  try {
    assert.match(
      (await page.locator("#journey-quote").textContent()) ?? "",
      /National Completion Act/,
    );
    const portrait = page.locator("#portrait");
    await portrait.press("Enter");
    assert.match((await page.locator("#journey-quote").textContent()) ?? "", /manager/);
    await portrait.press("Enter");
    assert.match(
      (await page.locator("#journey-quote").textContent()) ?? "",
      /National Completion Act/,
    );
    await page.locator("#old-cabinet").press("Enter");
    assert.equal(await page.locator("#archive-dialog").isVisible(), true);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#old-cabinet:focus");
    await page.locator("#old-cabinet").press("Enter");
    const focus = await page.evaluate(async () => {
      const dialog = document.querySelector<HTMLDialogElement>("#archive-dialog");
      if (!dialog?.open) throw new Error("Missing archive");
      const closed = new Promise<void>((resolve) =>
        dialog.addEventListener("close", () => resolve(), { once: true }),
      );
      dialog.close();
      document.getElementById("try-tick")?.focus();
      await closed;
      return document.activeElement?.id;
    });
    assert.equal(focus, "try-tick", "Delayed close must respect a newer keyboard selection");
    await page.locator("#try-tick").press("Enter");
    assert.match((await page.locator("#journey-quote").textContent()) ?? "", /Incident of 1987/);
    assert.equal(await page.isChecked("#done"), false);
    assert.equal(await page.locator("#done").isDisabled(), true);
    await openPanel(page, "how");
    assert.equal(await page.locator("#workflow-runs").textContent(), "—");
    assert.equal(await page.locator("#workflow-route [aria-current]").textContent(), "Apply");
    const review = page.getByRole("button", { name: /^Review · Inspect/ });
    await review.press("Enter");
    assert.equal(
      await page.locator(".primitive-card:focus").getAttribute("data-mechanism"),
      "fanout",
    );
    await review.press("Space");
    assert.equal(
      await page.locator(".primitive-card:focus").getAttribute("data-mechanism"),
      "invoke",
    );
    assert.equal(await page.locator("#room-stage").textContent(), "Review · 2 of 7");
    await page.locator('[data-room="intake"]').click();
    assert.equal(await page.locator('#workflow-route [aria-pressed="true"]').count(), 0);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.locator("#room-title").textContent(), "Approval chamber");
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator("#room-title").textContent(), "Intake");
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.room),
      "review",
    );
    assert.equal(await page.locator("#room-title").textContent(), "Review committee");
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.locator("#room-title").textContent(), "Central registry");
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.locator("#room-title").textContent(), "Review committee");
    await page.locator('[data-mechanism="priority"]').click();
    const priority = page.locator('[data-mechanism="priority"]');
    assert.equal(await priority.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator("#primitive-board > #room-inspector").isVisible(), true);
    assert.match(
      (await page.locator("#room-source a").getAttribute("href")) ?? "",
      /journey-controls[.]ts$/,
    );
    await priority.press("Enter");
    assert.equal(await priority.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator("#primitive-board > #room-inspector").count(), 0);
    await priority.press("Enter");
    assert.equal(await page.locator("#room-title").textContent(), "Priority");
    assert.equal(await page.locator("#room-apis").textContent(), "priority.run");
    assert.equal(
      await page.locator("#room-command").textContent(),
      "pnpm demo stamp-contention-and-minister",
    );
    assert.equal(await page.locator("#follow-file").getAttribute("aria-pressed"), "false");
    await page.locator("#follow-file").click();
    assert.equal(await page.locator("#room-title").textContent(), "Intake");
    assert.equal(await page.locator("#office-panel + #room-inspector").isVisible(), true);
    assert.equal(await page.locator("#case-marker").isVisible(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.application")), null);
    await closePanel(page);
    assert.deepEqual(commands, [], "Exploration must never issue a business command");
  } finally {
    page.off("request", record);
  }
  await page.locator("#application-heading").focus();
}

export async function gameState(page: Page, status: string, room?: string) {
  assert.equal(await page.locator("#office-stage").getAttribute("data-state"), status);
  assert.equal(await page.locator("#case-marker").isVisible(), status !== "idle");
  assert.equal(
    await page.locator("#game-outcome").textContent(),
    status === "completed" ? "1 / 1" : "0 / 1",
  );
  if (room) {
    assert.equal(await page.locator(".room.file-here").getAttribute("data-room"), room);
    assert.equal(await page.locator("#game-approvals").textContent(), "3 / 3");
  } else {
    assert.equal(await page.locator("#game-approvals").textContent(), "0 / 3");
    assert.equal(await page.locator("#game-receipts").textContent(), "0");
    assert.equal(await page.locator("#room-activity").textContent(), "Office ready");
    assert.equal(await page.locator(".room.file-here").count(), 0);
  }
}
