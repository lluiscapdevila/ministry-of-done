import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "@babel/parser";
import { type AstNode, visitAst } from "./ast.js";

// Comparison proxy, not cognitive complexity or an automated quality grade.
const functionTypes = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ObjectMethod",
  "ClassMethod",
  "ClassPrivateMethod",
]);
const branchTypes = new Set([
  "IfStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "ConditionalExpression",
  "CatchClause",
]);
function complexity(fn: AstNode): number {
  let score = 1;
  visitAst(fn.body, (node) => {
    if (functionTypes.has(node.type)) return false;
    if (
      branchTypes.has(node.type) ||
      (node.type === "SwitchCase" && node.test !== null) ||
      node.type === "LogicalExpression"
    )
      score++;
    return undefined;
  });
  return score;
}
function files(directory: string, skipTesting = false): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory())
      return skipTesting && entry.name === "testing"
        ? []
        : files(join(directory, entry.name), skipTesting);
    return entry.name.endsWith(".ts") ? [join(directory, entry.name)] : [];
  });
}
const root = resolve(process.argv[2] ?? ".");
for (const [label, paths] of [
  ["runtime source excluding src/testing", files(join(root, "packages/ministry/src"), true)],
  ["all src including P0 probes", files(join(root, "packages/ministry/src"))],
  ["scripts", files(join(root, "scripts"))],
] as const) {
  const rows: { file: string; line: number; complexity: number; name: string }[] = [];
  for (const filename of paths) {
    const ast = parse(readFileSync(filename, "utf8"), {
      sourceType: "module",
      plugins: ["typescript"],
    });
    visitAst(ast, (node) => {
      if (!functionTypes.has(node.type)) return undefined;
      const location = node.loc as { start: { line: number } };
      const identifier = (node.id ?? node.key) as { name?: string } | undefined;
      rows.push({
        file: relative(root, filename),
        line: location.start.line,
        complexity: complexity(node),
        name: identifier?.name ?? "<anonymous>",
      });
      return undefined;
    });
  }
  rows.sort(
    (a, b) => b.complexity - a.complexity || a.file.localeCompare(b.file) || a.line - b.line,
  );
  console.log(
    JSON.stringify(
      {
        label,
        files: paths.length,
        functions: rows.length,
        max: rows[0],
        hotspots: rows.filter((row) => row.complexity > 15),
      },
      null,
      2,
    ),
  );
}
