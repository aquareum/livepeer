// What each program is started with. The same settings files as the Docker bundle's (deploy/config), with this machine's
// paths and ports given on top, so the two can't drift apart.
import path from "node:path";

import { ENGINE, ROOT } from "./programs.mjs";

/** Where the settings files and the program that sets ETH aside are, unless an app has them somewhere else. */
export const FILES = { config: path.join(ROOT, "deploy/config"), setAside: path.join(ROOT, "packages/network/bin/set-aside.mjs") };
const local = (port) => `127.0.0.1:${port}`;

/** SQLAlchemy's address for a file: `sqlite+aiosqlite:////data/x.db`, or `sqlite+aiosqlite:///C:/data/x.db`. */
export const sqliteAddress = (file) => `sqlite+aiosqlite:///${file.replaceAll("\\", "/")}`;

/** The internal ports, which are whichever are free. Only the engine's is chosen, since other programs are told it. */
export const PORTS = ["discovery", "discoveryMetrics", "webhook", "management", "kafka", "signer", "signerMetrics"];

/** The engine's settings, which `lpb` needs for its other commands too. `networkEnv` is what `network.env` says. */
export const engineEnv = ({ dir, ports, networkEnv }) => ({
  ...networkEnv,
  LPB_DATABASE_URL: sqliteAddress(path.join(dir, "engine.db")),
  LPB_HTTP_HOST: "127.0.0.1",
  LPB_HTTP_PORT: String(ports.engine),
  LPB_DISCOVERY_URL: `http://${local(ports.discovery)}/discovery`,
  LPB_SIGNER_URL: `http://${local(ports.signer)}`,
  LPB_BATTERIES_URL: `http://${local(ports.management)}`,
  LPB_MAX_SESSIONS_PER_ACTOR: "4",
});

/**
 * The programs in the order they start. Each says when it is ready at `ready`. The wallet's file and password are named to
 * the signer and to the program that sets ETH aside, and to no other. `instance` is the address of the instance that uses
 * them, which that program asks whether its owner wants the ETH back. A `script` is ours, and run by Node.
 */
export function plan({ dir, programs, ports, networkEnv, address, files = FILES, instance = "" }) {
  const secret = (name) => path.join(dir, "secrets", name);
  const wallet = ["--keystore-file", secret("keystore.json"), "--keystore-password-file", secret("keystore-password")];
  return [
    {
      name: "clearinghouse",
      command: programs.clearinghouse,
      args: [
        "serve", "--config-file", path.join(files.config, "clearinghouse.toml"),
        "--db-path", path.join(dir, "clearinghouse.db"),
        "--creds-file", secret("clearinghouse.toml"),
        "--enable-auth-webhook", local(ports.webhook),
        "--enable-management-api", local(ports.management),
        "--kafka-bind", local(ports.kafka),
        "--enable-onchain-listener", "--signer-addresses", address, "--rpc-url-file", secret("rpc-url"),
      ],
      ready: `http://${local(ports.management)}/readyz`,
    },
    {
      name: "discovery",
      command: programs.discovery,
      args: ["--config", path.join(files.config, "discovery.toml"), "--data-dir", path.join(dir, "discovery"), "--listen", local(ports.discovery), "--metrics-listen", local(ports.discoveryMetrics)],
      ready: `http://${local(ports.discoveryMetrics)}/readyz`,
    },
    {
      name: "signer",
      command: programs.signer,
      args: [
        "--config", path.join(files.config, "signer.toml"),
        "--data-dir", path.join(dir, "signer"),
        "--listen", local(ports.signer),
        "--metrics-listen", local(ports.signerMetrics),
        "--rpc-url-file", secret("rpc-url"),
        ...wallet,
        "--auth-webhook-file", path.join(dir, "run", "webhook-url"),
        "--auth-webhook-headers-file", secret("webhook-headers"),
        "--kafka-broker", `kafka://${local(ports.kafka)}`,
        "--kafka-username-file", secret("kafka-username"),
        "--kafka-password-file", secret("kafka-password"),
        "--kafka-outbox-db", path.join(dir, "signer-events.sqlite"),
      ],
      // Not /readyz, which fails for as long as the wallet has nothing set aside, and a new one hasn't.
      ready: `http://${local(ports.signerMetrics)}/healthz`,
    },
    {
      name: "engine",
      command: programs.engine,
      args: [...ENGINE, "serve"],
      env: engineEnv({ dir, ports, networkEnv }),
      ready: `http://${local(ports.engine)}/readyz`,
    },
    {
      name: "wallet",
      script: files.setAside,
      args: [path.join(dir, "secrets"), programs.chain, ...(instance ? [instance] : [])],
    },
  ];
}
