import { Inngest } from "inngest";
import { scoreMiddleware } from "inngest/experimental";
import type { LocalConfig } from "../config.js";

export type MinistryClient = Inngest<{
  id: "ministry-of-done-p0";
  middleware: [ReturnType<typeof scoreMiddleware>];
}>;

export function createLocalClient(config: LocalConfig): MinistryClient {
  return new Inngest({
    id: "ministry-of-done-p0",
    baseUrl: config.INNGEST_BASE_URL,
    middleware: [scoreMiddleware()],
  });
}
