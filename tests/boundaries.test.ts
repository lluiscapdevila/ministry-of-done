import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { forbiddenImports } from "../scripts/boundaries.js";

const file = (area: string) => resolve(`packages/ministry/src/${area}/example.ts`);

test("boundary diagnostics cover static imports, re-exports and require forms", () => {
  for (const source of [
    'import pg from "pg";',
    'export { Pool } from "pg";',
    'export * from "pg";',
    'export type { Pool } from "pg";',
    'import pg = require("pg");',
    'const pg = require("pg");',
    'const pg = module.require("pg");',
    'type Pool = import("pg").Pool;',
    'const pg = import("pg");',
  ])
    assert.deepEqual(forbiddenImports(file("domain"), source), ["domain cannot import pg"], source);
});

test("boundary diagnostics preserve computed-path rejection and nested traversal order", () => {
  for (const source of [
    "import(name);",
    "import(`pg`);",
    "require(name);",
    "require(`pg`);",
    "require();",
  ])
    assert.deepEqual(
      forbiddenImports(file("domain"), source),
      ["Dynamic module paths are forbidden in isolated modules"],
      source,
    );
  assert.deepEqual(
    forbiddenImports(
      file("domain"),
      `
    export function load() {
      const callback = () => import(require("pg"));
      return { nested: () => require("node:fs"), callback };
    }
  `,
    ),
    [
      "Dynamic module paths are forbidden in isolated modules",
      "domain cannot import pg",
      "domain cannot import node:fs",
    ],
  );
});

test("boundary policy preserves permitted inward imports across all isolated areas", () => {
  for (const [area, source] of [
    ["domain", 'import type { State } from "./types.js";'],
    ["domain", 'export * from "./model.js";'],
    ["domain", 'type State = import("./model.js").State;'],
    ["domain", 'const model = require("./model.js");'],
    ["application", 'import { transition } from "../domain/transitions.js";'],
    ["application", 'import("./contracts.js");'],
    ["ui", 'export { view } from "./desk-view.js";'],
  ] as const)
    assert.deepEqual(forbiddenImports(file(area), source), [], `${area}: ${source}`);
});

test("boundary policy rejects normalized area escapes and keeps diagnostic ordering", () => {
  assert.deepEqual(
    forbiddenImports(
      file("domain"),
      `
    import "../domain/../adapters/http.js";
    import "../../outside.js";
    import "/absolute/module.js";
  `,
    ),
    [
      "domain cannot import ../domain/../adapters/http.js",
      "domain cannot import ../../outside.js",
      "domain cannot import /absolute/module.js",
    ],
  );
  assert.deepEqual(forbiddenImports(file("ui"), 'import "../domain/model.js";'), [
    "ui cannot import ../domain/model.js",
  ]);
  assert.deepEqual(forbiddenImports(file("application"), 'import "../ui/client.js";'), [
    "application cannot import ../ui/client.js",
  ]);
});

test("boundary inspection rejects empty paths and preserves parser failures", () => {
  assert.throws(() => forbiddenImports(file("domain"), "import {"));
  assert.deepEqual(forbiddenImports(file("adapters"), "import {"), []);
  assert.deepEqual(forbiddenImports(file("domain"), 'import(""); require("");'), [
    "domain cannot import ",
    "domain cannot import ",
  ]);
  assert.deepEqual(forbiddenImports(file("domain"), 'const text = "import pg";'), []);
});
