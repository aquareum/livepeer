# syntax=docker/dockerfile:1
# livepeer-wallet: sets aside the ETH that arrives in the wallet jobs are paid from (packages/cli/lib/set-aside.mjs,
# docs/clearinghouse-setup.md). It is Node, that program and livepeer/node's own `livepeer-chain`, built from the
# signer's pinned commit and unchanged.
#
# Context: the repository's root. The named context `node` is the pinned source, which deploy/compose.yaml and
# deploy/images/docker-bake.hcl supply. The Go
# image and the build settings are the ones in the node's docker/Dockerfile at the pin: move them with the pin.
FROM --platform=$BUILDPLATFORM golang:1.27.5@sha256:69a66737734b5ce5a8fd0d5f4a6f2cfa052d4c5771d9617947b0603680551deb AS build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOENV=off GOWORK=off \
    GOFLAGS=-mod=readonly GOAMD64=v1 GOARM64=v8.0
WORKDIR /src
COPY --from=node . .
ARG TARGETOS
ARG TARGETARCH
RUN --mount=type=cache,target=/root/.cache/go-build --mount=type=cache,target=/go/pkg/mod \
    GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -trimpath -buildvcs=false \
    -ldflags "-s -w -buildid= -X github.com/livepeer/node/cmd/version.Version=v$(cat VERSION)" \
    -o /out/livepeer-chain ./cmd/livepeer-chain

FROM node:22-alpine
COPY --from=build /out/livepeer-chain /usr/local/bin/livepeer-chain
COPY --from=node LICENSE /usr/share/doc/livepeer/LICENSE
COPY packages/cli/lib/clearinghouse.mjs packages/cli/lib/set-aside.mjs /app/
COPY --chmod=755 deploy/images/wallet/entrypoint.sh /usr/local/bin/livepeer-wallet
# Where the wallet's files are written when they are given as variables, each readable by this user alone. The folder can be
# passed through by the other user Compose may name, whose files are mounted in it.
RUN mkdir -p -m 711 /run/secrets && chown 10001:10001 /run/secrets
# Compose runs it as whoever owns the wallet's files.
USER 10001:10001
CMD ["/usr/local/bin/livepeer-wallet"]
