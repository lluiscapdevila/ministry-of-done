import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = await realpath(process.cwd());
assert.equal(root, "/app");
assert.notEqual(process.getuid(), 0);
const manifest = JSON.parse(await readFile("release-manifest.json", "utf8"));
assert.equal(process.versions.node, "22.23.5");
assert.equal(manifest.cloudVerified, false);
assert.equal(manifest.mode, "fixture");
for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
  assert.ok(Object.hasOwn(manifest.files, name), name);
for (const [path, checksum] of Object.entries(manifest.files))
  assert.equal(
    createHash("sha256")
      .update(await readFile(path))
      .digest("hex"),
    checksum,
    path,
  );
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isSymbolicLink()) continue;
  const target = await realpath(join(entry.parentPath, entry.name));
  assert.ok(target === root || target.startsWith(`${root}/`), `External link: ${entry.name}`);
}
for (const path of [".env", ".git", ".local", "scripts", "tests"])
  await assert.rejects(access(path), { code: "ENOENT" });
await assert.rejects(writeFile("src/ui/write-probe", "must fail"), { code: "EROFS" });
// Only synthetic credentials in a network-disabled container. Exercise SDK inference before Connect.
const renderRoutingChecked = process.env.RENDER === "true";
if (renderRoutingChecked) {
  assert.equal(process.arch, "x64");
  const host = "dpg-example.frankfurt-postgres.render.com";
  Object.assign(process.env, {
    IS_PULL_REQUEST: "false",
    RENDER_GIT_BRANCH: "main",
    RENDER_GIT_COMMIT: manifest.revision,
    RENDER_INSTANCE_ID: "srv-offline-1",
    MINISTRY_DEPLOYMENT_ID: manifest.revision,
    MINISTRY_MODE: "cloud",
    MINISTRY_PUBLIC_ORIGIN: "https://desk.invalid",
    MINISTRY_RENDER_DATABASE_HOST: host,
    MINISTRY_DATABASE_URL: `postgresql://app:synthetic@${host}/ministry`,
    INNGEST_EVENT_KEY: "synthetic-test-only-event-key",
    INNGEST_SIGNING_KEY: "synthetic-test-only-signing-key",
  });
  const { preparePackagedConfig } = await import("./dist/runtime/packaged-config.js");
  const config = await preparePackagedConfig(process.env);
  assert.equal(config.MINISTRY_INSTANCE_ID, "srv-offline-1");
  assert.equal(config.MINISTRY_ACCEPT_INTAKE, "false");
  assert.equal(config.database.ssl.rejectUnauthorized, true);
  assert.equal(process.env.RENDER_GIT_BRANCH, undefined);
  const { createDeskClient } = await import("./dist/workflows/desk-client.js");
  const client = createDeskClient({
    isDev: false,
    eventKey: config.INNGEST_EVENT_KEY,
    signingKey: config.INNGEST_SIGNING_KEY,
  });
  assert.equal(client.env, null);
}
await import("./dist/runtime/cloud.js"); // Import factories without starting Cloud.
assert.equal((await readdir("migrations")).length, 7);
for (const path of ["src/ui/desk.html", "src/ui/desk.css", "dist/ui/client.js"])
  assert.ok((await readFile(path)).length > 0);
console.log(
  JSON.stringify({
    revision: manifest.revision,
    node: process.versions.node,
    arch: process.arch,
    renderRoutingChecked,
    uid: process.getuid(),
    hashedFiles: Object.keys(manifest.files).length,
    mode: manifest.mode,
  }),
);
