import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@livepeer/api-client", "@livepeer/config", "@livepeer/db", "@livepeer/operator-console", "@livepeer/storage", "@livepeer/ui", "@livepeer/user-app"],
  // The instance's secrets live in one root .env for the app and the Compose bundle alike.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // The instance's marks are public, and the bundle's own sign-in pages draw them from another address
  // (packages/identity), which a browser allows only when the file says any page may.
  headers: async () => [{ source: "/brand/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }],
  // Lets Next.js hand security upgrades to a coding agent (`next upgrade --agent=security`).
  experimental: { agentUpgrade: "security" },
};

export default config;
