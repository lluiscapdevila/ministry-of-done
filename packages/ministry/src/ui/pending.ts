import { deskProfiles } from "./scenarios.js";
export type Pending = {
  path: string;
  body: { commandId: string; scenario?: string; explanationId?: string; rating?: number };
};
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
export function parsePending(raw: string | null): Pending | undefined {
  if (!raw) return;
  try {
    return validatePending(JSON.parse(raw));
  } catch {
    return;
  }
}
function validatePending(value: unknown): Pending | undefined {
  if (
    !object(value) ||
    !exact(value, ["path", "body"]) ||
    typeof value.path !== "string" ||
    !object(value.body)
  )
    return;
  const body = value.body;
  if (typeof body.commandId !== "string" || !uuidPattern.test(body.commandId)) return;
  if (value.path === "/api/applications") {
    if (
      exact(body, ["commandId", "scenario"]) &&
      deskProfiles.some((profile) => profile === body.scenario)
    )
      return {
        path: value.path,
        body: { commandId: body.commandId, scenario: String(body.scenario) },
      };
    return;
  }
  return mutation(value.path, { ...body, commandId: body.commandId });
}
function mutation(
  path: string,
  body: Record<string, unknown> & { commandId: string },
): Pending | undefined {
  const match = /^\/api\/applications\/([^/]+)\/(signature|withdrawal|inquiries|feedback)$/.exec(
    path,
  );
  if (!match || !uuidPattern.test(match[1] ?? "")) return;
  if (match[2] === "feedback") return feedback(path, body);
  if (exact(body, ["commandId"])) return { path, body: { commandId: body.commandId } };
}
function feedback(
  path: string,
  body: Record<string, unknown> & { commandId: string },
): Pending | undefined {
  if (
    !exact(body, ["commandId", "explanationId", "rating"]) ||
    typeof body.explanationId !== "string" ||
    !uuidPattern.test(body.explanationId)
  )
    return;
  if (
    typeof body.rating !== "number" ||
    !Number.isInteger(body.rating) ||
    body.rating < 1 ||
    body.rating > 5
  )
    return;
  return {
    path,
    body: { commandId: body.commandId, explanationId: body.explanationId, rating: body.rating },
  };
}
