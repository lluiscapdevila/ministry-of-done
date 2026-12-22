import { z } from "zod";

const secret = z
  .string()
  .min(20)
  .max(4096)
  .refine((value) => !value.startsWith("REPLACE_"));
const database = z.object({
  MINISTRY_DATABASE_URL: z.string().url(),
  MINISTRY_DATABASE_CA: z.string().min(1).optional(),
});
// Render's internal Postgres endpoint cannot verify the server identity.
function checkRenderDatabase(environment: NodeJS.ProcessEnv, url: URL) {
  const host = environment.MINISTRY_RENDER_DATABASE_HOST;
  if (environment.RENDER !== "true" && host === undefined) return;
  if (environment.IS_PULL_REQUEST === "true") throw new Error("render_preview_forbidden");
  if (!host?.endsWith(".render.com") || url.hostname !== host || !url.password)
    throw new Error("render_external_postgres_host_required");
}

export function readDatabaseConfig(environment: NodeJS.ProcessEnv, migration = false) {
  const value = database.parse({
    ...environment,
    MINISTRY_DATABASE_URL: migration
      ? environment.MINISTRY_MIGRATION_DATABASE_URL
      : environment.MINISTRY_DATABASE_URL,
  });
  const url = new URL(value.MINISTRY_DATABASE_URL);
  checkRenderDatabase(environment, url);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    url.password === "REPLACE_SECRET" ||
    url.pathname.length < 2 ||
    url.search ||
    url.hash
  )
    throw new Error("database_url_requires_host_user_database_without_query_options");
  if (
    environment.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    environment.PGSSLMODE ||
    environment.PGSSLROOTCERT ||
    environment.PGSSLCERT ||
    environment.PGSSLKEY
  )
    throw new Error("ambient_database_tls_override_forbidden");
  return {
    connectionString: value.MINISTRY_DATABASE_URL,
    ssl: {
      rejectUnauthorized: true as const,
      ...(value.MINISTRY_DATABASE_CA ? { ca: value.MINISTRY_DATABASE_CA } : {}),
    },
    max: 12,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
    idle_in_transaction_session_timeout: 15000,
  };
}
const cloud = z.object({
  MINISTRY_MODE: z.literal("cloud"),
  MINISTRY_PUBLIC_ORIGIN: z.string().url(),
  MINISTRY_DEPLOYMENT_ID: z.string().regex(/^[a-f0-9]{40}$/),
  MINISTRY_INSTANCE_ID: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,80}$/)
    .refine((value) => !value.startsWith("REPLACE_")),
  MINISTRY_ACCEPT_INTAKE: z.enum(["true", "false"]).default("false"),
  MINISTRY_PORT: z.coerce.number().int().min(1024).max(65535).default(8080),
  INNGEST_EVENT_KEY: secret,
  INNGEST_SIGNING_KEY: secret,
  INNGEST_SIGNING_KEY_FALLBACK: secret.optional(),
});
export function readCloudConfig(environment: NodeJS.ProcessEnv) {
  const config = cloud.parse(environment);
  if (environment.MINISTRY_MIGRATION_DATABASE_URL)
    throw new Error("migration_credentials_forbidden_in_runtime");
  // SDK ambient endpoint/dev overrides must not redirect production credentials.
  const allowed = new Set([
    "INNGEST_EVENT_KEY",
    "INNGEST_SIGNING_KEY",
    "INNGEST_SIGNING_KEY_FALLBACK",
  ]);
  if (
    Object.keys(environment).some(
      (key) => key.startsWith("INNGEST_") && !allowed.has(key) && environment[key] !== undefined,
    )
  )
    throw new Error("ambient_inngest_override_forbidden");
  if (
    environment.MINISTRY_LOCAL_TRANSPORT ||
    environment.MINISTRY_TEST_HOOK_DIR ||
    environment.MINISTRY_TEST_DATABASE_URL ||
    environment.MINISTRY_TEST_WORKERS ||
    environment.MINISTRY_SCHEMA ||
    environment.MINISTRY_WORKFLOW_VERSION
  )
    throw new Error("local_override_forbidden");
  if (
    [
      "BRANCH_NAME",
      "VERCEL_GIT_COMMIT_REF",
      "BRANCH",
      "CF_PAGES_BRANCH",
      "RENDER_GIT_BRANCH",
      "RAILWAY_GIT_BRANCH",
    ].some((key) => environment[key])
  )
    throw new Error("implicit_branch_environment_forbidden");
  checkCloudOrigin(config.MINISTRY_PUBLIC_ORIGIN);
  return { ...config, database: readDatabaseConfig(environment), schema: "ministry" as const };
}

export function checkCloudOrigin(value: string) {
  const origin = new URL(value);
  if (
    origin.protocol !== "https:" ||
    origin.origin !== value ||
    ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
  )
    throw new Error("public_origin_requires_canonical_https_origin");
}
