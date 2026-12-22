import { policyV1, requestApplication } from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";

export function reflectingFixture(id: string, sessionId: string, now: number) {
  let app = requestApplication(id, sessionId, now - 10000, {
    scenario: "standard",
    workflowVersion: "v2",
    policy: policyV1,
  });
  app = transition(app, { kind: "begin_review" }, now - 9999).application;
  for (const department of app.policy.requiredDepartments)
    app = transition(
      app,
      { kind: "record_report", department, approved: true },
      now - 9998,
    ).application;
  app = transition(app, { kind: "finish_review" }, now - 9997).application;
  app = transition(app, { kind: "sign", sessionId }, now - 9996).application;
  return app;
}
