import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { remainingUntil, scenarioDeadline } from "./deadline.js";

function errorDetails(error: unknown): unknown {
  if (error instanceof AggregateError)
    return { message: error.message, errors: error.errors.map(errorDetails) };
  return error instanceof Error ? error.message : String(error);
}

// Only evidence/finalization is shared; each runner owns its actions and assertions.
export class ScenarioReport {
  readonly started = Date.now();
  readonly errors: unknown[] = [];
  private workElapsedMs = 0;
  private cleanupDeadline = Number.POSITIVE_INFINITY;
  constructor(
    private readonly directory: string,
    private readonly definition: { id: string },
  ) {}
  fail(error: unknown) {
    this.errors.push(error);
  }
  beginCleanup() {
    this.workElapsedMs = Date.now() - this.started;
    this.cleanupDeadline = Date.now() + 15000;
  }
  async attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      remainingUntil(this.cleanupDeadline);
      // Await bounded I/O to settle; a timer race would abandon it during teardown.
      const result = await scenarioDeadline.run(this.cleanupDeadline, work);
      try {
        remainingUntil(this.cleanupDeadline);
      } catch (error) {
        this.fail(error);
      }
      return result;
    } catch (error) {
      this.fail(error);
      return undefined;
    }
  }
  async interrupt(work: () => Promise<void>) {
    // Always attempt owned cancellation, even after evidence collection exhausts its budget.
    try {
      await work();
    } catch (error) {
      this.fail(error);
    }
  }
  async write(details: Record<string, unknown>) {
    // Always try to write even if collection/cleanup exhausted its separate budget.
    try {
      await writeFile(
        join(this.directory, `${this.definition.id}.json`),
        JSON.stringify(
          {
            definition: this.definition,
            ...details,
            elapsedMs: Date.now() - this.started,
            workElapsedMs: this.workElapsedMs,
            finalizationMs: Date.now() - this.started - this.workElapsedMs,
            passed: this.errors.length === 0,
            error: this.errors[0] instanceof Error ? this.errors[0].message : this.errors[0],
            finalizationErrors: this.errors
              .slice(1)
              .map((error) => (error instanceof Error ? error.message : String(error))),
            failures: this.errors.map(errorDetails),
          },
          null,
          2,
        ),
      );
    } catch (error) {
      this.fail(error);
    }
    if (this.errors.length === 1) throw this.errors[0];
    if (this.errors.length > 1)
      throw new AggregateError(this.errors, String(this.errors[0]), { cause: this.errors[0] });
  }
}
