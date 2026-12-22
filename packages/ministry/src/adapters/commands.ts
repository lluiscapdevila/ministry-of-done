import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { MinistryCommands } from "../application/commands.js";
import { CommandError, type MinistryStore, type SessionContext } from "../application/contracts.js";
import { policyV1, type WorkflowVersion } from "../domain/model.js";
import { deskProfiles, profile } from "../ui/scenarios.js";

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
const visitorCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("request"), commandId: uuid, scenario: z.enum(deskProfiles) }),
  z.strictObject({ kind: z.literal("sign"), commandId: uuid, applicationId: uuid }),
  z.strictObject({ kind: z.literal("withdraw"), commandId: uuid, applicationId: uuid }),
  z.strictObject({ kind: z.literal("inquire"), commandId: uuid, applicationId: uuid }),
]);
const effectContext = z.strictObject({
  applicationId: uuid,
  workflowVersion: z.enum(["v1", "v2"]),
  effectName: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .max(80),
});
const workerAction = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("begin_review") }),
  z.strictObject({
    kind: z.literal("record_report"),
    department: z.enum(["records", "compliance", "legal"]),
    approved: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("finish_review") }),
  z.strictObject({ kind: z.literal("complete") }),
  z.strictObject({ kind: z.literal("expire") }),
  z.strictObject({
    kind: z.literal("fail"),
    reason: z.enum(["workflow_failed", "budget_exhausted"]),
    triggerReceiptId: uuid.optional(),
  }),
]);
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new CommandError("invalid_input");
  return result.data;
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
}
export function createCommands(store: MinistryStore, workflowVersion: WorkflowVersion = "v1") {
  const commands = new MinistryCommands(store, {
    newId: randomUUID,
    requestSettings: (scenario) => {
      if (workflowVersion === "v1" && scenario !== "standard")
        throw new CommandError("invalid_input");
      profile(scenario);
      const policy =
        scenario === "ministry-journey-v1"
          ? { ...policyV1, reviewMs: 90000, reflectionMs: 9000 }
          : policyV1;
      return { scenario, workflowVersion, policy };
    },
    digest: (value) =>
      createHash("sha256")
        .update(JSON.stringify(canonical(value)))
        .digest("hex"),
  });
  const sessionSchema = z.strictObject({ sessionId: uuid });
  return {
    createSession: () => commands.createSession(),
    snapshot: (session: SessionContext, applicationId: unknown) =>
      commands.snapshot(parse(sessionSchema, session), parse(uuid, applicationId)),
    execute: (session: SessionContext, body: unknown) =>
      commands.execute(parse(sessionSchema, session), parse(visitorCommand, body)),
    // Internal worker boundary only; this method must never be mounted as a visitor route.
    perform: (context: unknown, action: unknown) =>
      commands.perform(parse(effectContext, context), parse(workerAction, action)),
    inspect: (context: unknown) =>
      commands.inspect(
        parse(effectContext.pick({ applicationId: true, workflowVersion: true }), context),
      ),
  };
}
export type CommandApi = ReturnType<typeof createCommands>;
