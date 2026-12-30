// What each part of an instance's image tag says, worked out from release.config.json and the files our own programs are made
// of. deploy/images/pins.mjs publishes the images under them, and the app is built knowing them, so it can tell an owner that
// an update is ready (apps/web/lib/updates). .railway/railway.ts works them out the same way.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const madeOf = (files) => {
  const hash = createHash("sha256");
  for (const file of files) hash.update(read(file));
  return hash.digest("hex").slice(0, 12);
};

export const config = JSON.parse(read("release.config.json"));

/** The program that holds the wallet's key. A change to it has to be a new image, which an update shows and a person approves. */
export const WALLET_FILES = ["packages/cli/lib/clearinghouse.mjs", "packages/cli/lib/set-aside.mjs", "deploy/images/wallet/entrypoint.sh", "deploy/images/wallet/Dockerfile"];
/** The helper beside the engine and discovery, for the same reason. */
export const HELPER_FILES = ["deploy/helper/go.mod", "deploy/helper/main.go", "deploy/images/engine/Dockerfile", "deploy/images/discovery/Dockerfile"];

/** What discovery's image is made of besides: the GPU operators it asks. The engine's has none of it, so a new list leaves the engine be. */
export const DISCOVERY_FILES = [...HELPER_FILES, "deploy/config/discovery.toml"];

const signer = config.signer.ref.slice(0, 12);
export const helperTag = madeOf(HELPER_FILES);
export const discoveryTag = `${signer}-${madeOf(DISCOVERY_FILES)}`;
export const walletTag = `${signer}-${madeOf(WALLET_FILES)}`;

/** The version of each part that this checkout asks for, by the names the app knows them by. */
export const parts = {
  engine: `${config.engine.ref}-${helperTag}`,
  discovery: discoveryTag,
  payments: `${config.provider.ref.slice(0, 12)}-${signer}`,
  wallet: walletTag,
  identity: config.identity.version,
};
