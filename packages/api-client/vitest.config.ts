import { defineConfig } from "vitest/config";

/** The sample data answers at once, without the delays it imitates for a person. */
export default defineConfig({ test: { env: { MOCK_DELAYS: "0" } } });
