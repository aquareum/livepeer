import path from "node:path";

import { defineConfig } from "vitest/config";

/**
 * Tests import route handlers, which use the app's `@/` paths, as tsconfig.json maps them. The store tests
 * start a Postgres in process, which takes a second or two on a quiet machine and several on a busy one, so
 * tests and their set-up are given longer than the default five seconds.
 * The sample data answers at once, without the delays it imitates for a person.
 */
export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: { globalSetup: "@livepeer/db/testing-setup", env: { MOCK_DELAYS: "0" }, testTimeout: 30_000, hookTimeout: 30_000 },
});
