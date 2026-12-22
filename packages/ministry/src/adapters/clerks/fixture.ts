import { z } from "zod";
import {
  type Clerk,
  ClerkFailure,
  type ClerkFault,
  type ClerkOutput,
  type ClerkVariant,
  clerkLimits,
} from "../../application/clerk-contracts.js";

export const prompts: Record<ClerkVariant, { version: string; instruction: string }> =
  Object.freeze({
    "plain-v1": {
      version: "plain-v1",
      instruction:
        "Explain the supplied completion facts plainly in at most 160 characters. Return only a JSON object with text. Do not invent actions or permissions.",
    },
    "formal-v1": {
      version: "formal-v1",
      instruction:
        "Explain the supplied completion facts in the voice of a meticulous ministry clerk, in at most 600 characters. Return only a JSON object with text. Do not invent actions or permissions.",
    },
  });
const outputSchema = z.strictObject({ text: z.string().trim().min(1).max(clerkLimits.maxText) });
export function validateClerkOutput(value: unknown): ClerkOutput | null {
  const parsed = outputSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
export function fixtureClerk(faultFor: (id: string) => Promise<ClerkFault>): Clerk {
  return {
    mode: "fixture",
    maxCostMicros: 0,
    async explain(input, signal) {
      const fault = await faultFor(input.explanationId);
      signal.throwIfAborted();
      if (fault === "timeout")
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(new ClerkFailure("timeout_uncertain")), {
            once: true,
          }),
        );
      if (fault === "provider-error" || (fault === "transient" && input.attempt === 1))
        throw new ClerkFailure("provider_error");
      if (fault === "invalid-output") return { text: "Permission granted", approved: true };
      if (fault === "unsafe-text")
        return { text: 'Completed. <img src=x onerror="window.clerkExecuted=true">' };
      const names = input.facts.departments.join(", ");
      return {
        text:
          input.variant === "plain-v1"
            ? `Completed after ${input.facts.reportCount} department reports (${names}), your signature, and reflection.`
            : `The Ministry hereby records that this application is completed. Reports from ${names}, the visitor's signature, and the required period of reflection are recorded in the application. This explanation describes the result; it grants no additional authority.`,
      };
    },
  };
}
// Deliberately no network transport: a provider and bounded price policy are still unconfigured.
export function disabledLiveClerk(): Clerk {
  return {
    mode: "live",
    maxCostMicros: null,
    async explain() {
      throw new ClerkFailure("live_disabled");
    },
  };
}
