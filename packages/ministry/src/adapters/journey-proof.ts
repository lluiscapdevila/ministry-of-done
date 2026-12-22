import { policyV1 } from "../domain/model.js";
import type { ClerkView } from "../ui/clerk-contracts.js";
import type {
  ExecutionRecord,
  JourneyProof,
  JourneyView,
  StampQueue,
  TicketState,
} from "../ui/journey-contracts.js";

type Records = readonly ExecutionRecord[];
function select(rows: Records, fn: string, step: string, kind: ExecutionRecord["kind"]) {
  return rows.filter((r) => r.functionId === fn && r.stepId === step && r.kind === kind);
}
function completed(rows: Records, fn: string, step: string) {
  return select(rows, fn, step, "completed");
}
function returned(rows: Records, fn: string, step: string) {
  return select(rows, fn, step, "returned");
}
function fact(rows: Records, name: string) {
  return select(rows, "journey-v1", name, "fact");
}
function proof(
  id: JourneyProof["id"],
  passed: boolean,
  summary: string,
  rows: Records,
): JourneyProof {
  return { id, exercised: passed, summary, runs: [...new Set(rows.map((r) => r.runId))] };
}
function sameAttempt(start: ExecutionRecord, end: ExecutionRecord) {
  return start.runId === end.runId && start.attempt === end.attempt && start.at <= end.at;
}
function consultantProof(rows: Records) {
  const fn = "journey-consultant-v1";
  const registration = select(rows, fn, "register-consultation", "started");
  const assessments = select(rows, fn, "assess-consultation", "started");
  const errors = select(rows, fn, "assess-consultation", "error");
  const finished = completed(rows, fn, "assess-consultation");
  const child = finished[0]?.runId;
  const reused =
    registration[0]?.runId === child &&
    returned(rows, fn, "register-consultation").some(
      (r) => r.runId === child && r.detail.memoized === true,
    );
  const recovered =
    assessments.length === 3 &&
    errors.length === 2 &&
    finished.length === 1 &&
    [0, 1, 2].every((attempt) =>
      assessments.some(
        (start) =>
          start.runId === child &&
          start.attempt === attempt &&
          (attempt === 2 ? finished : errors).some((end) => sameAttempt(start, end)),
      ),
    );
  return [
    proof(
      "steps",
      registration.length === 1 && reused && recovered,
      `${registration.length} registration executions; ${assessments.length} assessment attempts; saved registration reused: ${reused}`,
      registration,
    ),
    proof(
      "invoke",
      recovered && returned(rows, "journey-legal-v1", "consult-legal-specialist").length > 0,
      `${errors.length} failed child attempts; ${finished.length} successful child assessments`,
      finished,
    ),
  ];
}
// Starts describe activity. Only the exact saved work effect can put ink on a ticket.
const tickets = {
  first: ["records", "occupy-records-desk"],
  routine: ["records", "queue-routine-paper"],
  minister: ["records", "queue-minister-and-independent-desk"],
  other: ["compliance", "queue-minister-and-independent-desk"],
} as const;
type Job = keyof typeof tickets;
export const stampKeys = Object.entries(tickets).map(
  ([job, [department]]) => `journey-${department}-${job}`,
);

function ticketState(
  rows: Records,
  starts: Records,
  stamps: readonly string[],
  job: Job,
): TicketState {
  const [department, dispatch] = tickets[job];
  if (stamps.includes(`journey-${department}-${job}`)) return "stamped";
  const start = starts
    .filter((r) => r.detail.department === department && r.detail.job === job)
    .at(-1);
  if (!start) return returned(rows, "journey-v1", dispatch).length ? "waiting" : "absent";
  const ended = rows.some(
    (r) =>
      r.functionId === start.functionId &&
      r.stepId === start.stepId &&
      (r.kind === "error" || r.kind === "completed") &&
      sameAttempt(start, r),
  );
  return ended ? "pending" : "active";
}
type Interval = { start: ExecutionRecord; end: ExecutionRecord };
function queueLead(starts: Records, completed: readonly Interval[]): StampQueue["lead"] {
  const ordered = starts
    .filter((s) => s.detail.department === "records")
    .sort((a, b) => a.at - b.at);
  const [a, b, c] = ordered;
  const [first, second] = completed;
  if (!first || !second || !c || ordered.length !== 3) return null;
  if (a !== first.start || b !== second.start || a.detail.job !== "first") return null;
  if (first.end.at > b.at || second.end.at > c.at || b.at >= c.at) return null;
  const order = [b.detail.job, c.detail.job].join(",");
  if (order === "minister,routine") return "minister";
  if (order === "routine,minister") return "routine";
  return null;
}
function projectQueue(rows: Records, stamps: readonly string[]) {
  const starts = select(rows, "journey-stamp-v1", "stamp-paper", "started");
  const ends = completed(rows, "journey-stamp-v1", "stamp-paper");
  const intervals = starts.flatMap((start) => {
    const end = ends.find((row) => sameAttempt(start, row));
    return end ? [{ start, end }] : [];
  });
  const records = intervals
    .filter((r) => r.start.detail.department === "records")
    .sort((a, b) => a.start.at - b.start.at);
  const other = intervals.find((r) => r.start.detail.department === "compliance");
  const first = records[0];
  const independent =
    !!first && !!other && other.end.at < first.end.at && other.start.at >= first.start.at;
  const serial =
    starts.length === ends.length &&
    intervals.length === starts.length &&
    records.length === 3 &&
    records.slice(1).every((row, i) => row.start.at >= (records[i]?.end.at ?? Infinity));
  const backlog = priorityBacklog(rows, first);
  const order = records.map((r) => String(r.start.detail.job));
  const state = (job: Job) => ticketState(rows, starts, stamps, job);
  const queue: StampQueue = {
    first: state("first"),
    routine: state("routine"),
    minister: state("minister"),
    other: state("other"),
    lead:
      backlog && !select(rows, "journey-stamp-v1", "stamp-paper", "error").length
        ? queueLead(starts, records)
        : null,
  };
  return {
    queue,
    proofs: [
      proof(
        "concurrency",
        serial && independent,
        `${records.length} same-key intervals; no overlap: ${serial}; independent desk progressed: ${independent}`,
        starts,
      ),
      proof(
        "priority",
        serial && queue.lead === "minister",
        `Observed order: ${order.join(" → ") || "waiting"}; dispatch during occupied desk: ${backlog}`,
        starts,
      ),
    ],
  };
}
function priorityBacklog(rows: Records, first: Interval | undefined) {
  if (!first) return false;
  const routines = returned(rows, "journey-v1", "queue-routine-paper");
  const ministers = returned(rows, "journey-v1", "queue-minister-and-independent-desk");
  return fact(rows, "queue-dispatched").some((dispatch) => {
    const routine = routines.find((r) => r.runId === dispatch.runId);
    const minister = ministers.find((r) => r.runId === dispatch.runId);
    return (
      !!routine &&
      !!minister &&
      first.start.at <= routine.at &&
      routine.at < minister.at &&
      minister.at < first.end.at &&
      first.start.at <= dispatch.at &&
      dispatch.at < first.end.at
    );
  });
}
function completeBatch(rows: Records, batch: ExecutionRecord) {
  const members = batch.detail.departments;
  const expected = policyV1.requiredDepartments;
  if (!Array.isArray(members) || members.length !== expected.length) return false;
  const archived = rows.filter(
    (r) =>
      r.runId === batch.runId &&
      r.functionId === "journey-archive-v1" &&
      r.kind === "completed" &&
      r.stepId.startsWith("archive-"),
  );
  return (
    archived.length === expected.length &&
    expected.every((d) => members.includes(d) && archived.some((r) => r.stepId === `archive-${d}`))
  );
}
function registryProof(rows: Records) {
  const starts = select(rows, "journey-permit-v1", "issue-permit", "started");
  const gaps = starts.slice(1).map((r, i) => r.at - (starts[i]?.at ?? r.at));
  const bursts = logicalReturns(returned(rows, "journey-v1", "send-five-inquiries"));
  const replies = fact(rows, "inquiry-reply");
  const batch = fact(rows, "archive-inputs");
  const members = batch[0]?.detail.departments;
  const issued = completed(rows, "journey-permit-v1", "issue-permit");
  return [
    proof(
      "throttle",
      starts.length === 3 &&
        gaps.every((ms) => ms >= 2000) &&
        issued.length === 3 &&
        starts.every((start) => issued.some((end) => sameAttempt(start, end))),
      `Permit start gaps: ${gaps.map((ms) => `${(ms / 1000).toFixed(2)}s`).join(", ") || "waiting"}; native 3s limit, ≤1s scheduler quantization`,
      starts,
    ),
    proof(
      "debounce",
      replies.length === 1 && replies[0]?.detail.sequence === 5 && bursts.length === 1,
      `Automatic five-inquiry bursts: ${bursts.length} · replies: ${replies.length} · selected inquiry ${String(replies[0]?.detail.sequence ?? "pending")}`,
      replies,
    ),
    proof(
      "batch",
      batch.length === 1 && !!batch[0] && completeBatch(rows, batch[0]),
      `${batch.length} archive invocations; ${Array.isArray(members) ? members.length : 0} input reports`,
      batch,
    ),
  ];
}
// Re-entering the handler can return the same durable step on multiple attempts.
function logicalReturns(rows: Records) {
  return [...new Map(rows.map((r) => [JSON.stringify([r.runId, r.stepId]), r])).values()];
}
function noticeState(rows: Records) {
  const ready = fact(rows, "notice-ready");
  const cancelled = rows.some(
    (r) =>
      r.functionId === "journey-notice-v1" &&
      r.kind === "cancelled" &&
      ready.some((start) => start.runId === r.runId && start.at < r.at),
  );
  if (cancelled) return "cancelled";
  return ready.length ? "ready" : "waiting";
}
function objectiveSummary(clerk: ClerkView | null) {
  const values = clerk?.objectiveValues;
  return `Fixture ${clerk?.variant ?? "pending"} · schema-valid ${values?.["schema-valid"] ?? "—"} · concise ${values?.concise ?? "—"} · ${clerk?.acceptedObjectiveScores ?? 0}/2 acknowledged`;
}
function lifecycleProof(rows: Records, clerk: ClerkView | null) {
  const failures = select(rows, "journey-redundancy-v1", "reject-second-completion", "error");
  const attempts = select(rows, "journey-redundancy-v1", "reject-second-completion", "started");
  const waits = logicalReturns(
    returned(rows, "journey-v1", "wait-signature").filter((r) => r.detail.matched === true),
  );
  const cancellation = rows.filter(
    (r) => r.functionId === "journey-notice-v1" && r.kind === "cancelled",
  );
  const reflection = logicalReturns(
    rows.filter(
      (r) =>
        r.functionId === "journey-v1" &&
        r.stepId.startsWith("wait-reflection-") &&
        r.kind === "returned",
    ),
  );
  const reports = policyV1.requiredDepartments.flatMap((d) =>
    completed(rows, `journey-${d}-v1`, "record-assessment"),
  );
  const dispatched = returned(rows, "journey-v1", "dispatch-departments");
  const experiment = completed(rows, "clerk-explanation-v1", "record-experiment");
  return [
    proof(
      "fail-fast",
      attempts.length === 1 &&
        failures.length === 1 &&
        !!attempts[0] &&
        failures[0]?.attempt === 0 &&
        sameAttempt(attempts[0], failures[0]) &&
        failures[0]?.detail.final === true &&
        fact(rows, "redundancy-returned").length > 0,
      `${attempts.length} execution attempts; permanent failure: ${failures.some((r) => r.detail.final === true)}`,
      failures,
    ),
    proof(
      "wait",
      waits.length > 0,
      `${waits.length} native signature wait${waits.length === 1 ? "" : "s"} resumed with a matching event`,
      waits,
    ),
    proof(
      "sleep",
      noticeState(rows) === "cancelled" && reflection.length > 0,
      `${cancellation.length} native notice cancellations; ${reflection.length} resumed reflection sleeps`,
      [...cancellation, ...reflection],
    ),
    proof(
      "fanout",
      policyV1.requiredDepartments.every(
        (d) => completed(rows, `journey-${d}-v1`, "record-assessment").length === 1,
      ) && dispatched.length > 0,
      `Department assessments: ${reports.length} · dispatch observed: ${dispatched.length > 0}`,
      reports,
    ),
    proof(
      "evals",
      experiment.length > 0 && clerk?.attributed === true && clerk.acceptedObjectiveScores === 2,
      objectiveSummary(clerk),
      experiment,
    ),
  ];
}
export function projectJourney(
  rows: Records,
  clerk: ClerkView | null,
  truncated = false,
  stamps: readonly string[] = [],
): Omit<JourneyView, "scene" | "signatureReady"> {
  // An incomplete history cannot establish totals, sequence or uniqueness.
  if (truncated) rows = [];
  const { queue, proofs: queueProofs } = projectQueue(rows, stamps);
  const proofs = [
    ...consultantProof(rows),
    ...queueProofs,
    ...registryProof(rows),
    ...lifecycleProof(rows, clerk),
  ];
  if (truncated)
    for (const entry of proofs) entry.summary = "Execution history exceeds the display limit.";
  const observed = proofs.filter((p) => p.exercised).length;
  return {
    version: 1,
    paperwork: truncated
      ? null
      : {
          dispatched: returned(rows, "journey-v1", "dispatch-departments").length > 0,
          registered: fact(rows, "consultation-registered").length > 0,
          inquiriesSent: returned(rows, "journey-v1", "send-five-inquiries").length > 0,
          notice: noticeState(rows),
        },
    queue: truncated ? null : queue,
    automaticReplies: truncated ? null : fact(rows, "inquiry-reply").length,
    proofs,
    observed,
    truncated,
    pending:
      !truncated && (observed < proofs.length || fact(rows, "journey-finished").length === 0),
  };
}
