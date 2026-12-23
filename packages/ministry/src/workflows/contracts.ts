import { NonRetriableError } from "inngest";
import { z } from "zod";
import { policyV1 } from "../domain/model.js";

export const v2SignalSchema = z.strictObject({
  applicationId: z.string().uuid(),
  workflowVersion: z.literal("v2"),
  policyVersion: z.literal("v1"),
  receiptId: z.string().uuid(),
});
export const departmentSchema = z.enum(policyV1.requiredDepartments);
export const reportSchema = v2SignalSchema.extend({ department: departmentSchema });
export const inquirySchema = v2SignalSchema.extend({ sequence: z.number().int().min(1).max(20) });
export const jobSchema = v2SignalSchema
  .extend({
    // Native invoke adds transport metadata; discard it before passing business data onward.
    _inngest: z.record(z.string(), z.unknown()).optional(),
    department: departmentSchema,
    sessionKey: z.string().uuid(),
    jobKey: z.enum(["assessment", "demo-blocker", "demo-routine", "demo-minister", "demo-other"]),
    minister: z.boolean(),
  })
  .transform(({ _inngest, ...job }) => job);
export type V2Signal = z.infer<typeof v2SignalSchema>;
export type WorkJob = z.infer<typeof jobSchema>;
export const correlationV2 =
  "event.data.applicationId == async.data.applicationId && event.data.workflowVersion == async.data.workflowVersion && event.data.policyVersion == async.data.policyVersion";
export function parseEvent<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new NonRetriableError(`Invalid workflow input: ${JSON.stringify(parsed.error.issues)}`);
  return parsed.data;
}
