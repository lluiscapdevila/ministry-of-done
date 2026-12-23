import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { defaultJourneyScenario } from "../packages/ministry/src/testing/journey-scenarios.js";
import type { Dossier } from "../packages/ministry/src/ui/dossier-contracts.js";
import type { StampQueue } from "../packages/ministry/src/ui/journey-contracts.js";
import { measureJourney } from "../scripts/journey/measure.js";
import { runDefaultJourney } from "../scripts/journey/runner.js";
import { P4Harness } from "../scripts/p4/harness.js";
import { workflowTest } from "./workflow-test.js";

workflowTest(
  "Default journey: two actions, twelve native primitives, worker/browser restart",
  165000,
  P4Harness,
  async (h) => {
    console.log("Journey evidence:", h.services.logDirectory);
    await h.withDeadline(Date.now() + defaultJourneyScenario.deadlineMs, () =>
      runDefaultJourney(h),
    );
  },
);

workflowTest(
  "Default journey: lost signature signal recovers; withdrawal and private evidence remain guarded",
  170000,
  P4Harness,
  async (h) => {
    await h.withDeadline(Date.now() + 120000, async () => {
      const first = await h.visitor(),
        second = await h.visitor();
      const id = await first.create("ministry-journey-v1");
      const withdrawn = await second.create("ministry-journey-v1");
      await h.waitFor(
        "both native listeners",
        async () => {
          const views = await Promise.all([
            first.http(`/api/applications/${id}/evidence`),
            second.http(`/api/applications/${withdrawn}/evidence`),
          ]);
          const dossiers = await Promise.all(views.map((r) => r.json()));
          return dossiers.every((d) => d.journey?.signatureReady) ? true : undefined;
        },
        85000,
      );
      assert.equal((await second.http(`/api/applications/${id}/evidence`)).status, 404);
      await h.arm("lose-signature-signal", id);
      await first.mutate(id, "signature");
      await second.mutate(withdrawn, "withdrawal");
      await first.status(id, "completed");
      await second.status(withdrawn, "withdrawn");
      assert.equal(await h.count(id, "completed"), 1);
      assert.equal(await h.count(withdrawn, "completed"), 0);
      const view = await (await first.http(`/api/applications/${id}/evidence`)).json();
      assert.ok(view.certificate);
      assert.equal(
        view.journey.proofs.find((p: { id: string }) => p.id === "wait").exercised,
        false,
      );
      await h.services.send("ministry/v2.application.resume", h.signal(id));
      const late = await first.http(`/api/applications/${id}/signature`, {
        commandId: randomUUID(),
      });
      assert.equal(late.status, 409);
      assert.equal(await h.count(id, "completed"), 1);
    });
  },
);

workflowTest(
  "Default journey resumes reviewing after completed stamp work",
  170000,
  P4Harness,
  async (h) => {
    await h.withDeadline(Date.now() + 120000, async () => {
      const visitor = await h.visitor();
      const id = await visitor.create("ministry-journey-v1");
      await h.waitFor(
        "four persisted stamps",
        async () =>
          (await h.ledger().evidence(id)).effects.filter((r) => r.kind === "stamp").length === 4
            ? true
            : undefined,
        70000,
      );
      await h.services.cancelPending();
      await h.services.send("ministry/v2.application.resume", h.signal(id));
      await visitor.status(id, "awaiting_signature");
      await visitor.mutate(id, "signature");
      await visitor.status(id, "completed");
      assert.equal(await h.count(id, "completed"), 1);
      assert.equal(
        (await h.ledger().evidence(id)).effects.filter((r) => r.kind === "stamp").length,
        4,
      );
    });
  },
);

workflowTest(
  "Visual queue: delayed dispatch, reload, skipped polls, reverse order and reduced motion",
  60000,
  P4Harness,
  async (h) => {
    console.log("Queue fixtures:", h.services.logDirectory);
    await h.withDeadline(Date.now() + 35000, () => queueFrames(h));
  },
);

// Intercept reads only on this page. The native scenario separately asserts real dispatch and effects.
async function queueFrames(h: P4Harness) {
  const visitor = await h.visitor();
  const id = await visitor.create(defaultJourneyScenario.profile);
  const path = `/api/applications/${id}/evidence`;
  const view = (await (await visitor.http(path)).json()) as Dossier;
  await visitor.mutate(id, "withdrawal");
  assert.ok(view.journey);
  view.application.status = "reviewing";
  view.journey.scene = "minister";
  for (const proof of view.journey.proofs) {
    proof.exercised = false;
    proof.runs = [];
  }
  const queue: StampQueue = {
    first: "active",
    routine: "waiting",
    minister: "absent",
    other: "absent",
    lead: null,
  };
  view.journey.queue = queue;
  const browser = await h.browser();
  const page = await browser.newPage({ viewport: { width: 1360, height: 940 } });
  page.setDefaultTimeout(5000);
  await page.clock.install();
  const capture = (name: string) =>
    page.screenshot({
      path: join(h.services.logDirectory, `queue-${name}.png`),
      animations: "disabled",
      fullPage: true,
    });
  await page.goto(h.services.appUrl);
  await page.waitForSelector("#request:enabled");
  await page.evaluate((id) => localStorage.setItem("ministry.application", id), id);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && !r.url().endsWith("/api/session")) writes.push(r.url());
  });
  await page.route(`**${path}`, (route) => route.fulfill({ json: view }));
  await page.reload();
  await page.waitForSelector('#ticket-first[data-state="active"]');
  assert.equal(await page.locator("#ticket-minister").isVisible(), false);
  assert.doesNotMatch((await page.locator("#journey-dialogue").textContent()) ?? "", /minister/i);
  assert.equal(await page.locator("#office-stage").getAttribute("data-active-room"), "queue");
  const highlighted = page.locator("#office-stage .map-department.file-here");
  assert.equal(await highlighted.textContent(), "Stamp & permit office");
  assert.equal(await page.locator("#case-marker").isVisible(), true);
  assert.equal(await page.locator("#office-stage button").count(), 0);
  const office = await page.locator("#office-stage").boundingBox();
  const paper = await page.locator("#application-paper").boundingBox();
  assert.ok(office && paper && office.width > 2.5 * paper.width);
  assert.equal(await page.locator(".playfield #journey-dialogue").isVisible(), true);
  const workflow = page.locator("#journey-dialogue + #workflow-button");
  assert.equal(await workflow.isVisible(), true);
  assert.equal(await workflow.locator("#proof-lights i").count(), 12);
  assert.equal(await workflow.locator("#proof-progress").textContent(), "0/12 exercised");
  await workflow.press("Enter");
  await page.waitForSelector("#how-dialog[open]");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#workflow-button:focus");
  await capture("waiting");
  await page.focus("#withdraw");
  const original = await page.locator("#ticket-routine").elementHandle();
  const steps = view.journey.proofs.find((p) => p.id === "steps");
  assert.ok(steps);
  steps.exercised = true;
  steps.runs = ["shared-run"];
  queue.minister = "waiting";
  queue.other = "stamped";
  await page.waitForSelector('#ticket-other[data-state="stamped"]');
  assert.match((await page.locator("#parallel-note").textContent()) ?? "", /B1 finished/);
  assert.equal(await page.locator('#records-lane [data-state="stamped"]').count(), 0);
  const lamp = workflow.locator('[data-light="steps"].new-proof');
  assert.equal(await lamp.evaluate((el) => getComputedStyle(el).animationName), "light-up");
  await capture("urgent");
  await page.waitForResponse((r) => r.url().endsWith(path));
  assert.equal(
    await original.evaluate((el) => el === document.getElementById("ticket-routine")),
    true,
  );
  assert.equal(await page.evaluate(() => document.activeElement?.id), "withdraw");
  await page.reload();
  await page.waitForSelector('#ticket-minister[data-state="waiting"]');
  assert.equal(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (a) => a.effect instanceof KeyframeEffect && a.effect.target?.closest(".journey-queue"),
          ).length,
    ),
    0,
  );
  assert.equal(await workflow.locator(".new-proof").count(), 0, "no replay on restore");
  const folder = page.locator("#travel-folder");
  assert.equal(await folder.isVisible(), false, "restoring a file skips the walk");
  assert.equal(await page.locator("#staff > g").count(), 6);
  const sender = page.locator("#sender-line");
  const receiver = page.locator("#receiver-line");
  assert.equal(await sender.isVisible(), false);
  queue.lead = "minister";
  view.journey.scene = "archive";
  await folder.waitFor();
  assert.equal(await highlighted.textContent(), "Central registry");
  assert.equal(await page.locator("#staff .walking").count(), 2);
  assert.equal(
    await page.locator("#case-marker").evaluate((el) => getComputedStyle(el).opacity),
    "0",
  );
  await receiver.waitFor();
  assert.equal(await sender.textContent(), "Minister cut in.");
  assert.equal(await receiver.textContent(), "He IS the line.");
  const readableExchange = () =>
    page.locator("#clerk-talk").evaluate((el) => {
      const [first, second] = Array.from(el.children, (line) => line.getBoundingClientRect());
      const stage = el.parentElement?.getBoundingClientRect();
      if (!first || !second || !stage) return false;
      return (
        Array.from(el.children).every((line) => {
          const rect = line.getBoundingClientRect();
          return (
            Number.parseFloat(getComputedStyle(line).fontSize) >= 16 &&
            rect.left >= stage.left &&
            rect.right <= stage.right &&
            rect.top >= stage.top &&
            rect.bottom <= stage.bottom
          );
        }) &&
        (first.right <= second.left || second.right <= first.left || first.bottom <= second.top)
      );
    });
  assert.ok(await readableExchange());
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await readableExchange());
  const delivery = await folder.evaluateHandle((el) => el.getAnimations()[0]);
  await page.waitForResponse((r) => r.url().endsWith(path));
  assert.equal(await folder.evaluate((el, trip) => el.getAnimations()[0] === trip, delivery), true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await folder.waitFor({ state: "hidden" });
  assert.equal(await receiver.isVisible(), false);
  assert.equal(await sender.textContent(), "");
  assert.equal(await page.locator("#staff .walking").count(), 0);
  assert.equal(
    await page.locator("#case-marker").evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  // A slow poll jumps straight to the last snapshot. No intermediate client step is required.
  Object.assign(queue, defaultJourneyScenario.expected.queue);
  const concurrency = view.journey.proofs.find((p) => p.id === "concurrency");
  assert.ok(concurrency);
  concurrency.exercised = true;
  concurrency.runs = ["shared-run", "other-run"];
  view.journey.scene = "ink";
  await page.waitForSelector('[data-lead="minister"]');
  assert.equal(await workflow.locator("#proof-progress").textContent(), "2/12 exercised");
  const earned = workflow.locator('[data-light="concurrency"][data-proof="Exercised"]');
  assert.equal(await earned.evaluate((el) => el.getAnimations().length), 0);
  assert.equal(
    await workflow.locator('[data-light="priority"][data-proof="Exercised"]').count(),
    0,
  );
  const x = (job: string) =>
    page.locator(`#ticket-${job}`).evaluate((el) => el.getBoundingClientRect().left);
  const ministerFirst = async () => (await x("minister")) < (await x("routine"));
  assert.equal(await ministerFirst(), true);
  assert.match((await page.locator("#journey-quote").textContent()) ?? "", /minister passed A2/);
  assert.equal(await page.locator(".journey-ticket[data-state=stamped]").count(), 4);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(
    await page
      .locator("#ticket-minister")
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s",
  );
  assert.match((await page.locator("#parallel-note").textContent()) ?? "", /B1 finished before A1/);
  assert.equal(
    await page.locator("#case-marker").evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s",
  );
  assert.ok(
    await highlighted.evaluate((el) => {
      const room = el.getBoundingClientRect();
      const marker = document.getElementById("case-marker")?.getBoundingClientRect();
      return (
        !!marker &&
        marker.left >= room.left &&
        marker.right <= room.right &&
        marker.top >= room.top &&
        marker.bottom <= room.bottom &&
        room.bottom <= innerHeight
      );
    }),
  );
  await capture("mobile");
  const portrait = page.locator("#portrait");
  await portrait.press("Enter");
  await page.waitForResponse((r) => r.url().endsWith(path));
  assert.equal(await portrait.getAttribute("aria-pressed"), "true");
  assert.match((await page.locator("#journey-quote").textContent()) ?? "", /queue for repairs/);
  queue.lead = "routine";
  await page.waitForSelector('[data-lead="routine"]');
  assert.equal(await ministerFirst(), false);
  assert.equal(await portrait.getAttribute("aria-pressed"), "false");
  assert.match((await page.locator("#journey-quote").textContent()) ?? "", /A2 went before/);
  await page.locator(".how-link").click();
  assert.equal(await page.locator(".primitive-card").count(), 12);
  assert.ok(
    await page
      .locator(".primitive-card code")
      .evaluateAll((codes) =>
        codes.every((code) => code.scrollWidth <= code.clientWidth && code.clientWidth > 175),
      ),
  );
  await page.locator('[data-mechanism="priority"]').click();
  assert.equal(await page.locator("#workflow-runs").textContent(), "2");
  assert.equal(await page.locator("#workflow-route [aria-pressed=true]").textContent(), "Review");
  assert.equal(await page.locator("#workflow-ticks").textContent(), "0");
  const source = page.locator("#room-source a");
  await source.focus();
  await page.waitForResponse((r) => r.url().endsWith(path));
  assert.equal(await source.evaluate((link) => document.activeElement === link), true);
  assert.equal(
    await page.locator("#how-dialog").evaluate((el) => el.clientWidth === el.scrollWidth),
    true,
  );
  await page.locator('[data-room="intake"]').click();
  await page.keyboard.press("Escape");
  assert.equal(await highlighted.textContent(), "Stamp & permit office");
  view.journey.scene = "archive";
  await page.waitForSelector('#office-stage[data-active-room="registry"]');
  assert.equal(await highlighted.textContent(), "Central registry");
  assert.equal(
    await page.locator("#file-location").textContent(),
    "File location: Central registry",
  );
  await page.locator(".how-link").click();
  view.application.status = "awaiting_signature";
  view.application.signatureDueAt = view.capturedAt + 15500;
  await page.getByText("Preparing the signature desk…").waitFor({ state: "attached" });
  assert.equal(await page.locator("#how-dialog .return-sign").isVisible(), false);
  const nudge = page.locator("#signature-nudge");
  const back = page.locator("#how-dialog .return-sign");
  await page.clock.fastForward(16000);
  assert.equal(await nudge.isVisible(), false, "No reminder before signing is available");
  view.journey.signatureReady = true;
  await back.waitFor();
  assert.equal(await page.locator("#workflow-route [aria-current]").textContent(), "Sign");
  await page.clock.fastForward(12000);
  await page.waitForResponse((r) => r.url().endsWith(path));
  assert.equal(await nudge.isVisible(), false, "The player gets time to read");
  await page.clock.fastForward(3000);
  assert.equal(await nudge.isVisible(), true, "Polls must not restart the signature timer");
  assert.equal(
    await back.evaluate((el) => el.getAnimations().length),
    0,
    "Reduced motion keeps a static highlight",
  );
  await back.click();
  await page.waitForSelector("#sign:focus");
  assert.equal(await page.locator("#deadline").textContent(), "Sign within 16s");
  await page.locator("#withdraw").focus();
  await nudge.press("Enter");
  await page.waitForSelector("#sign:focus");
  assert.equal(await page.locator("#sign").evaluate((el) => el.getAnimations().length), 0);
  assert.deepEqual(writes, [], "The reminder can focus approval but cannot sign");
  assert.equal(await page.locator("#paper-journey [aria-current]").textContent(), "Sign");
  view.application.status = "reflecting";
  view.application.signatureRecorded = true;
  view.application.reflectionDueAt = view.capturedAt + 4500;
  assert.ok(view.journey.paperwork);
  view.journey.paperwork.notice = "cancelled";
  view.journey.scene = "reflection";
  await page.getByText("Mandatory reflection · 5s remaining").waitFor();
  assert.equal(await nudge.isVisible(), false);
  assert.equal(await highlighted.textContent(), "Approval chamber");
  assert.equal(await page.locator("#signature-line:visible").textContent(), "Signed");
  assert.equal(await page.locator(".notice-printer.retracted").isVisible(), true);
  assert.equal(
    await page.locator("#signature-line").evaluate((el) => el.getAnimations().length),
    0,
  );
  view.capturedAt += 5000;
  await page.getByText("Reflection elapsed · awaiting the final stamp").waitFor();
  assert.equal(await page.isChecked("#done"), false);
  view.application.status = "withdrawn";
  await page.waitForSelector("#journey-theatre", { state: "hidden" });
  const trophy = page.locator(".tick-award");
  const shower = page.locator("#paper-shower");
  assert.equal(await trophy.isVisible(), false, "Withdrawal earns no trophy");

  // Watch the final tick, then receive more evidence for the same file.
  view.application.status = "reflecting";
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await page.waitForSelector('#office-stage[data-state="reflecting"]');
  view.application.status = "completed";
  view.journey.scene = "done";
  await page.waitForSelector("#office-stage[data-celebrating]");
  assert.ok(await page.isChecked("#done"));
  assert.equal(
    await page.locator("#workflow-button.complete").count(),
    0,
    "a tick alone is not 12/12",
  );
  assert.equal(await shower.locator("div:has(i)").count(), 6);
  const permit = await shower.evaluateHandle((el) => el.getAnimations()[0]);
  assert.equal(await permit.evaluate((a) => a?.effect?.getTiming().duration), 5000);
  await receiver.waitFor();
  const prize = await trophy.boundingBox();
  const file = await folder.boundingBox();
  assert.ok(prize && file && prize.x >= 0 && prize.x + prize.width < file.x);
  assert.equal(await shower.evaluate((el, a) => el.getAnimations()[0] === a, permit), true);
  await permit.evaluate((a) => a?.finish());
  await page.waitForSelector("#office-stage[data-celebrating]", { state: "detached" });
  assert.equal(await shower.locator("i").count(), 0);
  assert.ok(await trophy.isVisible());
  await page.reload();
  await trophy.waitFor();
  assert.equal(await shower.locator("i").count(), 0, "Restoring a file cannot replay the party");
  assert.deepEqual(writes, []);
}

for (const visitors of [1, 5])
  workflowTest(`Prompt journey: ${visitors} isolated visitor(s)`, 165000, P4Harness, async (h) => {
    console.log("Timing evidence:", h.services.logDirectory);
    await h.withDeadline(Date.now() + defaultJourneyScenario.deadlineMs, () =>
      measureJourney(h, visitors),
    );
  });
