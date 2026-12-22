import { Middleware, NonRetriableError } from "inngest";
import { z } from "zod";
import type { JourneyLog, Observation } from "../adapters/postgres/journey.js";
import type { ExecutionKind } from "../ui/journey-contracts.js";

const input = z.object({
  applicationId: z.string().uuid(),
  job: z.string().max(20).optional(),
  department: z.string().max(20).optional(),
});
type Context = Middleware.WrapStepArgs["ctx"];
type Function = Middleware.WrapStepArgs["fn"];
type Step = Middleware.WrapStepArgs["stepInfo"];
export function journeyObserver(log: JourneyLog): Middleware.Class {
  function observation<K extends ExecutionKind>(
    ctx: Context,
    fn: Function,
    kind: K,
    step?: Step,
    detail: Record<string, unknown> = {},
  ) {
    if (step?.options.id.startsWith("check-") || step?.options.id.startsWith("wait-evidence-"))
      return;
    const parsed = input.safeParse(ctx.event.data);
    if (!parsed.success) return;
    const row: Observation & { kind: K } = {
      applicationId: parsed.data.applicationId,
      runId: ctx.runId,
      functionId: fn.id(),
      stepId: step?.options.id ?? "",
      kind,
      attempt: ctx.attempt,
      detail: {
        stepType: step?.stepType ?? null,
        memoized: step?.memoized ?? false,
        job: parsed.data.job,
        department: parsed.data.department,
        ...detail,
      },
    };
    return row;
  }
  return class JourneyObserver extends Middleware.BaseMiddleware {
    readonly id = "ministry-journey-evidence";
    private readonly pending: (Observation & { kind: "returned" })[] = [];
    private async record(
      ctx: Context,
      fn: Function,
      kind: ExecutionKind,
      step?: Step,
      detail: Record<string, unknown> = {},
    ) {
      const row = observation(ctx, fn, kind, step, detail);
      if (row) await log.record(row);
    }
    async wrapRequest({ next }: Middleware.WrapRequestArgs) {
      // Middleware instances are request-scoped. I/O inside wrapStep disrupts parallel discovery.
      try {
        return await next();
      } finally {
        await log.recordReturns(this.pending);
      }
    }
    async wrapFunctionHandler({ ctx, fn, next }: Middleware.WrapFunctionHandlerArgs) {
      await this.record(ctx, fn, "run");
      return next();
    }
    async wrapStepHandler({ ctx, fn, stepInfo, next }: Middleware.WrapStepHandlerArgs) {
      await this.record(ctx, fn, "started", stepInfo);
      try {
        const output = await next();
        await this.record(ctx, fn, "completed", stepInfo);
        return output;
      } catch (error) {
        await this.record(ctx, fn, "error", stepInfo, {
          final: error instanceof NonRetriableError,
        });
        throw error;
      }
    }
    async wrapStep({ ctx, fn, stepInfo, next }: Middleware.WrapStepArgs) {
      const result = await next();
      const row = observation(ctx, fn, "returned", stepInfo, {
        matched: stepInfo.stepType === "waitForEvent" && result !== null,
      });
      if (row) this.pending.push(row);
      return result;
    }
  };
}
