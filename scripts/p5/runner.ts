import { arch, cpus, platform, release } from "node:os";
import type { Browser } from "playwright";
import type { DeskScenario } from "../../packages/ministry/src/testing/desk-scenarios.js";
import type { P4Harness } from "../p4/harness.js";
import { ScenarioReport } from "../scenario-report.js";
import { concurrent, guided, withdraw } from "./browser.js";
import { polling, recovery } from "./recovery.js";
export async function runDeskScenario(h: P4Harness, definition: DeskScenario) {
  const report = new ScenarioReport(h.services.logDirectory, definition);
  let browser: Browser | undefined, observed: unknown;
  try {
    observed = await h.withDeadline(report.started + definition.deadlineMs, async () => {
      browser = await h.browser();
      return { guided, withdraw, concurrent, recovery, polling }[definition.action](
        browser,
        h,
        definition,
      );
    });
  } catch (error) {
    report.fail(error);
  }
  report.beginCleanup();
  await report.interrupt(() => h.interrupt());
  await report.write({
    observed,
    environment: {
      node: process.version,
      browser: browser?.version() ?? null,
      os: platform(),
      release: release(),
      arch: arch(),
      logicalCpus: cpus().length,
    },
  });
  return observed;
}
