import { deskScenarios } from "../packages/ministry/src/testing/desk-scenarios.js";
import { P4Harness } from "./p4/harness.js";
import { runDeskScenario } from "./p5/runner.js";

const id = process.argv[2];
const definitions = deskScenarios.filter((d) => !id || d.id === id);
if (!definitions.length) throw new Error("Unknown desk scenario");
for (const definition of definitions) {
  const h = new P4Harness();
  try {
    await h.start();
    console.log(await runDeskScenario(h, definition));
  } finally {
    await h.close();
  }
}
