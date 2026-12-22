import { preparePackagedConfig } from "./runtime/packaged-config.js";

try {
  // Reject invalid deployments before loading the worker and database dependencies.
  const config = await preparePackagedConfig(process.env);
  const { startCloud } = await import("./runtime/cloud.js");
  await startCloud(config);
} catch {
  console.error(
    JSON.stringify({
      component: "runtime",
      status: "startup_failed",
      hint: "Check release configuration, migrations and worker connectivity",
    }),
  );
  process.exit(1);
}
