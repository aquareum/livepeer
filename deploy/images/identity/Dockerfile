# livepeer-identity: Keycloak with the instance's realm and its sign-in pages built in, for sign-in that
# depends on nobody else (docs/sign-in-keycloak.md). Context: the repository root. Keycloak is run as its
# maintainers publish it; what is added is its build-time settings, one realm file and one theme. No secret
# is in the image: the realm takes the client secret and the app's address from the environment the first
# time it starts.
ARG KEYCLOAK_IMAGE=quay.io/keycloak/keycloak
ARG KEYCLOAK_VERSION

# The sign-in pages (packages/identity), drawn with the app's own tokens and components and packed as a
# Keycloak theme by Keycloakify, which needs a JDK and Maven to make the JAR.
FROM node:22-alpine AS theme
RUN apk add --no-cache openjdk17 maven && corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter @livepeer/identity...
# Maven Central limits how much one address may fetch, and GitHub's runners share theirs with everyone, so it sometimes
# answers 429 for longer than Maven keeps trying. Google's copy of it serves the same files.
RUN pnpm --filter @livepeer/identity build-keycloak-theme || \
    MAVEN_ARGS="-s /app/packages/identity/maven-mirror.xml" pnpm --filter @livepeer/identity build-keycloak-theme

FROM ${KEYCLOAK_IMAGE}:${KEYCLOAK_VERSION} AS build
# Served under /identity, so one domain can carry the app and its sign-in.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_HTTP_RELATIVE_PATH=/identity
COPY --from=theme /app/packages/identity/dist_keycloak/livepeer-theme.jar /opt/keycloak/providers/livepeer-theme.jar
RUN /opt/keycloak/bin/kc.sh build

FROM ${KEYCLOAK_IMAGE}:${KEYCLOAK_VERSION}
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY packages/identity/realm.json /opt/keycloak/data/import/realm.json
# TLS ends at the host's proxy, which says so in the forwarded headers.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_HTTP_RELATIVE_PATH=/identity KC_HTTP_ENABLED=true KC_PROXY_HEADERS=xforwarded
# Keycloak would otherwise take most of the memory it can see. Half a gigabyte of heap is plenty for one instance.
ENV JAVA_OPTS_KC_HEAP="-Xms128m -Xmx512m"
EXPOSE 8080
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
# The realm is imported when it does not exist yet, and left alone after that.
CMD ["start", "--optimized", "--import-realm"]
