import { clerkScenarios } from "../packages/ministry/src/testing/clerk-scenarios.js";
import { P4Harness } from "../scripts/p4/harness.js";
import { runClerkScenario } from "../scripts/p4/runner.js";
import { workflowTest } from "./workflow-test.js";

for (const definition of clerkScenarios)
  workflowTest(
    `P4 ${definition.id} v${definition.version}`,
    definition.deadlineMs + 45000,
    P4Harness,
    (h) => runClerkScenario(h, definition),
  );
