import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { waitFor } from "./local-services.js";

export async function armHook(directory: string, name: string, value = "armed") {
  for (const suffix of ["ready", "release", "fired"])
    await rm(join(directory, `${name}.${suffix}`), { force: true });
  await writeFile(join(directory, `${name}.arm`), value);
}
export function readyHook<T>(directory: string, name: string, timeoutMs = 15000) {
  return waitFor(
    `${name} ready`,
    async () => {
      try {
        return JSON.parse(await readFile(join(directory, `${name}.ready`), "utf8")) as T;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      }
    },
    timeoutMs,
  );
}
