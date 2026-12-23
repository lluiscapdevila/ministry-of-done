import { readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "@babel/parser";
import { type AstNode, visitAst } from "./ast.js";

const sourceRoot = resolve("packages/ministry/src");
function moduleReference(node: AstNode): { source: unknown; dynamic: boolean } | undefined {
  switch (node.type) {
    case "ImportDeclaration":
    case "ExportNamedDeclaration":
    case "ExportAllDeclaration":
      return { source: node.source, dynamic: false };
    case "ImportExpression":
      return { source: node.source, dynamic: true };
    case "TSImportType":
      return { source: node.source, dynamic: false };
    case "TSExternalModuleReference":
      return { source: node.expression, dynamic: false };
    case "CallExpression": {
      const callee = node.callee as
        | { name?: string; object?: AstNode; property?: AstNode; computed?: boolean }
        | undefined;
      if (
        callee?.name === "require" ||
        (callee?.object?.name === "module" &&
          callee.property?.name === "require" &&
          !callee.computed)
      )
        return { source: (node.arguments as unknown[])[0], dynamic: true };
      return undefined;
    }
    default:
      return undefined;
  }
}

export function forbiddenImports(filename: string, contents: string): string[] {
  const area = relative(sourceRoot, filename).split("/")[0];
  const allowed: Record<string, string[]> = {
    domain: ["domain"],
    application: ["domain", "application"],
    ui: ["ui"],
  };
  const targetAreas = area ? allowed[area] : undefined;
  if (!targetAreas) return [];
  const errors: string[] = [];
  const file = parse(contents, { sourceType: "module", plugins: ["typescript"] });
  visitAst(file, (node) => {
    const reference = moduleReference(node);
    if (!reference) return undefined;
    const { source, dynamic } = reference;
    let specifier: string | undefined;
    if (
      source &&
      typeof source === "object" &&
      "value" in source &&
      typeof source.value === "string"
    )
      specifier = source.value;
    else if (dynamic) {
      errors.push("Dynamic module paths are forbidden in isolated modules");
    }
    if (specifier !== undefined) {
      const target = specifier.startsWith(".")
        ? relative(sourceRoot, resolve(dirname(filename), specifier)).split("/")[0]
        : undefined;
      if (!target || !targetAreas.includes(target))
        errors.push(`${area} cannot import ${specifier}`);
    }
    return undefined;
  });
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors: string[] = [];
  for (const name of await readdir(sourceRoot, { recursive: true })) {
    if (!name.endsWith(".ts")) continue;
    const file = resolve(sourceRoot, name);
    errors.push(
      ...forbiddenImports(file, await readFile(file, "utf8")).map(
        (error) => `${relative(sourceRoot, file)}: ${error}`,
      ),
    );
  }
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("PASS domain/application/UI import boundaries");
}
