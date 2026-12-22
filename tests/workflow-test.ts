import { test } from "node:test";
import type { P3Harness } from "../scripts/p3/harness.js";

// Construct inside the test so every case owns its schema, server, ports and cleanup.
export function workflowTest<H extends P3Harness>(
  name: string,
  timeout: number,
  Harness: new () => H,
  run: (h: H) => Promise<unknown>,
) {
  test(name, { timeout }, async () => {
    const h = new Harness();
    try {
      await h.start();
      await run(h);
    } finally {
      await h.close();
    }
  });
}
