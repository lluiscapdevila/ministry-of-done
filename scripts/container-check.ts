import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, root } from "./local-services.js";

const render = process.argv[2] === "--render";
if (process.argv.length !== (render ? 3 : 2)) throw new Error("Expected no arguments or --render");
const platform = render ? ["--platform", "linux/amd64"] : [];

if (await command("git", ["status", "--porcelain"], { quiet: true }))
  throw new Error("Commit local changes before checking the release image");
const revision = await command("git", ["rev-parse", "HEAD"], { quiet: true });
const context =
  process.env.MINISTRY_DOCKER_CONTEXT ??
  (await command("docker", ["context", "show"], { quiet: true }));
const endpoint = await command(
  "docker",
  ["context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}"],
  { quiet: true },
);
if (!endpoint.startsWith("unix://"))
  throw new Error("Container check requires a local Unix-socket engine");
const name = `ministry-check-${randomUUID()}`;
const evidence = join(root, ".local", name);
await mkdir(evidence, { recursive: true });
async function docker(args: string[], timeoutMs = 60000) {
  try {
    const result = await command("docker", ["--context", context, ...args], {
      quiet: true,
      timeoutMs,
    });
    await appendFile(join(evidence, "docker.log"), `${result}\n`);
    return result;
  } catch (error) {
    await appendFile(join(evidence, "docker.log"), `${String(error)}\n`);
    throw error;
  }
}
const source = await mkdtemp(join(tmpdir(), "ministry-container-"));
const containers: string[] = [];
async function run(image: string, suffix: string, args: string[] = [], program: string[] = []) {
  const container = `${name}-${suffix}`;
  await docker([
    "create",
    ...platform,
    "--pull=never",
    "--name",
    container,
    "--network",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    ...args,
    image,
    ...program,
  ]);
  containers.push(container);
  await docker(["start", container]);
  const exitCode = Number(await docker(["wait", container], 30000));
  return { exitCode, output: await docker(["logs", container]) };
}
try {
  const engine = JSON.parse(await docker(["version", "--format", "{{json .Server}}"]));
  await command("git", ["archive", `--output=${join(source, "source.tar")}`, revision]);
  await command("tar", ["-xf", join(source, "source.tar"), "-C", source]);
  const tag = `ministry-of-done:${render ? "render-amd64" : "local"}-${revision.slice(0, 12)}`;
  console.log(`Building ${tag} from a clean archive; log: ${evidence}`);
  await docker(
    [
      "build",
      ...platform,
      "--load",
      "--build-arg",
      `REVISION=${revision}`,
      "--label",
      `org.opencontainers.image.revision=${revision}`,
      "--tag",
      tag,
      source,
    ],
    600000,
  );
  const [image] = JSON.parse(await docker(["image", "inspect", tag]));
  assert.equal(image.Config.User, "node");
  assert.deepEqual(image.Config.Cmd, ["node", "dist/server.js"]);
  assert.equal(image.Config.Labels["org.opencontainers.image.revision"], revision);
  assert.match(JSON.stringify(image.Config.Healthcheck), /healthz/);
  assert.equal(image.Os, "linux");
  if (render) assert.equal(image.Architecture, "amd64");
  const probe = await run(
    image.Id,
    "package",
    ["--entrypoint", "node", ...(render ? ["--env", "RENDER=true"] : [])],
    [
      "--input-type=module",
      "--eval",
      await readFile(join(source, "scripts/container-probe.mjs"), "utf8"),
    ],
  );
  assert.equal(probe.exitCode, 0, probe.output);
  const result = JSON.parse(probe.output);
  assert.equal(result.revision, revision);
  if (render) {
    assert.equal(result.arch, "x64");
    assert.equal(result.renderRoutingChecked, true);
  }
  const startup = await run(image.Id, "startup");
  assert.equal(startup.exitCode, 1, startup.output);
  assert.equal(JSON.parse(startup.output).status, "startup_failed");
  await writeFile(
    join(evidence, "result.json"),
    `${JSON.stringify(
      {
        revision,
        context,
        endpoint,
        tag,
        imageId: image.Id,
        architecture: image.Architecture,
        os: image.Os,
        engine,
        checks: [
          "image configuration",
          render ? "isolated AMD64 package and Render SDK routing" : "isolated non-root package",
          "closed unconfigured entrypoint",
        ],
        package: result,
        cloudVerified: false,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`PASS local image build and 3 container checks: ${image.Id}. Evidence: ${evidence}`);
} finally {
  try {
    if (containers.length) await docker(["rm", "--force", ...containers]);
  } finally {
    await rm(source, { recursive: true, force: true });
  }
}
