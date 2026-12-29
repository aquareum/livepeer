# The app image: user app, operator console, API and MCP in one Next.js server, and Studio, an app of its own.
# apps/web/start.mjs runs the two together.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json release.config.json ./
COPY apps ./apps
COPY packages ./packages
# The guide served at /setup.md, which the build writes in.
COPY skills ./skills
RUN pnpm install --frozen-lockfile
RUN MOCK_ONLY=1 pnpm --filter @livepeer/web build
RUN pnpm --filter @livepeer/studio build
# The model the instance makes memory's vectors with (docs/memory.md), fetched once and checked against its recorded checksums.
RUN pnpm embeddings:fetch
# The migration runner as one file, so the image needs none of the build's node_modules to run it.
RUN pnpm --filter @livepeer/db bundle
# Taking customers' cards (docs/card-payments.md), as one file: a service of its own that runs from this image.
RUN pnpm --filter @livepeer/card-payments build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 DATA_DIR=/data
RUN addgroup -S app && adduser -S app -G app && mkdir -p /data && chown app:app /data
COPY --from=build --chown=app:app /app/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /app/apps/web/.next/static ./apps/web/.next/static
# The standalone output leaves the site's own files (the default logo among them) for the image to bring.
COPY --chown=app:app apps/web/public ./apps/web/public
COPY --chown=app:app apps/web/start.mjs ./apps/web/start.mjs
COPY --from=build --chown=app:app /app/apps/studio/.next/standalone ./
COPY --from=build --chown=app:app /app/apps/studio/.next/static ./apps/studio/.next/static
COPY --chown=app:app packages/config/presets ./presets
COPY --from=build --chown=app:app /app/apps/web/models ./apps/web/models
COPY --from=build --chown=app:app /app/packages/db/dist/migrate.cjs ./migrate.cjs
COPY --chown=app:app packages/db/migrations ./migrations
COPY --from=build --chown=app:app /app/apps/card-payments/dist/card-payments.cjs ./card-payments.cjs
COPY --chown=app:app apps/card-payments/migrations ./card-payments-migrations
USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
COPY --chown=app:app apps/studio/hosted.mjs ./apps/studio/hosted.mjs
COPY --chown=app:app apps/studio/public ./apps/studio/public
# Only on this branch: the preview is Studio for any gateway, and no instance.
CMD ["node", "apps/studio/hosted.mjs"]
