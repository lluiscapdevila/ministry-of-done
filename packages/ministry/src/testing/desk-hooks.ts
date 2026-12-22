import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Test-only files, armed by the local harness. No HTTP route or visitor payload enables them.
export class DeskHooks {
  constructor(private readonly directory?: string) {}
  async beforePublish(applicationId: string, topic: string) {
    if (!this.directory) return;
    const name = topic.endsWith("application.signed")
      ? "lose-signature-signal"
      : topic === "ministry/v2.report.recorded"
        ? "lose-report-signal"
        : undefined;
    if (!name) return;
    let target: string;
    try {
      target = await readFile(join(this.directory, `${name}.arm`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (target === applicationId || target === "next")
      throw new Error("Signal transport unavailable in local fixture");
  }
  async assessment(applicationId: string) {
    if (!this.directory) return;
    try {
      await readFile(join(this.directory, "fail-assessment.arm"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    await appendFile(
      join(this.directory, "assessment-attempts.jsonl"),
      `${JSON.stringify({ applicationId })}\n`,
    );
    throw new Error("Deterministic local assessment failure");
  }
  async pause(name: string, applicationId: string) {
    if (!this.directory) return;
    const base = join(this.directory, name);
    try {
      await rename(`${base}.arm`, `${base}.fired`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    // Publish complete JSON: polling readers must not observe a write in progress.
    await writeFile(`${base}.ready.pending`, JSON.stringify({ applicationId }));
    await rename(`${base}.ready.pending`, `${base}.ready`);
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try {
        await readFile(`${base}.release`);
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      await delay(50);
    }
    throw new Error("Test hook deadline exceeded");
  }
  async afterPublish(id: string, topic: string) {
    if (!this.directory || topic !== "ministry/application.requested") return;
    const base = join(this.directory, "lose-publication-ack");
    try {
      await rename(`${base}.arm`, `${base}.fired`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    await writeFile(`${base}.ready.pending`, JSON.stringify({ id }));
    await rename(`${base}.ready.pending`, `${base}.ready`);
    throw new Error("Simulated acknowledgement loss after real event acceptance");
  }
  async waited(applicationId: string, matched: boolean) {
    if (this.directory)
      await appendFile(
        join(this.directory, "waits.jsonl"),
        `${JSON.stringify({ applicationId, matched })}\n`,
      );
    return { matched };
  }
}
