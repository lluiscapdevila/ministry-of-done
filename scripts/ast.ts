export type AstNode = Record<string, unknown> & { type: string };
export function visitAst(value: unknown, inspect: (node: AstNode) => false | undefined): void {
  if (!value || typeof value !== "object") return;
  const node = value as AstNode;
  if (inspect(node) === false) return;
  for (const [key, child] of Object.entries(node)) {
    if (["loc", "start", "end", "leadingComments", "trailingComments"].includes(key)) continue;
    if (Array.isArray(child))
      child.forEach((item) => {
        visitAst(item, inspect);
      });
    else if (child && typeof child === "object") visitAst(child, inspect);
  }
}
