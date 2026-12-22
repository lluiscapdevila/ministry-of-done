import { deskScenarios } from "../packages/ministry/src/testing/desk-scenarios.js";
import { P4Harness } from "../scripts/p4/harness.js";
import { runDeskScenario } from "../scripts/p5/runner.js";
import { workflowTest } from "./workflow-test.js";

for (const definition of deskScenarios)
  workflowTest(
    `P5 ${definition.id} v${definition.version}`,
    definition.deadlineMs + 45000,
    P4Harness,
    (h) => runDeskScenario(h, definition),
  );
