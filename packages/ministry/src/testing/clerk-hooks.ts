import { appendFile, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ClerkHooks } from "../workflows/clerks.js";
import type { DeskHooks } from "./desk-hooks.js";

const settings = z.strictObject({
  fault: z.enum([
    "none",
    "invalid-output",
    "unsafe-text",
    "transient",
    "provider-error",
    "timeout",
  ]),
  variant: z.enum(["plain-v1", "formal-v1"]).optional(),
});
export function clerkHooks(directory: string | undefined, desk: DeskHooks): ClerkHooks {
  return {
    settings: async (applicationId) => {
      if (!directory) return { fault: "none" };
      try {
        return settings.parse(
          JSON.parse(await readFile(join(directory, `clerk-${applicationId}.json`), "utf8")),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return { fault: "none" };
        throw error;
      }
    },
    beforeAttribution: async (applicationId) => {
      if (!directory) return;
      try {
        await readFile(join(directory, `fail-attribution-${applicationId}.arm`));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      throw new Error("Attribution unavailable");
    },
    afterGeneration: (applicationId) => desk.pause("after-clerk-generation", applicationId),
    afterScore: async (applicationId) => {
      if (!directory) return;
      try {
        await readFile(join(directory, `fail-scores-${applicationId}.arm`));
        throw new Error("Score acknowledgement unavailable");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      try {
        await rename(
          join(directory, "lose-score-ack.arm"),
          join(directory, "lose-score-ack.fired"),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      await appendFile(
        join(directory, "score-retries.jsonl"),
        `${JSON.stringify({ applicationId })}\n`,
      );
      throw new Error("Score accepted before acknowledgement loss");
    },
  };
}
export function metadataObserver(directory: string | undefined) {
  return async (input: RequestInfo | URL, init: RequestInit | undefined, response: Response) => {
    if (!directory || !String(input).includes("/metadata") || typeof init?.body !== "string")
      return;
    const body = JSON.parse(init.body) as { target: unknown; metadata: unknown };
    await appendFile(
      join(directory, "score-wire.jsonl"),
      `${JSON.stringify({ target: body.target, metadata: body.metadata, status: response.status })}\n`,
    );
  };
}
