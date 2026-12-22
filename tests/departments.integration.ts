import { departmentScenarios } from "../packages/ministry/src/testing/department-scenarios.js";
import { P3Harness } from "../scripts/p3/harness.js";
import { runScenario } from "../scripts/p3/runner.js";
import { workflowTest } from "./workflow-test.js";

for (const definition of departmentScenarios)
  workflowTest(
    `${definition.id}: ${definition.expected.description}`,
    definition.deadlineMs + 45000,
    P3Harness,
    (h) => runScenario(h, definition),
  );
