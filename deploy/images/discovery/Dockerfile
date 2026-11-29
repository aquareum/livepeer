# livepeer-discovery: livepeer/node's discovery service with the bundle's list of orchestrators built in,
# for hosts with no file mounts (docs/railway.md). Context: deploy/. The program comes out of the image
# built from the pinned commit; deploy/images/docker-bake.hcl supplies it as the `signer` context.
FROM signer
COPY config/discovery.toml /etc/livepeer/discovery.toml
EXPOSE 8939
ENTRYPOINT ["/usr/local/bin/livepeer-discovery"]
CMD ["--config", "/etc/livepeer/discovery.toml"]
