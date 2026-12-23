import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { command, root } from "./local-services.js";

const target = join(root, ".local/release-app");
if (process.versions.node !== "22.23.5") throw new Error("Use Node 22.23.5");
await command(join(root, "node_modules/.bin/tsc"), ["-b"]);
// pnpm 9 deploy resolves dependencies again. Build an isolated workspace from the frozen graph.
const local = join(root, ".local");
await mkdir(local, { recursive: true });
const staging = await mkdtemp(join(local, "pack-"));
const app = "packages/ministry";
const bundle = join(staging, app);
try {
  await mkdir(bundle, { recursive: true });
  for (const name of [
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    `${app}/package.json`,
  ])
    await cp(join(root, name), join(staging, name));
  const { files }: { files: string[] } = JSON.parse(
    await readFile(join(bundle, "package.json"), "utf8"),
  );
  for (const entry of files) {
    const paths = entry === "dist" ? await compiledFiles() : [entry];
    for (const path of paths) await cp(join(root, app, path), join(bundle, path));
  }
  // Keep dependency links inside the movable app. Node needs no optional compiler or edge adapters.
  await command(
    "pnpm",
    [
      "--dir",
      staging,
      "--filter",
      "@ministry/app",
      "install",
      "--offline",
      "--frozen-lockfile",
      "--prod",
      "--no-optional",
      `--virtual-store-dir=${app}/node_modules/.pnpm`,
    ],
    { timeoutMs: 180000 },
  );
  await finalize(bundle);
  await rm(target, { recursive: true, force: true });
  await rename(bundle, target);
} finally {
  await rm(staging, { recursive: true, force: true });
}
console.log(`Local release package: ${target}`);

async function finalize(bundle: string) {
  const releaseFiles = ["LICENSE", "THIRD_PARTY_NOTICES.md", "pnpm-lock.yaml"];
  for (const name of ["migrations", ...releaseFiles])
    await cp(join(root, name), join(bundle, name), { recursive: true });
  let revision = process.env.MINISTRY_BUILD_REVISION ?? null,
    dirty: boolean | null = null;
  if (!revision) {
    try {
      revision = await command("git", ["rev-parse", "HEAD"], { quiet: true });
      dirty = !!(await command("git", ["status", "--porcelain"], { quiet: true }));
    } catch {
      revision = null;
    }
  }
  if (revision && !/^[a-f0-9]{40}$/.test(revision))
    throw new Error("Build revision must be a full Git SHA");
  const paths = ["package.json", ...releaseFiles];
  for (const directory of ["dist", "src/ui", "migrations"])
    for (const entry of await readdir(join(bundle, directory), {
      recursive: true,
      withFileTypes: true,
    }))
      if (entry.isFile()) paths.push(join(entry.parentPath, entry.name).slice(bundle.length + 1));
  const hashes: Record<string, string> = {};
  for (const path of paths.sort())
    hashes[path] = createHash("sha256")
      .update(await readFile(join(bundle, path)))
      .digest("hex");
  await writeFile(
    join(bundle, "release-manifest.json"),
    `${JSON.stringify(
      {
        revision,
        dirty,
        node: process.versions.node,
        mode: "fixture",
        cloudVerified: false,
        files: hashes,
      },
      null,
      2,
    )}\n`,
  );
}

async function compiledFiles() {
  // Incremental builds can leave output behind for deleted or renamed modules.
  const sources = await readdir(join(root, app, "src"), { recursive: true });
  return sources
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".d.ts"))
    .flatMap((path) => [".js", ".d.ts"].map((ext) => join("dist", path.slice(0, -3) + ext)));
}
