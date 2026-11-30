# livepeer-identity: Keycloak with the instance's realm built in, for sign-in that depends on nobody else
# (docs/sign-in-keycloak.md). Context: deploy/. Keycloak is run as its maintainers publish it; the only
# things added are its build-time settings and one realm file. No secret is in the image: the realm takes
# the client secret and the app's address from the environment the first time it starts.
ARG KEYCLOAK_IMAGE=quay.io/keycloak/keycloak
ARG KEYCLOAK_VERSION
FROM ${KEYCLOAK_IMAGE}:${KEYCLOAK_VERSION} AS build
# Served under /identity, so one domain can carry the app and its sign-in.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_HTTP_RELATIVE_PATH=/identity
RUN /opt/keycloak/bin/kc.sh build

FROM ${KEYCLOAK_IMAGE}:${KEYCLOAK_VERSION}
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY images/identity/realm.json /opt/keycloak/data/import/realm.json
# TLS ends at the host's proxy, which says so in the forwarded headers.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_HTTP_RELATIVE_PATH=/identity KC_HTTP_ENABLED=true KC_PROXY_HEADERS=xforwarded
# Keycloak would otherwise take most of the memory it can see. Half a gigabyte of heap is plenty for one instance.
ENV JAVA_OPTS_KC_HEAP="-Xms128m -Xmx512m"
EXPOSE 8080
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
# The realm is imported when it does not exist yet, and left alone after that.
CMD ["start", "--optimized", "--import-realm"]
