import { eventType, staticSchema } from "inngest";
import type { ProbeData } from "../testing/scenarios.js";

export const probeRequested = eventType("ministry/p0.requested", {
  schema: staticSchema<ProbeData>(),
});
export const signalReceived = eventType("ministry/p0.signal", {
  schema: staticSchema<{ scenarioId: string }>(),
});
export const probeCancelled = eventType("ministry/p0.cancelled", {
  schema: staticSchema<{ scenarioId: string }>(),
});
export const batchRequested = eventType("ministry/p0.archive", {
  schema: staticSchema<{ scenarioId: string; report: string }>(),
});

export type ApplicationSignal = {
  applicationId: string;
  workflowVersion: "v1";
  policyVersion: "v1";
  receiptId: string;
};
export const applicationRequested = eventType("ministry/application.requested", {
  schema: staticSchema<ApplicationSignal>(),
});
export const applicationResumed = eventType("ministry/application.resume", {
  schema: staticSchema<ApplicationSignal>(),
});
export const applicationSigned = eventType("ministry/application.signed", {
  schema: staticSchema<ApplicationSignal>(),
});
export const applicationWithdrawn = eventType("ministry/application.withdrawn", {
  schema: staticSchema<ApplicationSignal>(),
});

export const requestedV2 = eventType("ministry/v2.application.requested", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});
export const resumedV2 = eventType("ministry/v2.application.resume", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});
export const signedV2 = eventType("ministry/v2.application.signed", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});
export const withdrawnV2 = eventType("ministry/v2.application.withdrawn", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});
export const reportRecorded = eventType("ministry/v2.report.recorded", {
  schema: staticSchema<
    import("./contracts.js").V2Signal & { department: import("../domain/model.js").Department }
  >(),
});
export const inquiryRequested = eventType("ministry/v2.inquiry.requested", {
  schema: staticSchema<import("./contracts.js").V2Signal & { sequence: number }>(),
});
export const departmentRequested = eventType("ministry/v2.department.requested", {
  schema: staticSchema<import("./contracts.js").WorkJob>(),
});
export const stampRequested = eventType("ministry/v2.stamp.requested", {
  schema: staticSchema<import("./contracts.js").WorkJob>(),
});
export const permitRequested = eventType("ministry/v2.permit.requested", {
  schema: staticSchema<import("./contracts.js").WorkJob>(),
});
export const completionChecked = eventType("ministry/v2.completion.checked", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});

export const applicationCompletedV2 = eventType("ministry/v2.application.completed", {
  schema: staticSchema<import("./contracts.js").V2Signal>(),
});
export const clerkScoreSchema = eventType("ministry/clerk.score.schema-valid", {
  schema: staticSchema<{ applicationId: string; scoreId: string }>(),
});
export const clerkScoreConcise = eventType("ministry/clerk.score.concise", {
  schema: staticSchema<{ applicationId: string; scoreId: string }>(),
});
export const clerkScoreClarity = eventType("ministry/clerk.score.clarity", {
  schema: staticSchema<{ applicationId: string; scoreId: string }>(),
});
