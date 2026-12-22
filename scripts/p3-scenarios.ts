import { departmentScenarios } from "../packages/ministry/src/testing/department-scenarios.js";
import { P3Harness } from "./p3/harness.js";
import { runScenario } from "./p3/runner.js";

const requested = process.argv[2] ?? "department-review";
const selected =
  requested === "--all"
    ? departmentScenarios
    : departmentScenarios.filter((scenario) => scenario.id === requested);
if (!selected.length)
  throw new Error(`Choose a scenario: ${departmentScenarios.map((s) => s.id).join(", ")}`);
for (const definition of selected) {
  const h = new P3Harness();
  try {
    await h.start();
    const timer = setTimeout(() => {
      console.error(`Deadline exceeded: ${definition.id}`);
      void h.close().finally(() => process.exit(1));
    }, definition.deadlineMs + 45000);
    try {
      await runScenario(h, definition);
      console.log(`PASS ${definition.id}: ${definition.expected.description}`);
    } finally {
      clearTimeout(timer);
    }
    console.log(`P3 local evidence: ${h.services.logDirectory}`);
  } finally {
    await h.close();
  }
}
