import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // Everything Studio serves is under /studio, its scripts too, so an instance can serve it at its own address.
  assetPrefix: "/studio",
  output: "standalone",
  transpilePackages: ["@livepeer/api-client", "@livepeer/ui", "@livepeer/user-app"],
  // Studio's pages post to it from the address people open. A host that hides that address behind its own has to be told it is the same site.
  ...(process.env.APP_URL ? { experimental: { serverActions: { allowedOrigins: [new URL(process.env.APP_URL).host] } } } : {}),
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
};

export default config;
