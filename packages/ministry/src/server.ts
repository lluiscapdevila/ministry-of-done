import type { StartupPhase } from "./runtime/cloud.js";
import { preparePackagedConfig } from "./runtime/packaged-config.js";

let phase: "configuration" | "dependencies" | StartupPhase = "configuration";
try {
  // Reject invalid deployments before loading the worker and database dependencies.
  const config = await preparePackagedConfig(process.env);
  phase = "dependencies";
  const { startCloud } = await import("./runtime/cloud.js");
  await startCloud(config, (step) => {
    phase = step;
  });
} catch {
  console.error(
    JSON.stringify({
      component: "runtime",
      status: "startup_failed",
      phase,
      hint: "Check release configuration, migrations and worker connectivity",
    }),
  );
  process.exit(1);
}
