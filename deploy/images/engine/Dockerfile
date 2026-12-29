# syntax=docker/dockerfile:1
# livepeer-engine: the engine's own image at the pinned commit, unchanged, started by the helper that lets the console read
# its log (deploy/helper, docs/server-logs.md).
#
# Context: deploy/. The named context `engine` is the engine's image, built from its own Dockerfile:
# deploy/images/docker-bake.hcl and deploy/compose.yaml both supply it. The Go image is the one the discovery image uses.
FROM --platform=$BUILDPLATFORM golang:1.27.5@sha256:69a66737734b5ce5a8fd0d5f4a6f2cfa052d4c5771d9617947b0603680551deb AS helper
WORKDIR /helper
COPY helper .
ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOTOOLCHAIN=local GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -trimpath -ldflags "-s -w" -o /out/livepeer-helper .

FROM engine
COPY --from=helper /out/livepeer-helper /usr/local/bin/livepeer-helper
# With no HELPER_APP_URL it only starts the engine and gets out of the way.
ENV HELPER_PROGRAM=engine
ENTRYPOINT ["livepeer-helper"]
# An entrypoint of its own clears the engine image's command, so it is said again.
CMD ["lpb", "serve"]
