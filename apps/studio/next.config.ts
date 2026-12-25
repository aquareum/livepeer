import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@livepeer/api-client", "@livepeer/ui", "@livepeer/user-app"],
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
};

export default config;
