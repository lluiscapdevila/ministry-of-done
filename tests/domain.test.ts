import assert from "node:assert/strict";
import test from "node:test";
import {
  type Action,
  type Application,
  isTerminal,
  policyV1,
  requestApplication,
  statuses,
} from "../packages/ministry/src/domain/model.js";
import { transition } from "../packages/ministry/src/domain/transitions.js";

const queued = requestApplication("application", "owner", 1000);
const reviewing = transition(queued, { kind: "begin_review" }, 1001).application;
const reviewed = policyV1.requiredDepartments.reduce(
  (app, department) =>
    transition(app, { kind: "record_report", department, approved: true }, 1002).application,
  reviewing,
);
const awaiting = transition(reviewed, { kind: "finish_review" }, 1003).application;
const reflecting = transition(awaiting, { kind: "sign", sessionId: "owner" }, 1004).application;
const completed = transition(reflecting, { kind: "complete" }, 3004).application;
const fixtures: Record<Application["status"], Application> = {
  queued,
  reviewing: reviewed,
  awaiting_signature: awaiting,
  reflecting,
  completed,
  withdrawn: transition(queued, { kind: "withdraw" }, 1001).application,
  rejected: transition(
    reviewing,
    { kind: "record_report", department: "legal", approved: false },
    1002,
  ).application,
  expired: transition(queued, { kind: "expire" }, queued.overallDueAt).application,
  failed: transition(reviewing, { kind: "finish_review" }, reviewing.reviewDueAt ?? 0).application,
};
const actions: Action[] = [
  { kind: "begin_review" },
  { kind: "record_report", department: "legal", approved: true },
  { kind: "finish_review" },
  { kind: "sign", sessionId: "owner" },
  { kind: "withdraw" },
  { kind: "complete" },
  { kind: "expire" },
  { kind: "fail", reason: "workflow_failed" },
];
test("the transition matrix admits only the specified state/action pairs", () => {
  const allowed: Partial<
    Record<Application["status"], Partial<Record<Action["kind"], Application["status"]>>>
  > = {
    queued: { begin_review: "reviewing", withdraw: "withdrawn", fail: "failed" },
    reviewing: { finish_review: "awaiting_signature", withdraw: "withdrawn", fail: "failed" },
    awaiting_signature: { sign: "reflecting", withdraw: "withdrawn", fail: "failed" },
    reflecting: { complete: "completed", withdraw: "withdrawn", fail: "failed" },
  };
  for (const status of statuses)
    for (const action of actions) {
      const before = fixtures[status];
      const frozen = JSON.stringify(before);
      const decision = transition(before, action, 4000);
      const expected = allowed[status]?.[action.kind];
      assert.equal(decision.application.status, expected ?? status, `${status}/${action.kind}`);
      assert.equal(
        ["accepted", "workflow_failed"].includes(decision.outcome),
        expected !== undefined,
        `${status}/${action.kind}`,
      );
      assert.equal(decision.application.version, before.version + (expected ? 1 : 0));
      assert.equal(JSON.stringify(before), frozen, "the domain must not mutate its input");
    }
});
test("all terminal outcomes remain immutable even after the overall deadline", () => {
  for (const status of statuses.filter(isTerminal))
    for (const action of actions) {
      assert.equal(
        transition(fixtures[status], action, queued.overallDueAt + 1).application,
        fixtures[status],
      );
    }
});
test("completion requires timely reports, the owner's signature and elapsed reflection", () => {
  assert.equal(transition(reflecting, { kind: "complete" }, 3003).outcome, "not_due");
  assert.equal(transition(reflecting, { kind: "complete" }, 3004).application.status, "completed");
  for (const invalid of [
    { ...reflecting, reports: reflecting.reports.slice(1) },
    { ...reflecting, signature: null },
    { ...reflecting, signature: { sessionId: "other", recordedAt: 1004 } },
    {
      ...reflecting,
      signature: { sessionId: "owner", recordedAt: reflecting.signatureDueAt ?? 0 },
    },
    {
      ...reflecting,
      reports: reflecting.reports.map((report) => ({
        ...report,
        recordedAt: reflecting.reviewDueAt ?? 0,
      })),
    },
  ])
    assert.equal(transition(invalid, { kind: "complete" }, 4000).outcome, "missing_prerequisites");
});
test("signature and overall deadlines are exclusive; reflection is inclusive", () => {
  assert.ok(awaiting.signatureDueAt);
  assert.equal(
    transition(awaiting, { kind: "sign", sessionId: "owner" }, awaiting.signatureDueAt - 1).outcome,
    "accepted",
  );
  const late = transition(awaiting, { kind: "sign", sessionId: "owner" }, awaiting.signatureDueAt);
  assert.equal(late.application.status, "expired");
  assert.equal(late.outcome, "deadline_elapsed");
  assert.equal(
    transition(reflecting, { kind: "complete" }, reflecting.overallDueAt).application.status,
    "expired",
  );
  assert.equal(
    transition(awaiting, { kind: "sign", sessionId: "other" }, awaiting.overallDueAt).outcome,
    "not_owner",
  );
});
test("review reports must arrive before the deadline; the join rechecks overall expiry first", () => {
  assert.ok(reviewing.reviewDueAt);
  assert.equal(
    transition(
      reviewing,
      { kind: "record_report", department: "legal", approved: true },
      reviewing.reviewDueAt - 1,
    ).outcome,
    "accepted",
  );
  assert.equal(
    transition(
      reviewing,
      { kind: "record_report", department: "legal", approved: true },
      reviewing.reviewDueAt,
    ).outcome,
    "deadline_elapsed",
  );
  assert.equal(
    transition(reviewing, { kind: "finish_review" }, reviewing.reviewDueAt).application.status,
    "failed",
  );
  assert.equal(
    transition(reviewed, { kind: "finish_review" }, reviewing.reviewDueAt).application.status,
    "awaiting_signature",
  );
  assert.equal(
    transition(reviewed, { kind: "finish_review" }, reviewing.overallDueAt).application.status,
    "expired",
  );
});
test("policy and deadlines are persisted; duplicate reports cannot count twice", () => {
  assert.equal(queued.overallDueAt - queued.createdAt, 600_000);
  assert.equal((awaiting.signatureDueAt ?? 0) - 1003, 300_000);
  assert.equal((reflecting.reflectionDueAt ?? 0) - 1004, 2000);
  assert.equal(
    transition(reviewed, { kind: "record_report", department: "legal", approved: true }, 1005)
      .outcome,
    "report_exists",
  );
  assert.equal(completed.status === "completed", true);
  assert.equal("checked" in completed, false);
  assert.equal(transition(completed, { kind: "complete" }, 4000).outcome, "already_completed");
});
