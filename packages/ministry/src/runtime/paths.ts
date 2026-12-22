import { fileURLToPath } from "node:url";

// Resolve assets from this module in both the checkout and the standalone package.
export const sourceAsset = (name: string) =>
  fileURLToPath(new URL(`../../src/ui/${name}`, import.meta.url));
export const browserModule = (name: string) =>
  fileURLToPath(new URL(`../ui/${name}.js`, import.meta.url));
export const localMigrations = fileURLToPath(new URL("../../../../migrations/", import.meta.url));
