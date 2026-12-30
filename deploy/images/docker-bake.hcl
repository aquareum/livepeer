# Builds the images a host without Compose needs (docs/railway.md, section 4), from the pins in
# release.config.json. Run from the repository root, with the pins in the environment:
#
#   export $(node deploy/images/pins.mjs)
#   docker buildx bake -f deploy/images/docker-bake.hcl            # build
#   docker buildx bake -f deploy/images/docker-bake.hcl --push     # build and publish
variable "REGISTRY" {}
variable "ORG" {}
variable "ENGINE_REPO" {}
variable "ENGINE_REF" {}
variable "PROVIDER_REPO" {}
variable "PROVIDER_REF" {}
variable "SIGNER_REPO" {}
variable "SIGNER_REF" {}
variable "WALLET_TAG" {}
variable "HELPER_TAG" {}
variable "DISCOVERY_TAG" {}
variable "IDENTITY_IMAGE" {}
variable "IDENTITY_VERSION" {}
# Railway and most hosts run amd64. Set to "linux/arm64" to try an image on an Apple silicon Mac.
variable "PLATFORM" { default = "linux/amd64" }

variable "APP_VERSION" { default = "local" }
# A commit to tag the app image with as well, so a host can pin to one build.
variable "APP_SHA" { default = "" }

group "default" { targets = ["app", "engine", "paid", "wallet", "discovery", "identity"] }
# What changes only when a pin or these images' own files change.
group "network" { targets = ["engine", "paid", "wallet", "discovery", "identity"] }

target "app" {
  context    = "."
  dockerfile = "Dockerfile"
  platforms  = [PLATFORM]
  tags = compact([
    "${REGISTRY}/${ORG}/livepeer:${APP_VERSION}",
    APP_SHA != "" ? "${REGISTRY}/${ORG}/livepeer:sha-${substr(APP_SHA, 0, 12)}" : "",
  ])
}

# The engine's own image, unchanged: what `engine` is built on, not published by itself.
target "engine-image" {
  context    = "https://github.com/${ENGINE_REPO}.git#${ENGINE_REF}"
  dockerfile = "deploy/dev-stack/engine/Dockerfile"
  args       = { BUILDKIT_CONTEXT_KEEP_GIT_DIR = "1" }
  platforms  = [PLATFORM]
}

# With the helper that lets the console read its log (deploy/helper). The tag names the helper too, so an update shows it.
target "engine" {
  context    = "deploy"
  dockerfile = "images/engine/Dockerfile"
  contexts   = { engine = "target:engine-image" }
  platforms  = [PLATFORM]
  tags       = ["${REGISTRY}/${ORG}/livepeer-engine:${ENGINE_REF}-${HELPER_TAG}"]
}

# The two below are stages of `paid`, not published by themselves.
target "provider" {
  context    = "https://github.com/${PROVIDER_REPO}.git#${PROVIDER_REF}"
  dockerfile = "examples/compose/Dockerfile"
  platforms  = [PLATFORM]
}

target "signer" {
  context    = "https://github.com/${SIGNER_REPO}.git#${SIGNER_REF}"
  dockerfile = "docker/Dockerfile"
  platforms  = [PLATFORM]
}

target "paid" {
  context    = "deploy"
  dockerfile = "images/paid/Dockerfile"
  contexts   = { provider = "target:provider", signer = "target:signer" }
  platforms  = [PLATFORM]
  # One tag names both pins, so a change to either is a new image.
  tags = ["${REGISTRY}/${ORG}/livepeer-paid:${substr(PROVIDER_REF, 0, 12)}-${substr(SIGNER_REF, 0, 12)}"]
}

# Sets aside the ETH that arrives in the wallet `paid` pays from (packages/cli/lib/set-aside.mjs). Its tag names its own
# files too (deploy/images/pins.mjs), so an update shows when the program that holds the key has changed.
target "wallet" {
  context    = "."
  dockerfile = "deploy/images/wallet/Dockerfile"
  contexts   = { node = "https://github.com/${SIGNER_REPO}.git#${SIGNER_REF}" }
  platforms  = [PLATFORM]
  tags       = ["${REGISTRY}/${ORG}/livepeer-wallet:${WALLET_TAG}"]
}

# Built from the pinned source with one patch (deploy/images/discovery/Dockerfile says why).
target "discovery" {
  context    = "deploy"
  dockerfile = "images/discovery/Dockerfile"
  contexts   = { node = "https://github.com/${SIGNER_REPO}.git#${SIGNER_REF}" }
  platforms  = [PLATFORM]
  tags       = ["${REGISTRY}/${ORG}/livepeer-discovery:${DISCOVERY_TAG}"]
}

# Keycloak with the instance's realm and its sign-in pages built in (docs/sign-in-keycloak.md). The pages
# are packages/identity, so the context is the repository.
target "identity" {
  context    = "."
  dockerfile = "deploy/images/identity/Dockerfile"
  args       = { KEYCLOAK_IMAGE = IDENTITY_IMAGE, KEYCLOAK_VERSION = IDENTITY_VERSION }
  platforms  = [PLATFORM]
  tags       = ["${REGISTRY}/${ORG}/livepeer-identity:${IDENTITY_VERSION}"]
}
