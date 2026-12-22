import { readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "@babel/parser";

const sourceRoot = resolve("packages/ministry/src");
type AstNode = Record<string, unknown>;

function visitAst(value: unknown, inspect: (node: AstNode) => void): void {
  if (!value || typeof value !== "object") return;
  const node = value as AstNode;
  inspect(node);
  for (const child of Object.values(node)) {
    if (Array.isArray(child))
      child.forEach((item) => {
        visitAst(item, inspect);
      });
    else if (child && typeof child === "object") visitAst(child, inspect);
  }
}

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
    if (!reference) return;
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
  });
  return errors;
}

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? walk(resolve(directory, entry.name))
          : Promise.resolve(entry.name.endsWith(".ts") ? [resolve(directory, entry.name)] : []),
      ),
    )
  ).flat();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors: string[] = [];
  for (const file of await walk(sourceRoot))
    errors.push(
      ...forbiddenImports(file, await readFile(file, "utf8")).map(
        (error) => `${relative(sourceRoot, file)}: ${error}`,
      ),
    );
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("PASS domain/application/UI import boundaries");
}
