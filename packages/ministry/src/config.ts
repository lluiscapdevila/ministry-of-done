import { z } from "zod";

export function loopbackUrl(value: string): URL {
  const url = new URL(value);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("P0 accepts loopback service URLs only");
  }
  return url;
}

const localEnvironment = z.object({
  INNGEST_DEV: z.literal("1"),
  INNGEST_BASE_URL: z.string().url(),
  MINISTRY_DATABASE_URL: z.string().url(),
  MINISTRY_SCHEMA: z.string().regex(/^p[02]_[a-z0-9_]+$/),
  MINISTRY_PORT: z.coerce.number().int().min(1024).max(65535),
});

export function readLocalConfig(environment: NodeJS.ProcessEnv) {
  const config = localEnvironment.parse(environment);
  if (loopbackUrl(config.INNGEST_BASE_URL).protocol !== "http:") {
    throw new Error("P0 requires an HTTP loopback Inngest server");
  }
  if (!["postgres:", "postgresql:"].includes(loopbackUrl(config.MINISTRY_DATABASE_URL).protocol)) {
    throw new Error("P0 requires a local Postgres database");
  }
  if (environment.INNGEST_EVENT_KEY || environment.INNGEST_SIGNING_KEY) {
    throw new Error("P0 does not accept Cloud credentials");
  }
  return config;
}

export type LocalConfig = ReturnType<typeof readLocalConfig>;
