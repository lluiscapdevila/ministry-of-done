export const statuses = [
  "queued",
  "reviewing",
  "awaiting_signature",
  "reflecting",
  "completed",
  "withdrawn",
  "rejected",
  "expired",
  "failed",
] as const;
export type Status = (typeof statuses)[number];
export type WorkflowVersion = "v1" | "v2";
const departments = Object.freeze(["records", "compliance", "legal"] as const);
export type Department = (typeof departments)[number];
export type Policy = {
  readonly version: "v1";
  readonly requiredDepartments: readonly Department[];
  readonly overallMs: number;
  readonly reviewMs: number;
  readonly signatureMs: number;
  readonly reflectionMs: number;
};
export const policyV1: Policy = Object.freeze({
  version: "v1",
  requiredDepartments: departments,
  overallMs: 600_000,
  reviewMs: 30_000,
  signatureMs: 300_000,
  reflectionMs: 2_000,
});
export type Report = { department: Department; approved: boolean; recordedAt: number };
export type Signature = { sessionId: string; recordedAt: number };
export type Application = {
  id: string;
  sessionId: string;
  scenario: string;
  policy: Policy;
  workflowVersion: WorkflowVersion;
  status: Status;
  version: number;
  createdAt: number;
  overallDueAt: number;
  reviewDueAt: number | null;
  signatureDueAt: number | null;
  reflectionDueAt: number | null;
  terminalAt: number | null;
  reports: readonly Report[];
  signature: Signature | null;
};
export type Action =
  | { kind: "begin_review" }
  | { kind: "record_report"; department: Department; approved: boolean }
  | { kind: "finish_review" }
  | { kind: "sign"; sessionId: string }
  | { kind: "withdraw" }
  | { kind: "complete" }
  | { kind: "fail"; reason: "workflow_failed" | "budget_exhausted" }
  | { kind: "expire" };
export type Outcome =
  | "accepted"
  | "invalid_state"
  | "already_completed"
  | "terminal"
  | "deadline_elapsed"
  | "not_due"
  | "reports_pending"
  | "report_exists"
  | "unknown_department"
  | "missing_prerequisites"
  | "not_owner"
  | "workflow_failed"
  | "budget_exhausted";
export type Effect =
  | "requested"
  | "review_started"
  | "report_recorded"
  | "signature_requested"
  | "signed"
  | "withdrawn"
  | "completed"
  | "expired"
  | "rejected"
  | "failed"
  | "recovery_requested"
  | "feedback_recorded"
  | "feedback_replayed"
  | "inquiry_requested";
export type Decision = { application: Application; outcome: Outcome; effect?: Effect };

export function isTerminal(status: Status): boolean {
  return !["queued", "reviewing", "awaiting_signature", "reflecting"].includes(status);
}

export type RequestSettings = {
  scenario: string;
  workflowVersion: WorkflowVersion;
  policy: Policy;
};
export function requestApplication(
  id: string,
  sessionId: string,
  now: number,
  settings: RequestSettings = { scenario: "standard", workflowVersion: "v1", policy: policyV1 },
): Application {
  return {
    id,
    sessionId,
    ...settings,
    status: "queued",
    version: 1,
    createdAt: now,
    overallDueAt: now + settings.policy.overallMs,
    reviewDueAt: null,
    signatureDueAt: null,
    reflectionDueAt: null,
    terminalAt: null,
    reports: [],
    signature: null,
  };
}
