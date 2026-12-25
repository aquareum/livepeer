import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // Everything Studio serves is under /studio, its scripts too, so an instance can serve it at its own address.
  assetPrefix: "/studio",
  output: "standalone",
  transpilePackages: ["@livepeer/api-client", "@livepeer/ui", "@livepeer/user-app"],
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
};

export default config;
