export function remainingUntil(deadline: number, now = Date.now()): number {
  const remaining = deadline - now;
  if (remaining <= 0) throw new Error("Scenario exceeded its overall deadline");
  return remaining;
}

export async function beforeDeadline<T>(deadline: number, pending: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Scenario exceeded its overall deadline")),
          remainingUntil(deadline),
        );
      }),
    ]);
    remainingUntil(deadline);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

// Interrupt owned work, then drain it before the caller can close its storage.
export async function runBefore<T>(
  deadline: number,
  work: () => Promise<T>,
  interrupt: () => Promise<void>,
  drainMs = 10000,
): Promise<T> {
  const pending = Promise.resolve().then(() => {
    remainingUntil(deadline);
    return work();
  });
  try {
    return await beforeDeadline(deadline, pending);
  } catch (error) {
    const errors = [error],
      drainDeadline = Date.now() + drainMs;
    for (const task of [Promise.resolve().then(interrupt), pending]) {
      try {
        await beforeDeadline<unknown>(drainDeadline, task);
      } catch (secondary) {
        if (secondary !== error) errors.push(secondary);
      }
    }
    if (errors.length > 1)
      throw new AggregateError(errors, error instanceof Error ? error.message : String(error), {
        cause: error,
      });
    throw error;
  }
}

import { AsyncLocalStorage } from "node:async_hooks";

// Test tooling only: nested polling and late continuations keep the same absolute budget.
export const scenarioDeadline = new AsyncLocalStorage<number>();

export function remainingInScenario(maximum: number): number {
  return Math.min(maximum, remainingUntil(scenarioDeadline.getStore() ?? Number.POSITIVE_INFINITY));
}
