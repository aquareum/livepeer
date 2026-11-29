# livepeer-paid: Clearinghouse Batteries and the livepeer/node remote signer in one container
# (docs/railway.md, section 3). Context: deploy/. The two programs come out of the images built from the
# pinned commits; deploy/images/docker-bake.hcl supplies them as the `provider` and `signer` contexts.
FROM provider AS provider
FROM signer AS signer

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY --from=provider /usr/local/bin/clearinghouse /usr/local/bin/clearinghouse
COPY --from=signer /usr/local/bin/livepeer-signer /usr/local/bin/livepeer-signer
COPY config/clearinghouse.toml /etc/clearinghouse.toml
COPY config/signer.toml /etc/signer.toml
COPY --chmod=755 images/paid/entrypoint.sh /usr/local/bin/livepeer-paid
# 8937: the signer. 8081: the payment provider's management API. Both for the engine, on a private network.
EXPOSE 8937 8081
VOLUME /data
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 CMD curl -fsS http://127.0.0.1:8081/readyz || exit 1
ENTRYPOINT ["/usr/local/bin/livepeer-paid"]
