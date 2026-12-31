import path from "node:path";
import type { NextConfig } from "next";

import { parts } from "../../deploy/images/tags.mjs";

const config: NextConfig = {
  reactStrictMode: true,
  // The versions of the engine, payments and sign-in this release goes with, for lib/updates to compare with what runs.
  env: { RELEASE_PARTS: JSON.stringify(parts) },
  transpilePackages: ["@livepeer/api-client", "@livepeer/config", "@livepeer/db", "@livepeer/console", "@livepeer/storage", "@livepeer/ui", "@livepeer/user-app"],
  // The instance's secrets live in one root .env for the app and the Compose bundle alike.
  output: "standalone",
  // It reads its own files from where it is installed.
  serverExternalPackages: ["pdfkit"],
  // The embedding model runs in a thread started from a file by its path (lib/embeddings), which the standalone
  // output can't see, so that file and the runtime it imports are named here.
  outputFileTracingIncludes: {
    "/**": [
      "./lib/embeddings/worker.mjs",
      "./node_modules/onnxruntime-web/package.json",
      "./node_modules/onnxruntime-web/dist/ort.node.min.mjs",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
      "../../node_modules/.pnpm/onnxruntime-web@*/node_modules/onnxruntime-common/**",
      // The lettering of a statement's PDF (lib/operator/statement-pdf.ts), which is read from its files.
      "./node_modules/@fontsource/inter/files/inter-{latin,latin-ext,cyrillic,greek,vietnamese}-{400,600}-normal.woff",
    ],
  },
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // The instance's marks are public, and the bundle's own sign-in pages draw them from another address
  // (packages/identity), which a browser allows only when the file says any page may.
  headers: async () => [
    { source: "/brand/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    // No other site may show the page where an agent is let in inside its own, and have someone press its button unseen.
    { source: "/connect/:page(approve|studio)", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }, { key: "X-Frame-Options", value: "DENY" }] },
  ],
  // Lets Next.js hand security upgrades to a coding agent (`next upgrade --agent=security`).
  experimental: { agentUpgrade: "security" },
};

export default config;
