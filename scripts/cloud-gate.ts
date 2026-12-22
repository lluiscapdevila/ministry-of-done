import { readFile } from "node:fs/promises";
import { compareAttribution, probeDeployment } from "./cloud-checks.js";

const [action, ...args] = process.argv.slice(2);
async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

try {
  const [first, second, third] = args;
  if (!first || !second || !third || args.length !== 3) {
    console.error(
      "Usage: pnpm check:cloud probe <https-origin> <revision> <closed|open> | compare <before.json> <after.json> <observed.json>",
    );
    process.exitCode = 2;
  } else if (action === "probe") {
    await probeDeployment(first, second, third);
    console.log("PASS deployment health, revision, worker readiness and intake only.");
  } else if (action === "compare") {
    compareAttribution(await readJson(first), await readJson(second), await readJson(third));
    console.log(
      "MATCH supplied observations for one run, variant and three scores. Offline comparison only.",
    );
  } else {
    console.error("Unknown check. No network request made.");
    process.exitCode = 2;
  }
} catch {
  // Parsing and assertion errors can include the environment or private evidence.
  console.error(
    action === "probe"
      ? "FAIL check origin, revision, health and readiness."
      : "FAIL check evidence files, original run, variant and score values.",
  );
  process.exitCode = 1;
}
