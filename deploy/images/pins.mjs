#!/usr/bin/env node
// Prints release.config.json's registry, organisation and pins as NAME=value lines, the variables
// deploy/images/docker-bake.hcl reads. In a shell: export $(node deploy/images/pins.mjs)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../../release.config.json", import.meta.url), "utf8"));

// A repository named without an owner is the organisation's own, so the organisation stays in one value.
const repository = (name) => (typeof name === "string" && name !== "" && !name.includes("/") ? `${config.org}/${name}` : name);

/**
 * The wallet image's tag names what is in it as well as the signer's pin. It holds a key, so a change to its program has to be a
 * new image that an update shows and a person approves. .railway/railway.ts works it out the same way.
 */
const program = createHash("sha256");
for (const file of ["packages/cli/lib/clearinghouse.mjs", "packages/cli/lib/set-aside.mjs", "deploy/images/wallet/entrypoint.sh", "deploy/images/wallet/Dockerfile"]) program.update(readFileSync(new URL(`../../${file}`, import.meta.url)));

/** And the helper beside the engine and discovery, in their tags for the same reason. .railway/railway.ts works it out the same way. */
const helper = createHash("sha256");
for (const file of ["deploy/helper/go.mod", "deploy/helper/main.go", "deploy/images/engine/Dockerfile", "deploy/images/discovery/Dockerfile"]) helper.update(readFileSync(new URL(`../../${file}`, import.meta.url)));

const pins = {
  REGISTRY: config.registry,
  ORG: config.org,
  APP_VERSION: config.version,
  ENGINE_REPO: repository(config.engine.repo),
  ENGINE_REF: config.engine.ref,
  PROVIDER_REPO: repository(config.provider.repo),
  PROVIDER_REF: config.provider.ref,
  SIGNER_REPO: repository(config.signer.repo),
  SIGNER_REF: config.signer.ref,
  WALLET_TAG: `${config.signer.ref.slice(0, 12)}-${program.digest("hex").slice(0, 12)}`,
  HELPER_TAG: helper.digest("hex").slice(0, 12),
  IDENTITY_IMAGE: config.identity.image,
  IDENTITY_VERSION: config.identity.version,
};

for (const [name, value] of Object.entries(pins)) {
  if (typeof value !== "string" || value === "") throw new Error(`release.config.json has no value for ${name}`);
  process.stdout.write(`${name}=${value}\n`);
}
