#!/bin/sh
# Starts the program that sets aside the ETH arriving in the wallet jobs are paid from. Compose gives it its files. A host
# that gives a service only variables (docs/railway.md, section 3) sets them here, and this writes the files first.
set -eu

if [ -n "${KEYSTORE_JSON_B64:-}${KEYSTORE_JSON:-}" ]; then
  umask 077
  for name in RPC_URL KEYSTORE_PASSWORD; do
    eval "value=\${$name:-}"
    [ -n "$value" ] || { echo "livepeer-wallet: $name is not set" >&2; exit 64; }
  done
  # A file holds exactly the value, with no newline after it: the password is used as it is stored.
  put() { printf '%s' "$2" > "/run/secrets/$1"; }
  if [ -n "${KEYSTORE_JSON_B64:-}" ]; then
    printf '%s' "$KEYSTORE_JSON_B64" | base64 -d > /run/secrets/keystore.json
  else
    put keystore.json "$KEYSTORE_JSON"
  fi
  put keystore-password "$KEYSTORE_PASSWORD"
  put rpc-url "$RPC_URL"
  # Off unless it says on, so that starting this moves nothing until its owner says so.
  put set-aside "${SET_ASIDE:-off}"
  unset value KEYSTORE_JSON KEYSTORE_JSON_B64 KEYSTORE_PASSWORD RPC_URL
fi

exec node /app/set-aside.mjs
