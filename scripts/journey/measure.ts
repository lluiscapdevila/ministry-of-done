import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { defaultJourneyScenario } from "../../packages/ministry/src/testing/journey-scenarios.js";
import type { Dossier } from "../../packages/ministry/src/ui/dossier-contracts.js";
import type { P4Harness } from "../p4/harness.js";

type Sample = {
  visitor: number;
  firstMs?: number;
  signMs?: number;
  humanMs?: number;
  tickMs?: number;
  proofsMs?: number;
  settledMs?: number;
  longestMs: number;
  longestScene?: string;
  requests: number;
  reads: number;
  records?: number;
  returns?: number;
  failed?: string;
  scenes: { at: number; scene: string }[];
};

async function frame(page: Page) {
  return page.evaluate(() => ({
    status: document.getElementById("status")?.textContent,
    scene: document.getElementById("journey-theatre")?.dataset.scene ?? "arrival",
    // biome-ignore lint/performance/useDomNodeTextContent: Measure visible paper changes only, excluding hidden status text.
    paper: document.getElementById("application-paper")?.innerText,
    sign: document.querySelector("#sign:enabled:not([hidden])") !== null,
    tick: document.querySelector("#done:checked") !== null,
    proofs: document.getElementById("mechanism-count")?.textContent,
    id: localStorage.getItem("ministry.application"),
  }));
}
function settled(
  sample: Sample,
  latest: Dossier | undefined,
  elapsed: number,
  status: string | null | undefined,
): latest is Dossier {
  if (["failed", "expired", "withdrawn", "rejected"].includes(status ?? ""))
    throw new Error(`Closed: ${status}`);
  if (sample.tickMs && elapsed - sample.tickMs > 30000 && latest?.journey?.pending) {
    const missing = latest.journey.proofs
      .filter((p) => !p.exercised)
      .map((p) => `${p.id} (${p.summary})`);
    throw new Error(
      `Evidence still pending: ${missing.join(", ")}. Queue lead: ${latest.journey.queue?.lead ?? "unknown"}`,
    );
  }
  return latest?.journey?.pending === false && !!sample.proofsMs;
}
async function follow(h: P4Harness, page: Page, sample: Sample) {
  let latest: Dossier | undefined;
  page.on("request", (r) => {
    if (r.url().includes("/api/")) sample.requests++;
    if (r.url().endsWith("/evidence")) sample.reads++;
  });
  page.on("response", async (r) => {
    if (r.ok() && r.url().endsWith("/evidence")) {
      const view = (await r.json().catch(() => null)) as Dossier | null;
      if (view && view.capturedAt >= (latest?.capturedAt ?? 0)) latest = view;
    }
  });
  const start = Date.now();
  await page.locator("#request").click();
  let previous: string | undefined,
    changed = 0;
  return h.waitFor(
    "visible completion and settled proofs",
    async () => {
      const f = await frame(page);
      const elapsed = Date.now() - start;
      if (f.paper !== previous) {
        sample.scenes.push({ at: elapsed, scene: f.scene });
        previous = f.paper;
        changed = elapsed;
      }
      if (elapsed - changed > sample.longestMs) {
        sample.longestMs = elapsed - changed;
        sample.longestScene = f.scene;
      }
      if (f.scene !== "goal") sample.firstMs ??= elapsed;
      if (f.sign && sample.signMs === undefined) {
        sample.signMs = elapsed;
        await page.locator("#sign").click();
        sample.humanMs = Date.now() - start - elapsed;
      }
      if (f.tick) sample.tickMs ??= elapsed;
      if (f.proofs === "12 / 12") sample.proofsMs ??= elapsed;
      if (!settled(sample, latest, elapsed, f.status) || !f.tick || !f.id) return;
      sample.settledMs = elapsed;
      return { id: f.id, view: latest };
    },
    defaultJourneyScenario.deadlineMs - 10000,
  );
}

async function verify(h: P4Harness, page: Page, sample: Sample) {
  try {
    const { id, view } = await follow(h, page, sample);
    const {
      rows: [counts],
    } = await h.sql(
      `SELECT count(*)::int AS records,count(*) FILTER (WHERE kind='returned')::int AS returns FROM @journey_execution WHERE application_id=$1`,
      [id],
    );
    sample.records = counts.records;
    sample.returns = counts.returns;
    assert.equal(view.application.id, id);
    assert.equal(view.journey?.observed, defaultJourneyScenario.expected.primitives);
    assert.ok(sample.signMs && sample.tickMs && sample.proofsMs && view.certificate);
    assert.equal(await h.count(id, "completed"), 1);
    return id;
  } catch (error) {
    sample.failed = String(error);
    return null;
  }
}
async function database(h: P4Harness) {
  const {
    rows: [stats],
  } = await h.sql(
    "SELECT xact_commit::float8 AS commits, xact_rollback::float8 AS rollbacks FROM pg_stat_database WHERE datname=current_database()",
  );
  return stats;
}
export async function measureJourney(h: P4Harness, count: number) {
  const browser = await h.browser();
  const samples: Sample[] = Array.from({ length: count }, (_, i) => ({
    visitor: i + 1,
    longestMs: 0,
    requests: 0,
    reads: 0,
    scenes: [],
  }));
  const pages = await Promise.all(
    samples.map(async (sample) => {
      const mobile = sample.visitor === 5;
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 940 },
      });
      await page.goto(h.services.appUrl);
      await page.waitForSelector("#request:enabled");
      assert.equal(await page.inputValue("#scenario"), defaultJourneyScenario.profile);
      return page;
    }),
  );
  const before = await database(h);
  const ids = await Promise.all(
    samples.map((sample, i) => {
      const page = pages[i];
      assert.ok(page);
      return verify(h, page, sample);
    }),
  );
  const after = await database(h);
  const result = {
    samples,
    commits: after.commits - before.commits,
    rollbacks: after.rollbacks - before.rollbacks,
  };
  await writeFile(join(h.services.logDirectory, "timing.json"), JSON.stringify(result, null, 2));
  console.log("Timing", JSON.stringify(result));
  assert.ok(ids.every(Boolean), "Check timing.json for individual failures");
  assert.equal(new Set(ids).size, count);
  if (count > 1)
    for (const [i, page] of pages.entries()) {
      const response = await page.request.get(
        `${h.services.appUrl}/api/applications/${ids[(i + 1) % count]}/evidence`,
      );
      assert.equal(response.status(), 404);
    }
}
