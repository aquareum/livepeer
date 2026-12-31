#!/bin/sh
# Installs an instance on a fresh Debian or Ubuntu VPS. Run as root from a checkout of this repository:
#   DOMAIN=video.example.com sh deploy/templates/vps/install.sh
# At a terminal it asks you to save the wallet that will pay for jobs, and ends with a link to your console. From a script the
# instance starts on sample data with the presets' test sign-in, which answers only on this server: visitors at DOMAIN are
# told it needs an identity provider. Connect one (deploy/README.md, "Sign-in on a public address").
#
# To bring an instance from another machine instead, copy the file `./livepeer move` made there to this server, and name it:
#   DOMAIN=video.example.com RESTORE=/root/livepeer-20261231-0900.livepeer sh deploy/templates/vps/install.sh
set -eu

: "${DOMAIN:?Set DOMAIN to the hostname that points at this server}"
PRESET="${PRESET:-full}"

command -v docker >/dev/null 2>&1 || curl -fsSL https://get.docker.com | sh
command -v node >/dev/null 2>&1 || {
  curl -fsSL https://deb.nodesource.com/setup_22.x | sh
  apt-get install -y nodejs
}
command -v caddy >/dev/null 2>&1 || apt-get install -y caddy

if [ -n "${RESTORE:-}" ]; then
  ./livepeer restore "$RESTORE" --domain "$DOMAIN"
else
  ./livepeer setup --preset "$PRESET" --domain "$DOMAIN"
fi

sed "s/{\$DOMAIN}/$DOMAIN/" deploy/templates/vps/Caddyfile > /etc/caddy/Caddyfile
systemctl reload caddy
./livepeer doctor
echo "Instance is live at https://$DOMAIN"
