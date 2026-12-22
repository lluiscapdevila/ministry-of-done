import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { root } from "./local-services.js";

// Amortize dependency file reads across cold app processes. Connect locates its worker
// thread relative to the installed SDK. Our asset paths also need their original URL.
export async function withLocalWorkers(run: (directory: string) => Promise<void>) {
  const app = join(root, "packages/ministry");
  const base = join(app, ".local");
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(join(base, "workers-"));
  try {
    await build({
      entryPoints: [join(app, "dist/index.js"), join(app, "dist/desk.js")],
      outdir: directory,
      bundle: true,
      platform: "node",
      target: "node22",
      format: "esm",
      conditions: ["node"],
      external: ["inngest/connect", join(app, "dist/runtime/paths.js")],
      banner: {
        js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
      },
    });
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
