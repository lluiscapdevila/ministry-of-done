import { Inngest } from "inngest";

export const workflowPolicy = Object.freeze({
  retries: 2,
  signatureReads: 160,
  signaturePoll: "2s" as const,
  publishTimeoutMs: 3000,
  completionChecks: 3,
});
export function createDeskClient(options: {
  baseUrl?: string;
  isDev: boolean;
  eventKey?: string;
  signingKey?: string;
  signingKeyFallback?: string;
  appVersion?: string;
  observe?: (
    input: RequestInfo | URL,
    init: RequestInit | undefined,
    response: Response,
  ) => Promise<void>;
}) {
  return new Inngest({
    id: "ministry-of-done",
    baseUrl: options.baseUrl,
    isDev: options.isDev,
    eventKey: options.eventKey,
    signingKey: options.signingKey,
    signingKeyFallback: options.signingKeyFallback,
    appVersion: options.appVersion,
    fetch: async (input, init) => {
      const response = await fetch(input, {
        ...init,
        signal: AbortSignal.timeout(workflowPolicy.publishTimeoutMs),
      });
      await options.observe?.(input, init, response);
      return response;
    },
  });
}
