import {
  type Action,
  type Application,
  type Decision,
  type Effect,
  isTerminal,
  type Outcome,
} from "./model.js";

function reject(application: Application, outcome: Outcome): Decision {
  return { application, outcome };
}
function change(
  application: Application,
  now: number,
  effect: Effect,
  fields: Partial<Application>,
  outcome: Outcome = "accepted",
): Decision {
  const updated = { ...application, ...fields, version: application.version + 1 };
  if (isTerminal(updated.status)) updated.terminalAt = now;
  return { application: updated, outcome, effect };
}
function reportsReady(application: Application): boolean {
  return application.policy.requiredDepartments.every((department) =>
    application.reports.some(
      (report) =>
        report.department === department &&
        report.approved &&
        application.reviewDueAt !== null &&
        report.recordedAt < application.reviewDueAt &&
        report.recordedAt < application.overallDueAt,
    ),
  );
}
function isExpired(application: Application, now: number): boolean {
  return (
    now >= application.overallDueAt ||
    (application.status === "awaiting_signature" &&
      application.signatureDueAt !== null &&
      now >= application.signatureDueAt)
  );
}
function beginReview(application: Application, now: number): Decision {
  if (application.status !== "queued") return reject(application, "invalid_state");
  return change(application, now, "review_started", {
    status: "reviewing",
    reviewDueAt: Math.min(now + application.policy.reviewMs, application.overallDueAt),
  });
}
function recordReport(
  application: Application,
  action: Extract<Action, { kind: "record_report" }>,
  now: number,
): Decision {
  if (application.status !== "reviewing") return reject(application, "invalid_state");
  if (application.reviewDueAt === null || now >= application.reviewDueAt)
    return reject(application, "deadline_elapsed");
  if (!application.policy.requiredDepartments.includes(action.department))
    return reject(application, "unknown_department");
  if (application.reports.some((report) => report.department === action.department))
    return reject(application, "report_exists");
  return change(application, now, action.approved ? "report_recorded" : "rejected", {
    status: action.approved ? "reviewing" : "rejected",
    reports: [
      ...application.reports,
      { department: action.department, approved: action.approved, recordedAt: now },
    ],
  });
}
function finishReview(application: Application, now: number): Decision {
  if (application.status !== "reviewing") return reject(application, "invalid_state");
  if (reportsReady(application))
    return change(application, now, "signature_requested", {
      status: "awaiting_signature",
      signatureDueAt: Math.min(now + application.policy.signatureMs, application.overallDueAt),
    });
  if (application.reviewDueAt !== null && now >= application.reviewDueAt)
    return change(application, now, "failed", { status: "failed" }, "reports_pending");
  return reject(application, "reports_pending");
}
function sign(application: Application, sessionId: string, now: number): Decision {
  if (application.status !== "awaiting_signature") return reject(application, "invalid_state");
  if (!reportsReady(application)) return reject(application, "missing_prerequisites");
  return change(application, now, "signed", {
    status: "reflecting",
    signature: { sessionId, recordedAt: now },
    reflectionDueAt: Math.min(now + application.policy.reflectionMs, application.overallDueAt),
  });
}
function complete(application: Application, now: number): Decision {
  if (application.status !== "reflecting") return reject(application, "invalid_state");
  if (
    !reportsReady(application) ||
    !application.signature ||
    application.signature.sessionId !== application.sessionId ||
    application.reflectionDueAt === null ||
    application.signatureDueAt === null ||
    application.signature.recordedAt >= application.signatureDueAt
  )
    return reject(application, "missing_prerequisites");
  if (now < application.reflectionDueAt) return reject(application, "not_due");
  return change(application, now, "completed", { status: "completed" });
}

export function transition(application: Application, action: Action, now: number): Decision {
  if (action.kind === "sign" && action.sessionId !== application.sessionId)
    return reject(application, "not_owner");
  if (isTerminal(application.status))
    return reject(
      application,
      application.status === "completed" ? "already_completed" : "terminal",
    );
  if (isExpired(application, now))
    return change(
      application,
      now,
      "expired",
      { status: "expired" },
      action.kind === "expire" ? "accepted" : "deadline_elapsed",
    );
  switch (action.kind) {
    case "begin_review":
      return beginReview(application, now);
    case "record_report":
      return recordReport(application, action, now);
    case "finish_review":
      return finishReview(application, now);
    case "sign":
      return sign(application, action.sessionId, now);
    case "withdraw":
      return change(application, now, "withdrawn", { status: "withdrawn" });
    case "complete":
      return complete(application, now);
    case "expire":
      return reject(application, "not_due");
    case "fail":
      return change(application, now, "failed", { status: "failed" }, action.reason);
  }
}
