import {
  type Clerk,
  ClerkFailure,
  type ClerkOutput,
  type ClerkStore,
  clerkLimits,
  type Explanation,
} from "./clerk-contracts.js";

export class ClerkService {
  constructor(
    private readonly store: ClerkStore,
    private readonly clerk: Clerk,
    private readonly validate: (value: unknown) => ClerkOutput | null,
  ) {}
  async generate(explanation: Explanation) {
    const claim = await this.store.claim(
      explanation.id,
      explanation.originalRunId,
      this.clerk.mode,
      this.clerk.maxCostMicros,
    );
    if (claim.state !== "started") return claim;
    let output: ClerkOutput | null = null;
    let failure: ClerkFailure | null = null;
    try {
      const value = await boundedCall(this.clerk, {
        explanationId: explanation.id,
        variant: explanation.variant,
        facts: explanation.facts,
        attempt: claim.ordinal,
      });
      output = this.validate(value);
      if (!output) failure = new ClerkFailure("invalid_output");
    } catch (error) {
      failure = error instanceof ClerkFailure ? error : new ClerkFailure("provider_error");
    }
    const retryable = failure?.code === "provider_error" && claim.ordinal < clerkLimits.attempts;
    const committed = await this.store.finish(explanation.id, claim.id, {
      output,
      failure: failure?.code ?? null,
      retryable,
    });
    if (!committed) throw new Error("Clerk attempt lost its lease");
    if (retryable) throw failure;
    return { state: "finished" as const, explanation: await this.store.load(explanation.id) };
  }
}
async function boundedCall(clerk: Clerk, input: Parameters<Clerk["explain"]>[0]) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ClerkFailure("timeout_uncertain"));
    }, clerkLimits.timeoutMs);
  });
  try {
    return await Promise.race([clerk.explain(input, controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
