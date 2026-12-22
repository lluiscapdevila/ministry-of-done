import assert from "node:assert/strict";
import { test } from "node:test";
import { projectJourney } from "../packages/ministry/src/adapters/journey-proof.js";
import type { ClerkView } from "../packages/ministry/src/ui/clerk-contracts.js";
import type { ExecutionRecord } from "../packages/ministry/src/ui/journey-contracts.js";

function row(
  functionId: string,
  stepId: string,
  kind: ExecutionRecord["kind"],
  at: number,
  detail: Record<string, unknown> = {},
  runId = functionId,
  attempt = 0,
): ExecutionRecord {
  return { applicationId: "case", functionId, stepId, kind, at, detail, runId, attempt };
}
const clerk: ClerkView = {
  id: "explanation",
  status: "ready",
  variant: "plain-v1",
  mode: "fixture",
  text: "Done.",
  failure: null,
  attributed: true,
  attributionFailed: false,
  failedScores: 0,
  rating: null,
  acceptedScores: 2,
  acceptedObjectiveScores: 2,
};
function evidence() {
  const r: ExecutionRecord[] = [];
  const consultant = "journey-consultant-v1";
  r.push(
    row(consultant, "register-consultation", "started", 0),
    row(consultant, "register-consultation", "returned", 1, { memoized: true }),
  );
  for (let n = 0; n < 3; n++)
    r.push(
      row(consultant, "assess-consultation", "started", n * 10, {}, consultant, n),
      row(
        consultant,
        "assess-consultation",
        n === 2 ? "completed" : "error",
        n * 10 + 1,
        {},
        consultant,
        n,
      ),
    );
  r.push(row("journey-legal-v1", "consult-legal-specialist", "returned", 30));
  for (const [job, department, start, end] of [
    ["first", "records", 0, 10],
    ["minister", "records", 11, 12],
    ["routine", "records", 13, 14],
    ["other", "compliance", 2, 4],
  ] as const) {
    r.push(
      row("journey-stamp-v1", "stamp-paper", "started", start, { job, department }, job),
      row("journey-stamp-v1", "stamp-paper", "completed", end, {}, job),
    );
  }
  r.push(
    row("journey-v1", "queue-dispatched", "fact", 3),
    row("journey-v1", "queue-routine-paper", "returned", 1),
    row("journey-v1", "queue-minister-and-independent-desk", "returned", 2),
  );
  for (let n = 0; n < 3; n++)
    r.push(
      row("journey-permit-v1", "issue-permit", "started", n * 3000, {}, `permit-${n}`),
      row("journey-permit-v1", "issue-permit", "completed", n * 3000 + 1, {}, `permit-${n}`),
    );
  r.push(
    row("journey-v1", "inquiry-reply", "fact", 10, { sequence: 5 }),
    row("journey-v1", "send-five-inquiries", "returned", 0),
  );
  r.push(
    row(
      "journey-v1",
      "archive-inputs",
      "fact",
      10,
      {
        departments: ["records", "compliance", "legal"],
      },
      "journey-archive-v1",
    ),
  );
  for (const d of ["records", "compliance", "legal"])
    r.push(
      row("journey-archive-v1", `archive-${d}`, "completed", 11),
      row(`journey-${d}-v1`, "record-assessment", "completed", 11),
    );
  r.push(
    row("journey-v1", "dispatch-departments", "returned", 0),
    row("journey-redundancy-v1", "reject-second-completion", "started", 100),
    row("journey-redundancy-v1", "reject-second-completion", "error", 101, { final: true }),
    row("journey-v1", "redundancy-returned", "fact", 102),
  );
  r.push(
    row("journey-v1", "wait-signature", "returned", 50, { matched: true }),
    row("journey-v1", "notice-ready", "fact", 40, {}, "journey-notice-v1"),
    row("journey-notice-v1", "", "cancelled", 51),
    row("journey-v1", "wait-reflection-0", "returned", 60),
    row("clerk-explanation-v1", "record-experiment", "completed", 105),
  );
  return r;
}
function proof(rows: ExecutionRecord[], id: string, value: ClerkView | null = clerk) {
  return projectJourney(rows, value).proofs.find((p) => p.id === id)?.exercised;
}
test("twelve receipts earn twelve badges, missing evidence earns none", () => {
  assert.equal(projectJourney(evidence(), clerk).observed, 12);
  assert.equal(projectJourney([], clerk).observed, 0);
  assert.equal(projectJourney(evidence(), clerk, true).observed, 0);
});
test("counter totals do not conceal overlapping queues or non-priority order", () => {
  const overlap = evidence().map((r) =>
    r.runId === "minister" && r.kind === "started" ? { ...r, at: 9 } : r,
  );
  assert.equal(proof(overlap, "concurrency"), false);
  assert.equal(proof(overlap, "priority"), false);
  const reversed = evidence().map((r) =>
    r.functionId === "journey-stamp-v1"
      ? {
          ...r,
          detail: {
            ...r.detail,
            job:
              r.detail.job === "minister"
                ? "routine"
                : r.detail.job === "routine"
                  ? "minister"
                  : r.detail.job,
          },
        }
      : r,
  );
  assert.equal(proof(reversed, "priority"), false);
  assert.equal(
    proof(
      evidence().filter((r) => r.stepId !== "queue-routine-paper"),
      "priority",
    ),
    false,
  );
});
test("native matched wait, cancellation, reuse and permanent failure are positive evidence", () => {
  for (const [id, remove] of [
    ["wait", "wait-signature"],
    ["sleep", ""],
    ["steps", "register-consultation"],
    ["fail-fast", "redundancy-returned"],
  ]) {
    assert.equal(
      proof(
        evidence().filter((r) => r.stepId !== remove),
        id ?? "",
      ),
      false,
    );
  }
  assert.equal(
    proof(
      evidence().map((r) => ({ ...r, detail: { ...r.detail, matched: false } })),
      "wait",
    ),
    false,
  );
});
test("one batch requires three distinct reports; feedback cannot substitute for an objective score", () => {
  const rows = evidence().map((r) =>
    r.stepId === "archive-inputs"
      ? { ...r, detail: { departments: ["records", "records", "legal"] } }
      : r,
  );
  assert.equal(proof(rows, "batch"), false);
  assert.equal(
    proof(evidence(), "evals", {
      ...clerk,
      acceptedScores: 2,
      acceptedObjectiveScores: 1,
      rating: 5,
    }),
    false,
  );
  assert.equal(proof(evidence(), "evals", { ...clerk, attributed: false }), false);
});

test("batch membership and every archive completion belong to one invocation", () => {
  for (const members of [
    ["records", "compliance", "unrelated"],
    ["records", "compliance", "legal", "legal"],
  ]) {
    const rows = evidence().map((r) =>
      r.stepId === "archive-inputs" ? { ...r, detail: { departments: members } } : r,
    );
    assert.equal(proof(rows, "batch"), false);
  }
  assert.equal(
    proof(
      evidence().map((r) => (r.stepId === "archive-legal" ? { ...r, runId: "other" } : r)),
      "batch",
    ),
    false,
  );
});
test("a coordinator cannot borrow dispatch observations from a different run", () => {
  for (const step of [
    "queue-routine-paper",
    "queue-minister-and-independent-desk",
    "queue-dispatched",
  ]) {
    assert.equal(
      proof(
        evidence().map((r) => (r.stepId === step ? { ...r, runId: "prior" } : r)),
        "priority",
      ),
      false,
    );
  }
});
test("consultation recovery requires matching attempts from one child", () => {
  for (const changed of [{ runId: "another-child" }, { attempt: 2 }]) {
    const rows = evidence().map((r) =>
      r.stepId === "assess-consultation" && r.kind === "error" && r.attempt === 0
        ? { ...r, ...changed }
        : r,
    );
    for (const id of ["invoke", "steps"]) assert.equal(proof(rows, id), false);
  }
  const reuse = evidence().map((r) =>
    r.stepId === "register-consultation" && r.kind === "returned" ? { ...r, runId: "other" } : r,
  );
  assert.equal(proof(reuse, "steps"), false);
});
test("matched waits count logical steps across replays and distinct runs", () => {
  const rows = evidence();
  const wait = () => projectJourney(rows, clerk).proofs.find((p) => p.id === "wait");
  rows.push(
    row("journey-v1", "wait-signature", "returned", 51, { matched: true }, "journey-v1", 1),
  );
  assert.match(wait()?.summary ?? "", /^1 native signature wait\b/);
  rows.push(row("journey-v1", "wait-signature", "returned", 52, { matched: true }, "another-run"));
  assert.match(wait()?.summary ?? "", /^2 native signature waits\b/);
});
test("unrelated attempts cannot complete a permit or a permanent rejection", () => {
  for (const [step, id] of [
    ["issue-permit", "throttle"],
    ["reject-second-completion", "fail-fast"],
  ] as const) {
    const rows = evidence().map((r) =>
      r.stepId === step && r.kind !== "started" ? { ...r, runId: "different" } : r,
    );
    assert.equal(proof(rows, id), false);
  }
});

test("replayed sleeps count once and truncation suppresses partial diagnostics", () => {
  const rows = evidence();
  rows.push(row("journey-v1", "wait-reflection-0", "returned", 61, {}, "journey-v1", 1));
  const complete = projectJourney(rows, clerk);
  assert.match(
    complete.proofs.find((p) => p.id === "sleep")?.summary ?? "",
    /1 resumed reflection/,
  );
  assert.equal(complete.automaticReplies, 1);
  const cut = projectJourney(rows, clerk, true);
  assert.equal(cut.pending, false);
  assert.equal(cut.automaticReplies, null);
  assert.ok(cut.proofs.every((p) => !p.exercised && !p.runs.length && p.summary.includes("limit")));
});

test("an unfinished stamp or a second automatic burst makes the associated claim uncertain", () => {
  const rows = evidence();
  rows.push(
    row(
      "journey-stamp-v1",
      "stamp-paper",
      "started",
      1,
      { department: "records", job: "unknown" },
      "unfinished",
    ),
  );
  assert.equal(proof(rows, "concurrency"), false);
  assert.equal(proof(rows, "priority"), false);
  rows.push(row("journey-v1", "send-five-inquiries", "returned", 1, {}, "journey-v1", 1));
  assert.equal(proof(rows, "debounce"), true);
  rows.push(row("journey-v1", "send-five-inquiries", "returned", 2, {}, "resumed"));
  assert.equal(proof(rows, "debounce"), false);
});

test("queue keeps the minister offstage until dispatch and separates starts from saved stamps", () => {
  const rows = evidence();
  const through = (at: number) => rows.filter((r) => r.at <= at);
  const scene = (at: number, keys: string[] = []) =>
    projectJourney(through(at), clerk, false, keys).queue;
  assert.equal(scene(1)?.first, "active");
  assert.equal(scene(1)?.routine, "waiting");
  assert.equal(scene(1)?.minister, "absent");
  assert.equal(scene(1)?.other, "absent");
  assert.equal(scene(2)?.minister, "waiting");
  assert.equal(scene(2)?.other, "active");
  assert.equal(scene(4)?.other, "pending");
  const b1 = ["journey-compliance-other"];
  assert.equal(scene(4, b1)?.other, "stamped");
  assert.equal(scene(4, b1)?.first, "active");
  assert.equal(scene(11, b1)?.minister, "active");
  assert.equal(scene(11, b1)?.lead, null);
  assert.equal(scene(13, b1)?.lead, "minister");
  assert.equal(scene(14, b1)?.routine, "pending");
  assert.equal(scene(14, ["journey-records-routine"])?.routine, "stamped");
  assert.equal(projectJourney(rows, clerk, true, b1).queue, null);
});

test("queue reports reverse order and withholds an uncertain pass", () => {
  const reverse = evidence().map((r) =>
    r.runId === "routine"
      ? { ...r, at: r.at - 2 }
      : r.runId === "minister"
        ? { ...r, at: r.at + 2 }
        : r,
  );
  assert.equal(projectJourney(reverse, clerk).queue?.lead, "routine");
  const mixed = evidence().map((r) =>
    r.stepId === "queue-routine-paper" ? { ...r, runId: "other" } : r,
  );
  assert.equal(projectJourney(mixed, clerk).queue?.lead, null);
  const tied = evidence().map((r) => (r.runId === "routine" ? { ...r, at: 11 } : r));
  assert.equal(projectJourney(tied, clerk).queue?.lead, null);
  const failed = evidence().filter((r) => r.runId !== "minister" || r.kind !== "completed");
  failed.push(row("journey-stamp-v1", "stamp-paper", "error", 12, {}, "minister"));
  assert.equal(projectJourney(failed, clerk).queue?.minister, "pending");
  assert.equal(projectJourney(failed, clerk).queue?.lead, null);
});

test("paperwork requires a matching notice and treats an acknowledged zero as a score", () => {
  const rows = evidence();
  const view = projectJourney(rows, {
    ...clerk,
    objectiveValues: { "schema-valid": 1, concise: 0 },
  });
  assert.equal(view.paperwork?.notice, "cancelled");
  assert.equal(view.paperwork?.registered, false);
  assert.equal(view.paperwork?.inquiriesSent, true);
  assert.match(view.proofs.find((p) => p.id === "evals")?.summary ?? "", /concise 0/);
  const mixed = rows.map((r) => (r.kind === "cancelled" ? { ...r, runId: "stranger" } : r));
  assert.equal(projectJourney(mixed, clerk).paperwork?.notice, "ready");
  assert.equal(projectJourney(rows, clerk, true).paperwork, null);
});
