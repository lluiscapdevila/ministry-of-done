import type { Department } from "../domain/model.js";

export const clerkLimits = Object.freeze({
  attempts: 2,
  timeoutMs: 1000,
  leaseMs: 5000,
  deadlineMs: 60000,
  maxText: 600,
  conciseText: 160,
  fixtureCalls: 100,
  liveMicros: 0,
});
export const clerkVariants = ["plain-v1", "formal-v1"] as const;
export type ClerkVariant = (typeof clerkVariants)[number];
export type ClerkMode = "fixture" | "live";
export type ClerkFacts = {
  status: "completed";
  departments: readonly Department[];
  reportCount: number;
};
export type ClerkOutput = { text: string };
export type ClerkFault =
  | "none"
  | "invalid-output"
  | "unsafe-text"
  | "transient"
  | "provider-error"
  | "timeout";
export type ClerkFailureCode =
  | "invalid_output"
  | "provider_error"
  | "timeout_uncertain"
  | "budget_exhausted"
  | "live_disabled"
  | "workflow_failed"
  | "deadline_elapsed";
export class ClerkFailure extends Error {
  constructor(readonly code: ClerkFailureCode) {
    super(code);
  }
}
export interface Clerk {
  readonly mode: ClerkMode;
  readonly maxCostMicros: number | null;
  explain(
    input: { explanationId: string; variant: ClerkVariant; facts: ClerkFacts; attempt: number },
    signal: AbortSignal,
  ): Promise<unknown>;
}
export type Explanation = {
  id: string;
  applicationId: string;
  originalRunId: string;
  variant: ClerkVariant;
  experimentVersion: "clerk-v1";
  mode: ClerkMode;
  facts: ClerkFacts;
  fixture: ClerkFault;
  status: "pending" | "ready" | "failed";
  output: ClerkOutput | null;
  failure: ClerkFailureCode | null;
  attributionFailed: boolean;
  experimentRef: { experimentName: string; variant: string } | null;
};
export type ClerkClaim =
  | { state: "started"; id: string; ordinal: number }
  | { state: "busy"; retryAt: Date }
  | { state: "finished"; explanation: Explanation };
export interface ClerkStore {
  prepare(
    applicationId: string,
    runId: string,
    fixture: ClerkFault,
    variant?: ClerkVariant,
  ): Promise<Explanation>;
  load(id: string): Promise<Explanation>;
  claim(
    id: string,
    runId: string,
    mode: ClerkMode,
    maxCostMicros: number | null,
  ): Promise<ClerkClaim>;
  finish(
    id: string,
    attemptId: string,
    result: { output: ClerkOutput | null; failure: ClerkFailureCode | null; retryable: boolean },
  ): Promise<boolean>;
  fail(id: string, runId: string, reason: ClerkFailureCode): Promise<void>;
}
