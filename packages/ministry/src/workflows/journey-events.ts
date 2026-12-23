import { eventType, staticSchema } from "inngest";
import { z } from "zod";
import { departmentSchema, v2SignalSchema } from "./contracts.js";

export const journeyInput = v2SignalSchema
  .extend({
    _inngest: z.record(z.string(), z.unknown()).optional(),
    department: departmentSchema.default("records"),
    job: z.enum(["first", "routine", "minister", "other"]).default("first"),
    sequence: z.number().int().min(1).max(5).default(1),
  })
  .transform(({ _inngest, ...value }) => value);
export type JourneyInput = z.infer<typeof journeyInput>;
export function stampKey({ department, job }: JourneyInput) {
  return `journey-${department}-${job}`;
}
export const journeyDepartment = eventType("ministry/journey.department", {
  schema: staticSchema<JourneyInput>(),
});
export const journeyStamp = eventType("ministry/journey.stamp", {
  schema: staticSchema<JourneyInput>(),
});
export const journeyPermit = eventType("ministry/journey.permit", {
  schema: staticSchema<JourneyInput>(),
});
export const journeyInquiry = eventType("ministry/journey.inquiry", {
  schema: staticSchema<JourneyInput>(),
});
export const journeyArchive = eventType("ministry/journey.archive", {
  schema: staticSchema<JourneyInput>(),
});
export const journeyNotice = eventType("ministry/journey.notice", {
  schema: staticSchema<JourneyInput>(),
});
