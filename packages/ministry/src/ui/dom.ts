export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing desk element: ${id}`);
  return node as T;
}
export function text(id: string, value: string) {
  const node = element(id);
  if (node.textContent !== value) node.textContent = value;
}
const keys = new WeakMap<HTMLElement, string>();
export function list(id: string, key: string, children: () => HTMLElement[]) {
  const node = element(id);
  if (keys.get(node) === key) return;
  node.replaceChildren(...children());
  keys.set(node, key);
}
export function node(tag: string, value: string, className?: string) {
  const result = document.createElement(tag);
  result.textContent = value;
  if (className) result.className = className;
  return result;
}
export function date(value: number) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}
