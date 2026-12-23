import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { defaultJourneyScenario } from "../../packages/ministry/src/testing/journey-scenarios.js";
import type { Dossier } from "../../packages/ministry/src/ui/dossier-contracts.js";
import type { RunTrace } from "../local-services.js";
import type { P4Harness } from "../p4/harness.js";
import { privateViewsCleared } from "../p5/paper.js";

function contains(trace: RunTrace, name: string, status: string): boolean {
  return (
    (trace.name === name && trace.status.toUpperCase() === status) ||
    trace.childrenSpans.some((child) => contains(child, name, status))
  );
}
export async function runDefaultJourney(h: P4Harness) {
  const started = Date.now();
  const browser = await h.browser();
  const context = await browser.newContext({
    viewport: { width: 1360, height: 1000 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(h.services.appUrl);
  await page.waitForFunction(
    () => !(document.getElementById("request") as HTMLButtonElement).disabled,
  );
  assert.equal(await page.locator("#scenario").inputValue(), defaultJourneyScenario.profile);
  assert.equal(await page.locator(".primary-action:visible").count(), 1);
  const location = page.locator("#office-stage .map-department.file-here");
  assert.equal(await page.locator("#office-stage .map-department:visible").count(), 6);
  assert.equal(await location.count(), 0);
  await page.screenshot({
    path: join(h.services.logDirectory, "journey-arrival.png"),
    fullPage: true,
  });
  await page.locator("#request").focus();
  await page.keyboard.press("Enter");
  const id = await h.waitFor(
    "selected file",
    async () =>
      (await page.evaluate(() => localStorage.getItem("ministry.application"))) ?? undefined,
  );
  const read = async () => {
    const response = await context.request.get(
      `${h.services.appUrl}/api/applications/${id}/evidence`,
    );
    assert.equal(response.status(), 200);
    const view = (await response.json()) as Dossier;
    await writeFile(
      join(h.services.logDirectory, "journey-latest.json"),
      JSON.stringify(view, null, 2),
    );
    return view;
  };
  // The actual contention window is followed by the existing ink preparation step.
  await page.waitForSelector('#records-lane[data-lead="minister"]', { timeout: 75000 });
  assert.match((await page.locator("#journey-quote").textContent()) ?? "", /minister passed A2/);
  assert.equal(await location.textContent(), "Stamp & permit office");
  await page.screenshot({
    path: join(h.services.logDirectory, "journey-queue.png"),
    fullPage: true,
  });
  const ready = await h.waitFor(
    "native approval listener",
    async () => {
      const view = await read();
      assert.notEqual(view.application.status, "failed");
      return view.journey?.signatureReady ? view : undefined;
    },
    85000,
  );
  assert.ok(ready.journey && ready.journey.observed < 12);
  assert.deepEqual(ready.journey.queue, defaultJourneyScenario.expected.queue);
  await page.waitForFunction(
    (count) => document.getElementById("mechanism-count")?.textContent === `${count} / 12`,
    ready.journey.observed,
  );
  assert.equal(ready.journey.paperwork?.registered, true);
  assert.equal(ready.journey.paperwork?.notice, "ready");
  const runs = await h.services.runs();
  const notice = runs.find((r) => r.function.slug.endsWith("journey-notice-v1"));
  const parent = runs.find((r) => r.function.slug.endsWith("-journey-v1"));
  assert.ok(notice);
  assert.ok(parent);
  const waiting = {
    notice: await h.services.trace(notice.id),
    parent: await h.services.trace(parent.id),
  };
  assert.ok(contains(waiting.notice, "wait-notice-deadline", "WAITING"));
  assert.ok(contains(waiting.parent, "wait-signature", "WAITING"));
  // The actual worker and browser can restart while the native listener stays registered.
  await h.services.stopApp(true);
  await h.services.restartApp();
  await page.reload();
  await page.waitForFunction(
    () => !(document.getElementById("sign") as HTMLButtonElement).disabled,
  );
  assert.equal(await page.locator("#done").isChecked(), false);
  assert.equal(await page.locator("#step-heading").textContent(), "Your signature, please.");
  assert.equal(await location.textContent(), "Approval chamber");
  await page.screenshot({
    path: join(h.services.logDirectory, "journey-signature.png"),
    fullPage: true,
  });
  assert.equal(await page.locator("#replay").isVisible(), false);
  await page.locator("#sign").focus();
  await page.keyboard.press("Enter");
  const completed = await h.waitFor(
    "twelve native receipts",
    async () => {
      const view = await read();
      return view.application.status === "completed" &&
        view.journey?.observed === 12 &&
        !view.journey.pending
        ? view
        : undefined;
    },
    45000,
  );
  assert.ok(completed.certificate);
  assert.equal(completed.application.reports.length, 3);
  assert.equal(await h.count(id, "completed"), 1);
  assert.equal(completed.journey?.truncated, false);
  assert.equal(completed.journey?.paperwork?.notice, "cancelled");
  assert.deepEqual(Object.keys(completed.clerk?.objectiveValues ?? {}).sort(), [
    "concise",
    "schema-valid",
  ]);
  assert.equal(completed.journey?.automaticReplies, 1);
  assert.equal(completed.facts.replies, 0);
  assert.match(
    completed.journey?.proofs.find((p) => p.id === "wait")?.summary ?? "",
    /^1 native signature wait\b/,
  );
  const cancelled = await h.services.trace(notice.id);
  assert.equal(cancelled.status.toUpperCase(), "CANCELLED");
  assert.equal(
    (
      await h.sql(
        "SELECT count(*)::int AS n FROM @journey_execution WHERE application_id=$1 AND step_id='notice-delivered'",
        [id],
      )
    ).rows[0].n,
    0,
  );
  const explanation = await h.explained(id);
  const wire = await h.wire();
  const scores = wire.filter((row) =>
    row.metadata.some((m) => m.kind.startsWith("inngest.score.")),
  );
  for (const metric of ["schema-valid", "concise"])
    assert.ok(
      scores.some(
        (s) => s.status === 200 && s.metadata.some((m) => m.kind === `inngest.score.${metric}`),
      ),
    );
  assert.ok(scores.every((s) => s.target.run_id === explanation.originalRunId));
  await page.waitForFunction(
    () => document.getElementById("mechanism-count")?.textContent === "12 / 12",
  );
  assert.equal(await location.textContent(), "Explanation lounge");
  assert.ok(await page.locator(".tick-award").isVisible());
  assert.equal(await page.locator("#paper-shower i").count(), 0, "Reduced motion skips confetti");
  assert.equal(await page.locator("#proof-progress.complete").textContent(), "12/12 exercised");
  const cost = await page.locator("#tick-cost").textContent();
  assert.match(cost ?? "", /^3 reports · 3 consultant calls · 4 stamps · [0-9]+[.][0-9]s$/);
  assert.equal(await page.locator("#certificate-cost").textContent(), cost);
  assert.equal(await page.locator("#completion-record.denied").isVisible(), true);
  await page.locator("#collect").click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "certificate-heading");
  assert.equal(
    await page.locator("#case-dialog section").first().getAttribute("id"),
    "certificate",
  );
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: join(h.services.logDirectory, "journey-completion.png"),
    fullPage: true,
  });
  assert.equal(
    await page.locator('#workflow-button.complete [data-proof="Exercised"]').count(),
    12,
  );
  await inspectWorkflow(page, completed, h.services.logDirectory);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({
    path: join(h.services.logDirectory, "journey-mobile.png"),
    fullPage: true,
  });
  // Replay returns to arrival without sending a command or destroying the signed case.
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/applications"))
      posts.push(request.url());
  });
  await page.locator("#replay").focus();
  await page.keyboard.press("Enter");
  await privateViewsCleared(page);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "request");
  assert.equal(await page.isChecked("#done"), false);
  assert.equal(await location.count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("ministry.application")), null);
  await page.reload();
  await page.waitForSelector("#request:enabled");
  assert.equal(await page.locator("#step-heading").textContent(), "One small task.");
  assert.equal(await page.locator("#scenario").inputValue(), defaultJourneyScenario.profile);
  assert.deepEqual(posts, []);
  assert.equal((await read()).journey?.observed, 12);
  await page.locator("#request").click();
  await page.waitForSelector("#withdraw:enabled");
  const nextId = await page.evaluate(() => localStorage.getItem("ministry.application"));
  assert.ok(nextId && nextId !== id);
  await page.locator("#withdraw").click();
  await page.waitForSelector('[data-stage="closed"]');
  assert.deepEqual(errors, []);
  await writeFile(
    join(h.services.logDirectory, "journey-evidence.json"),
    JSON.stringify(
      {
        definition: defaultJourneyScenario,
        elapsedMs: Date.now() - started,
        ready,
        completed,
        waiting,
        cancelled,
        wire,
      },
      null,
      2,
    ),
  );
  await context.close();
  return { id, completed, elapsedMs: Date.now() - started };
}

async function inspectWorkflow(page: Page, completed: Dossier, logDirectory: string) {
  await page.locator(".how-link").click();
  assert.equal(await page.locator("#workflow-route [aria-current]").textContent(), "Done");
  assert.equal(await page.locator("#workflow-ticks").textContent(), "1");
  assert.ok(completed.journey);
  const citedRuns = new Set(completed.journey.proofs.flatMap((p) => p.runs));
  assert.equal(await page.locator("#workflow-runs").textContent(), String(citedRuns.size));
  await page.locator("#evidence-heading").click();
  assert.equal(await page.locator('.primitive[data-exercised="true"]').count(), 12);
  await page.screenshot({
    path: join(logDirectory, "journey-evidence.png"),
    fullPage: true,
  });
  assert.equal(await page.locator("#reports .fine").filter({ hasText: "Reported" }).count(), 3);
  await page.locator('[data-mechanism="debounce"]').click();
  assert.match(
    (await page.locator("#room-activity").textContent()) ?? "",
    /1 automatic reply · 0 visitor inquiries · 0 visitor replies/,
  );
  await page.locator('[data-mechanism="debounce"]').click();
  for (const proof of completed.journey.proofs) {
    await page.locator(`[data-mechanism="${proof.id}"]`).click();
    assert.equal(await page.locator("#primitive-board #room-inspector").isVisible(), true);
    const selected = await page.locator('#workflow-route [aria-pressed="true"]').textContent();
    assert.ok(selected && (await page.locator("#room-stage").textContent())?.startsWith(selected));
    assert.equal(await page.locator("#workflow-route [aria-current]").textContent(), "Done");
    assert.equal(await page.locator("#receipt-detail").isVisible(), false);
    const links = page.locator("#room-source a");
    assert.equal(await links.count(), proof.id === "sleep" ? 2 : 1);
    for (const link of await links.all()) {
      const url = new URL((await link.getAttribute("href")) ?? "");
      assert.equal(url.origin, "https://github.com");
      assert.ok(
        url.pathname.startsWith(
          "/lluiscapdevila/ministry-of-done/blob/main/packages/ministry/src/workflows/",
        ),
      );
    }
    await page.locator("#room-code summary").click();
    assert.equal(await page.locator("#receipt-detail").isVisible(), true);
    const detail = await page.locator("#receipt-detail").textContent();
    assert.ok(detail?.includes("workflows/") && proof.runs.some((run) => detail.includes(run)));
    assert.equal(await page.locator("#room-observation").textContent(), proof.summary);
  }
}
