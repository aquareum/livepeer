#!/usr/bin/env node
// Prints release.config.json's registry, organisation and pins as NAME=value lines, the variables
// deploy/images/docker-bake.hcl reads. In a shell: export $(node deploy/images/pins.mjs)
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../../release.config.json", import.meta.url), "utf8"));

const pins = {
  REGISTRY: config.registry,
  ORG: config.org,
  APP_VERSION: config.version,
  ENGINE_REPO: config.engine.repo,
  ENGINE_REF: config.engine.ref,
  PROVIDER_REPO: config.provider.repo,
  PROVIDER_REF: config.provider.ref,
  SIGNER_REPO: config.signer.repo,
  SIGNER_REF: config.signer.ref,
};

for (const [name, value] of Object.entries(pins)) {
  if (typeof value !== "string" || value === "") throw new Error(`release.config.json has no value for ${name}`);
  process.stdout.write(`${name}=${value}\n`);
}
