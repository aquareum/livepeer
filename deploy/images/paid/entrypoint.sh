#!/bin/bash
# Runs Clearinghouse Batteries and the livepeer/node remote signer in one container, for hosts that give a
# service one container and no file mounts (docs/railway.md, section 3). Both programs read their secrets
# from files, so this writes those files from the environment first.
set -euo pipefail
umask 077

SECRETS=/run/secrets
mkdir -p "$SECRETS" /data/node

need() {
  local name
  for name in "$@"; do
    [ -n "${!name:-}" ] || { echo "livepeer-paid: $name is not set" >&2; exit 64; }
  done
}

# A file holds exactly the value: both programs use it as stored, so no trailing newline.
put() { printf '%s' "$2" > "$SECRETS/$1"; }

need RPC_URL KEYSTORE_PASSWORD BATTERIES_OPERATOR_TOKEN BATTERIES_ENGINE_TOKEN BATTERIES_GRANT_DESK_TOKEN \
  SIGNER_WEBHOOK_TOKEN KAFKA_ACCOUNTING_SECRET KAFKA_PRODUCER_SECRET

if [ -n "${KEYSTORE_JSON_B64:-}" ]; then
  printf '%s' "$KEYSTORE_JSON_B64" | base64 -d > "$SECRETS/keystore.json"
elif [ -n "${KEYSTORE_JSON:-}" ]; then
  put keystore.json "$KEYSTORE_JSON"
else
  echo "livepeer-paid: set KEYSTORE_JSON or KEYSTORE_JSON_B64 to the signer's keystore file" >&2
  exit 64
fi

put rpc-url "$RPC_URL"
put keystore-password "$KEYSTORE_PASSWORD"
put webhook-url "http://127.0.0.1:8080/v1/signer/authorize"
put webhook-headers "Livepeer-Clearinghouse-Token:$SIGNER_WEBHOOK_TOKEN"
put kafka-username "producer"
put kafka-password "$KAFKA_PRODUCER_SECRET"

# The payment provider's credentials: who may call its management API, the signer's webhook, and the two
# sides of the signing-event feed. The same set the engine's dev stack creates.
cat > "$SECRETS/clearinghouse.toml" <<EOF
[[credentials]]
id = "operator"
secret = "$BATTERIES_OPERATOR_TOKEN"
[credentials.management]
allow = ["grants.*", "allocations.*", "api_keys.*", "sessions.*",
         "settlements.read", "usage.read", "ledger.read", "escrow.read"]

[[credentials]]
id = "builder-engine"
secret = "$BATTERIES_ENGINE_TOKEN"
[credentials.management]
allow = ["grants.fund", "allocations.create", "allocations.fund", "allocations.read",
         "allocations.status", "allocations.revoke", "api_keys.create", "api_keys.read",
         "api_keys.revoke", "usage.read"]

[[credentials]]
id = "grant-desk"
secret = "$BATTERIES_GRANT_DESK_TOKEN"
[credentials.management]
allow = ["grants.read", "grants.create", "grants.fund", "grants.status", "allocations.read",
         "escrow.read"]

[[credentials]]
id = "signer"
secret = "$SIGNER_WEBHOOK_TOKEN"
[credentials.webhook]
authorize = true

[[credentials]]
id = "accounting"
secret = "$KAFKA_ACCOUNTING_SECRET"
[credentials.kafka]
username = "accounting"
allow = ["read"]
accounting = true

[[credentials]]
id = "producer"
secret = "$KAFKA_PRODUCER_SECRET"
[credentials.kafka]
username = "producer"
allow = ["write"]
EOF

# The payer's address, for the payment provider's view of the deposit and reserve. Read from the keystore
# unless it was given.
if [ -z "${PAYER_ADDRESS:-}" ]; then
  address=$(grep -oiE '"address"[[:space:]]*:[[:space:]]*"(0x)?[0-9a-f]{40}"' "$SECRETS/keystore.json" | grep -oiE '[0-9a-f]{40}' | head -1 || true)
  [ -n "$address" ] && PAYER_ADDRESS="0x$(printf '%s' "$address" | tr 'A-F' 'a-f')"
fi
export CLEARINGHOUSE_SIGNER_ADDRESSES="${PAYER_ADDRESS:-}"
export CLEARINGHOUSE_ENABLE_ONCHAIN_LISTENER="${BATTERIES_ONCHAIN_LISTENER:-false}"
export CLEARINGHOUSE_RPC_URL_FILE="$SECRETS/rpc-url"

# Nothing below needs the values themselves again.
unset KEYSTORE_JSON KEYSTORE_JSON_B64 KEYSTORE_PASSWORD RPC_URL BATTERIES_OPERATOR_TOKEN BATTERIES_ENGINE_TOKEN \
  BATTERIES_GRANT_DESK_TOKEN SIGNER_WEBHOOK_TOKEN KAFKA_ACCOUNTING_SECRET KAFKA_PRODUCER_SECRET

clearinghouse serve --config-file /etc/clearinghouse.toml &
provider=$!

# The signer authorizes through the payment provider's webhook, so it starts only once that answers.
ready=0
for _ in $(seq 1 60); do
  kill -0 "$provider" 2>/dev/null || { echo "livepeer-paid: the payment provider stopped while starting" >&2; exit 1; }
  if curl -fsS http://127.0.0.1:8081/readyz >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "livepeer-paid: the payment provider was not ready after 60 s" >&2; kill "$provider"; exit 1; }

livepeer-signer --data-dir /data/node --config /etc/signer.toml &
signer=$!

stop() { kill -TERM "$signer" "$provider" 2>/dev/null || true; }
trap stop TERM INT

# One stopping takes the other with it: the platform restarts the pair, never half of it.
set +e
wait -n "$provider" "$signer"
status=$?
stop
wait
[ "$status" -eq 0 ] && status=1
exit "$status"
