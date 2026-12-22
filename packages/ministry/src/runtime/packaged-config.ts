import { readFile } from "node:fs/promises";
import { readCloudConfig } from "./release-config.js";

function renderWorker(env: NodeJS.ProcessEnv) {
  if (env.IS_PULL_REQUEST !== "false") throw new Error("render_preview_forbidden");
  // Image deploys have no branch. A Git deployment must identify this exact main revision.
  if (env.RENDER_GIT_BRANCH && (env.RENDER_GIT_BRANCH !== "main" || !env.RENDER_GIT_COMMIT))
    throw new Error("render_branch_forbidden");
  if (env.RENDER_GIT_COMMIT && env.RENDER_GIT_COMMIT !== env.MINISTRY_DEPLOYMENT_ID)
    throw new Error("render_revision_mismatch");
  return {
    ...env,
    MINISTRY_INSTANCE_ID: env.RENDER_INSTANCE_ID,
    RENDER_GIT_BRANCH: undefined,
  };
}

export async function preparePackagedConfig(environment: NodeJS.ProcessEnv) {
  const render = environment.RENDER === "true";
  const config = readCloudConfig(render ? renderWorker(environment) : environment);
  const manifest = JSON.parse(
    await readFile(new URL("../../release-manifest.json", import.meta.url), "utf8"),
  );
  // A Docker build from git archive has no .git directory and records dirty as null.
  if (
    manifest.revision !== config.MINISTRY_DEPLOYMENT_ID ||
    manifest.mode !== "fixture" ||
    (manifest.dirty !== false && manifest.dirty !== null)
  )
    throw new Error("release_manifest_mismatch");
  // The SDK reads process.env independently. Clear only verified metadata before importing it.
  if (render) delete environment.RENDER_GIT_BRANCH;
  return config;
}
