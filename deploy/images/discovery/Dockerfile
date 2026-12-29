# syntax=docker/dockerfile:1
# livepeer-discovery: livepeer/node's discovery service, built from the pinned commit with one change,
# max-body.patch. The stock service drops any source whose answer is over 3 MiB, and the control center's
# list of orchestrators is about 5.6 MiB (docs/engine-requests.md, R11). The patch is the whole difference
# from upstream. Remove it, and go back to the program from the node's own image, once upstream raises the
# limit or the control center's answer gets smaller.
#
# Context: deploy/. The named context `node` is the pinned source: deploy/images/docker-bake.hcl and
# deploy/compose.yaml both supply it. The build stops if the patch no longer applies, so a moved pin cannot
# drop it quietly. The Go image and the build settings are the ones in the node's docker/Dockerfile at the
# pin: move them with the pin.
FROM --platform=$BUILDPLATFORM golang:1.27.5@sha256:69a66737734b5ce5a8fd0d5f4a6f2cfa052d4c5771d9617947b0603680551deb AS build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOENV=off GOWORK=off \
    GOFLAGS=-mod=readonly GOAMD64=v1 GOARM64=v8.0
WORKDIR /src
COPY --from=node . .
COPY images/discovery/max-body.patch /tmp/max-body.patch
RUN git apply --verbose /tmp/max-body.patch && grep -q '^const MaxBody = 8 << 20$' discovery/shared/inventory.go
ARG TARGETOS
ARG TARGETARCH
RUN --mount=type=cache,target=/root/.cache/go-build --mount=type=cache,target=/go/pkg/mod \
    GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -trimpath -buildvcs=false \
    -ldflags "-s -w -buildid= -X github.com/livepeer/node/cmd/version.Version=v$(cat VERSION)-maxbody" \
    -o /out/livepeer-discovery ./cmd/livepeer-discovery

# Starts it, and lets the console read its log (deploy/helper, docs/server-logs.md).
FROM --platform=$BUILDPLATFORM golang:1.27.5@sha256:69a66737734b5ce5a8fd0d5f4a6f2cfa052d4c5771d9617947b0603680551deb AS helper
WORKDIR /helper
COPY helper .
ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOTOOLCHAIN=local GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -trimpath -ldflags "-s -w" -o /out/livepeer-helper .

# The program needs certificates to check orchestrators with, and nothing else. It writes no files.
FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /out/livepeer-discovery /usr/local/bin/livepeer-discovery
COPY --from=helper /out/livepeer-helper /usr/local/bin/livepeer-helper
COPY --from=node LICENSE /usr/share/doc/livepeer/LICENSE
COPY config/discovery.toml /etc/livepeer/discovery.toml
ENV HOME=/home/livepeer HELPER_PROGRAM=discovery
USER 65532:65532
EXPOSE 8939
ENTRYPOINT ["/usr/local/bin/livepeer-helper", "/usr/local/bin/livepeer-discovery"]
CMD ["--config", "/etc/livepeer/discovery.toml"]
