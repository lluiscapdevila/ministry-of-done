import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { command, LocalServices, root } from "./local-services.js";
import { withLocalWorkers } from "./local-workers.js";

if (process.versions.node !== "22.23.5") throw new Error("Use the pinned Node 22.23.5 runtime");
const unitTests = (await readdir(join(root, "tests"), { recursive: true }))
  .filter((path) => path.endsWith(".test.ts"))
  .map((path) => join(root, "tests", path));
for (const [program, args] of [
  [join(root, "node_modules/.bin/biome"), ["check", "."]],
  [join(root, "node_modules/.bin/tsc"), ["-b"]],
  [process.execPath, ["--import", "tsx", "scripts/boundaries.ts"]],
  [process.execPath, ["--import", "tsx", "--test", ...unitTests]],
] as const)
  await command(program, [...args], { timeoutMs: 300000 });

await withLocalWorkers(async (directory) => {
  // Match CI's one loopback database. Each harness still owns its schemas and processes.
  const database = process.env.MINISTRY_TEST_DATABASE_URL
    ? undefined
    : await new LocalServices().start({ workflows: false });
  try {
    const env = {
      ...process.env,
      MINISTRY_TEST_WORKERS: directory,
      MINISTRY_TEST_DATABASE_URL: database?.databaseUrl ?? process.env.MINISTRY_TEST_DATABASE_URL,
    };
    async function run(...files: string[]) {
      for (const file of files) {
        const flags = file.startsWith("tests/") ? ["--test"] : [];
        await command(process.execPath, ["--import", "tsx", ...flags, file], {
          env,
          timeoutMs:
            file === "tests/departments.integration.ts" || file === "tests/journey.integration.ts"
              ? 600000
              : 300000,
        });
      }
    }

    await run(
      "scripts/postgres-check.ts",
      "scripts/scenarios.ts",
      "tests/delivery.integration.ts",
      "tests/admission.integration.ts",
      "tests/departments-postgres.integration.ts",
      "tests/clerks-postgres.integration.ts",
      "tests/dossier-postgres.integration.ts",
    );
    // Two isolated workflow suites at most. Wait for both to clean up even if one fails.
    const results = await Promise.allSettled([
      run("tests/departments.integration.ts"),
      run(
        "tests/desk.integration.ts",
        "tests/clerks.integration.ts",
        "tests/playable-desk.integration.ts",
      ),
    ]);
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length)
      throw new AggregateError(
        failures.map((result) => result.reason),
        "Workflow checks failed",
      );

    // Journey timing samples database-wide counters and must have the database to itself.
    await run(
      "tests/journey.integration.ts",
      "tests/release-postgres.integration.ts",
      "tests/release-connect.integration.ts",
      "scripts/release-pack.ts",
      "tests/release-package.integration.ts",
    );
  } finally {
    await database?.close();
  }
});
console.log(
  "PASS local checks: P0 compatibility, P1 domain/Postgres, P2 delivery/Dev Server/Chromium, P3 departments/controls, P4 fixture clerks/evaluation attribution, P5 dossier/Chromium/five visitors, default twelve-primitive journey/recovery, P6 release package/local Connect/restore. SEPARATE image gate: pnpm check:container. DEFERRED Cloud, public deployment and live-model gates.",
);
