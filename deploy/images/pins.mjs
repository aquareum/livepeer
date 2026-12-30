#!/usr/bin/env node
// Prints release.config.json's registry, organisation and pins as NAME=value lines, the variables
// deploy/images/docker-bake.hcl reads. In a shell: export $(node deploy/images/pins.mjs)
import { config, discoveryTag, helperTag, walletTag } from "./tags.mjs";

// A repository named without an owner is the organisation's own, so the organisation stays in one value.
const repository = (name) => (typeof name === "string" && name !== "" && !name.includes("/") ? `${config.org}/${name}` : name);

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
  WALLET_TAG: walletTag,
  HELPER_TAG: helperTag,
  DISCOVERY_TAG: discoveryTag,
  IDENTITY_IMAGE: config.identity.image,
  IDENTITY_VERSION: config.identity.version,
};

for (const [name, value] of Object.entries(pins)) {
  if (typeof value !== "string" || value === "") throw new Error(`release.config.json has no value for ${name}`);
  process.stdout.write(`${name}=${value}\n`);
}
