import { clerkScenarios } from "../packages/ministry/src/testing/clerk-scenarios.js";
import { P4Harness } from "./p4/harness.js";
import { runClerkScenario } from "./p4/runner.js";

const id = process.argv[2];
const definitions = clerkScenarios.filter((d) => !id || d.id === id);
if (!definitions.length) throw new Error("Unknown clerk scenario");
for (const definition of definitions) {
  const h = new P4Harness();
  try {
    await h.start();
    console.log(await runClerkScenario(h, definition));
  } finally {
    await h.close();
  }
}
