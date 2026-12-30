// A whole instance on Railway (docs/railway.md). Apply it from the repository root:
//
//   railway config plan                      # what would change, changing nothing
//   railway config apply                     # the app, its database and its uploads bucket, on sample data
//   LIVEPEER_NETWORK=1 railway config apply  # the same, with the engine, discovery and payment services
//   LIVEPEER_NETWORK=1 LIVEPEER_APP_ENGINE=1 railway config apply
//                                            # and the app reads from the engine, once it has its engine keys
//   LIVEPEER_IDENTITY=1 railway config apply # with the instance's own sign-in (Keycloak), beside any of the above
//   LIVEPEER_NETWORK=1 LIVEPEER_SET_ASIDE=on railway config apply
//                                            # and sets aside the ETH that arrives in the wallet, so jobs can spend it
//   LIVEPEER_NETWORK=1 LIVEPEER_APP_ENGINE=1 LIVEPEER_CARDS=1 railway config apply
//                                            # and the service that takes customers' cards, which waits for Stripe's keys
//   LIVEPEER_FOLLOW_MAIN=1 railway config apply # with the app built from main on every merge, beside any of the above
//
// Each flag adds services, and an apply without a flag that was used before plans to delete what it added,
// volumes included (LIVEPEER_FOLLOW_MAIN adds none: without it the app returns to the published image). Read
// the plan first, and keep the flags an instance was made with.
//
// The instance's own config (its name, domain, sign-in, features) lives in Railway, as the app's
// INSTANCE_CONFIG_JSON, and this file keeps whatever is there. Until it is set the app runs the built-in
// `full` preset. To change it, edit the JSON and send it on one line, as docs/railway.md shows:
//
//   jq -c . instance.config.json | railway variable set INSTANCE_CONFIG_JSON --stdin -s app
//
// So an apply from any checkout leaves the instance's sign-in and domain as they are.
//
// No secret is written here. A secret variable is `preserve()`, which keeps whatever value Railway already
// holds, and the value is put there once with `railway variable set` (docs/railway.md, section 5).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { bucket, defineRailway, github, image, postgres, preserve, project, ref, service, volume } from "railway/iac";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// The registry, organisation and pins are the ones Compose uses.
const pins = JSON.parse(read("../release.config.json"));
const registry = `${pins.registry}/${pins.org}`;
const paidTag = `${pins.provider.ref.slice(0, 12)}-${pins.signer.ref.slice(0, 12)}`;

// The program that holds the wallet's key is part of its tag, so a plan shows when it has changed (deploy/images/pins.mjs).
const walletProgram = createHash("sha256");
for (const file of ["packages/cli/lib/clearinghouse.mjs", "packages/cli/lib/set-aside.mjs", "deploy/images/wallet/entrypoint.sh", "deploy/images/wallet/Dockerfile"]) walletProgram.update(read(`../${file}`));
const walletTag = `${pins.signer.ref.slice(0, 12)}-${walletProgram.digest("hex").slice(0, 12)}`;

// So is the helper that lets the console read the engine's log and discovery's (docs/server-logs.md).
const helperProgram = createHash("sha256");
for (const file of ["deploy/helper/go.mod", "deploy/helper/main.go", "deploy/images/engine/Dockerfile", "deploy/images/discovery/Dockerfile"]) helperProgram.update(read(`../${file}`));
const helperTag = helperProgram.copy().digest("hex").slice(0, 12);
// Discovery's image also has the list of GPU operators it asks. The app is given the same list, because the log only says
// which place in it didn't answer.
const operatorList = read("../deploy/config/discovery.toml");
const discoveryTag = `${pins.signer.ref.slice(0, 12)}-${helperProgram.update(operatorList).digest("hex").slice(0, 12)}`;
const operators = [...(/^Nodes = \[([^\]]*)\]/m.exec(operatorList)?.[1] ?? "").matchAll(/^\s*"([^"]+)"/gm)].map(([, address]) => address).join(",");

const network = process.env.LIVEPEER_NETWORK === "1";
// The app stays on sample data until the instance has its place on the engine (`ENGINE_ADMIN_TOKEN` and
// `ENGINE_READER_TOKEN` set on the app), so starting the network services changes nothing people see.
const appOnEngine = network && process.env.LIVEPEER_APP_ENGINE === "1";
// The instance's own sign-in (docs/sign-in-keycloak.md). The app is pointed at it in INSTANCE_CONFIG_JSON,
// once the service has its address.
const identity = process.env.LIVEPEER_IDENTITY === "1";
// The app built by Railway from main, once CI has passed for the commit, instead of the published image
// (docs/railway.md, section 4). Only the app: the engine, the signer and what they hold move when a pin does.
const followMain = process.env.LIVEPEER_FOLLOW_MAIN === "1";
// Whether a service sets aside, for jobs, the ETH that arrives in the paying wallet (docs/railway.md, section 3). "on" adds it,
// "off" keeps it and has it leave the ETH where it is, and unset is no such service.
const setAside = network ? process.env.LIVEPEER_SET_ASIDE || undefined : undefined;
if (setAside !== undefined && setAside !== "on" && setAside !== "off") throw new Error(`LIVEPEER_SET_ASIDE must be on or off, not "${setAside}"`);
// The service that takes customers' cards on Stripe's page (docs/railway.md, section 3). It takes none until it has Stripe's
// keys, and nobody is offered credits until an Owner turns selling on in the console.
const cards = appOnEngine && process.env.LIVEPEER_CARDS === "1";
/** The versions of the parts this instance has, under the names the app knows them by (deploy/images/tags.mjs). */
const running = JSON.stringify({
  ...(network ? { engine: `${pins.engine.ref}-${helperTag}`, discovery: discoveryTag, payments: paidTag } : {}),
  ...(setAside ? { wallet: walletTag } : {}),
  ...(identity ? { identity: pins.identity.version } : {}),
});
// Where the sign-in page sends someone who has no account, the rule `./livepeer setup` follows for the bundle.
// "app" (the default) is the app, for an instance that has one. "developers" is the developer pages, for an
// instance without the user app while anyone may sign up. "none" is no link, for one where only the team or
// invited people sign in. This file never reads the instance's config, so it is told.
const BROWSE: Record<string, string> = { app: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}/", developers: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}/developers", none: "" };
const browseChoice = process.env.LIVEPEER_IDENTITY_BROWSE ?? "app";
const browse = BROWSE[browseChoice];
if (browse === undefined) throw new Error(`LIVEPEER_IDENTITY_BROWSE must be app, developers or none, not "${browseChoice}"`);
// Where the volumes live. Railway put the first ones in its default region; moving a volume is destructive,
// so the file names the region it is in.
const region = process.env.LIVEPEER_RAILWAY_REGION ?? "us-west2";

// Another service's address on the project's private network.
const internal = (name: string, port: number, path = "") => `http://\${{${name}.RAILWAY_PRIVATE_DOMAIN}}:${port}${path}`;

export default defineRailway(() => {
  const db = postgres("db");
  const media = bucket("media", { region: "iad" });

  // The app and the card payment service are one image, so the two always speak the same version.
  const fromApp = followMain
    ? { source: github(`${pins.org}/${pins.repo}`, { branch: "main", checkSuites: true }), build: { builder: "DOCKERFILE" as const, dockerfilePath: "Dockerfile" } }
    : { source: image(`${registry}/livepeer:${pins.version}`) };

  const app = service("app", {
    ...fromApp,
    preDeploy: "node migrate.cjs migrations",
    healthcheck: "/api/health",
    env: {
      PORT: "3000",
      // The preset is read only while INSTANCE_CONFIG_JSON is unset: the JSON wins.
      INSTANCE_CONFIG: "/app/presets/full.json",
      INSTANCE_CONFIG_JSON: preserve(),
      SESSION_SECRET: preserve(),
      // What this apply sets the other services to, so Chat can say when main asks for newer (deploy/images/tags.mjs).
      RUNNING_PARTS: running,
      // Only read when sign-in is a real identity provider that needs one.
      OIDC_CLIENT_SECRET: preserve(),
      DATABASE_URL: db.env.DATABASE_URL,
      // The pre-deploy command also makes the database the instance's own sign-in keeps its records in.
      ...(identity ? { IDENTITY_DATABASE: "keycloak" } : {}),
      // And the one the card payment service keeps its records in.
      ...(cards ? { CARD_PAYMENTS_DATABASE: "card_payments" } : {}),
      // Railway's buckets are private, so files pass through the app's own address.
      S3_BUCKET: ref(media, "BUCKET"),
      S3_ACCESS_KEY_ID: ref(media, "ACCESS_KEY_ID"),
      S3_SECRET_ACCESS_KEY: ref(media, "SECRET_ACCESS_KEY"),
      S3_REGION: ref(media, "REGION"),
      S3_ENDPOINT: ref(media, "ENDPOINT"),
      S3_PUBLIC_ENDPOINT: "app",
      S3_FORCE_PATH_STYLE: "false",
      ...(appOnEngine
        ? {
            ENGINE_URL: internal("engine", 8080),
            // Where the helpers beside these two answer, so an owner can ask Chat what went wrong (docs/server-logs.md).
            ENGINE_LOG_URL: internal("engine", 8079),
            DISCOVERY_LOG_URL: internal("discovery", 8079),
            GPU_OPERATORS: operators,
            ENGINE_ADMIN_TOKEN: preserve(),
            ENGINE_READER_TOKEN: preserve(),
            // Optional: lets an Owner add to the instance's grant from the console.
            ENGINE_CLEARINGHOUSE_TOKEN: preserve(),
            // Optional: the paying wallet's public address, so Funding can say how expensive a job it can pay for.
            PAYER_ADDRESS: preserve(),
            // Funding offers Add ETH only while something sets aside what arrives.
            ...(setAside ? { WALLET_SETS_ASIDE: setAside === "on" ? "1" : "0" } : {}),
            ...(cards ? { CUSTOMER_PAYMENTS_URL: internal("cards", 8095) } : {}),
          }
        : { MOCK_ONLY: "1" }),
    },
  });

  // Keycloak with the instance's realm built in (deploy/images/identity). It keeps its records in a database
  // of its own, `keycloak`, on the instance's Postgres, which the app's pre-deploy command makes. Its address
  // is asked for with `railway domain --service identity`, like the app's.
  //
  // Keycloak makes its admin once, the first time it starts, from the name and password here, and it will
  // not start with a name and no password. So the service fails until KC_BOOTSTRAP_ADMIN_PASSWORD is set,
  // which is what keeps it from ever starting with no admin at all. The realm reads the app's address, the
  // name and the client secret once as well, when it is made.
  const own = identity
    ? [
        service("identity", {
          source: image(`${registry}/livepeer-identity:${pins.identity.version}`),
          healthcheck: "/identity/realms/livepeer/.well-known/openid-configuration",
          env: {
            PORT: "8080",
            KC_HTTP_PORT: "8080",
            KC_HOSTNAME: "https://${{RAILWAY_PUBLIC_DOMAIN}}/identity",
            KC_DB_URL: "jdbc:postgresql://${{db.PGHOST}}:${{db.PGPORT}}/keycloak",
            KC_DB_USERNAME: "${{db.PGUSER}}",
            KC_DB_PASSWORD: "${{db.PGPASSWORD}}",
            KC_BOOTSTRAP_ADMIN_USERNAME: "admin",
            KC_BOOTSTRAP_ADMIN_PASSWORD: preserve(),
            IDENTITY_NAME: process.env.LIVEPEER_IDENTITY_NAME ?? "Livepeer",
            // Where its sign-in page sends someone without an account: the app unless told otherwise.
            IDENTITY_BROWSE_URL: browse,
            // The mark on its sign-in pages: the one the app serves, unless another address is given.
            IDENTITY_SYMBOL_URL: process.env.LIVEPEER_IDENTITY_SYMBOL_URL ?? "https://${{app.RAILWAY_PUBLIC_DOMAIN}}/brand/livepeer-symbol.svg",
            APP_URL: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}",
            // The client secret the realm is made with. The app is given the same value when it is pointed here,
            // so an instance that signs in some other way today keeps doing so until then.
            OIDC_CLIENT_SECRET: preserve(),
          },
        }),
      ]
    : [];

  if (!network) return project("livepeer", { resources: [db, media, app, ...own] });

  // Clearinghouse Batteries and the signer in one container (deploy/images/paid). Every value is a secret.
  const paidState = volume("paid-state", { region, sizeMB: 1024 });
  const paid = service("paid", {
    source: image(`${registry}/livepeer-paid:${paidTag}`),
    volumeMounts: { "/data": paidState },
    env: {
      RPC_URL: preserve(),
      KEYSTORE_JSON_B64: preserve(),
      KEYSTORE_PASSWORD: preserve(),
      BATTERIES_OPERATOR_TOKEN: preserve(),
      BATTERIES_ENGINE_TOKEN: preserve(),
      BATTERIES_GRANT_DESK_TOKEN: preserve(),
      SIGNER_WEBHOOK_TOKEN: preserve(),
      KAFKA_ACCOUNTING_SECRET: preserve(),
      KAFKA_PRODUCER_SECRET: preserve(),
    },
  });

  // Moves the ETH that arrives in the wallet to the deposit jobs are paid from, and back when an owner asks the app for that
  // (docs/railway.md, section 3). It is given the wallet `paid` has and no other secret, and it has no address of its own.
  const wallet = setAside
    ? [
        service("wallet", {
          source: image(`${registry}/livepeer-wallet:${walletTag}`),
          env: {
            RPC_URL: "${{paid.RPC_URL}}",
            KEYSTORE_JSON_B64: "${{paid.KEYSTORE_JSON_B64}}",
            KEYSTORE_PASSWORD: "${{paid.KEYSTORE_PASSWORD}}",
            SET_ASIDE: setAside,
            // Where it asks. The answer is no secret, and this address works whichever way the app listens.
            APP_URL: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}",
          },
        }),
      ]
    : [];

  // Takes customers' cards (docs/card-payments.md). It has no address of its own: the app passes Stripe's messages on. Its keys
  // are entered on this service, so the app never holds them. Which kind of key it may use is said there too.
  const cardPayments = cards
    ? [
        service("cards", {
          ...fromApp,
          start: "node card-payments.cjs",
          healthcheck: "/healthz",
          env: {
            PORT: "8095",
            MIGRATIONS_DIR: "card-payments-migrations",
            CUSTOMERS_PAY: "1",
            // Where Stripe is to send its messages. The service gives Stripe the address itself.
            WEBHOOK_URL: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}/api/card-payments/webhook",
            DATABASE_URL: "postgresql://${{db.PGUSER}}:${{db.PGPASSWORD}}@${{db.PGHOST}}:${{db.PGPORT}}/card_payments",
            ENGINE_URL: internal("engine", 8080),
            ENGINE_CLEARINGHOUSE_TOKEN: "${{app.ENGINE_CLEARINGHOUSE_TOKEN}}",
            STRIPE_SECRET_KEY: preserve(),
            STRIPE_WEBHOOK_SECRET: preserve(),
            TEST_PAYMENTS_ADD_FUNDS: preserve(),
            TAKE_REAL_PAYMENTS: preserve(),
          },
        }),
      ]
    : [];

  // livepeer/node's discovery service, with the bundle's list of orchestrators built into the image.
  const discovery = service("discovery", {
    source: image(`${registry}/livepeer-discovery:${discoveryTag}`),
    env: { HELPER_APP_URL: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}" },
  });

  const engineData = volume("engine-data", { region, sizeMB: 1024 });
  const engine = service("engine", {
    source: image(`${registry}/livepeer-engine:${pins.engine.ref}-${helperTag}`),
    healthcheck: "/livez",
    volumeMounts: { "/data": engineData },
    env: {
      PORT: "8080",
      // The image runs as its own user, and Railway mounts a volume as root.
      RAILWAY_RUN_UID: "0",
      LPB_ENGINE_ID: "livepeer",
      // Optional: where the engine keeps its records, when an upgrade had to start it on a new file
      // (docs/railway.md, section 6). Without it the engine uses its image's own path on the volume.
      LPB_DATABASE_URL: preserve(),
      LPB_DEFAULT_CURRENCY: "USD",
      LPB_LOG_JSON: "true",
      LPB_SECRET_KEY: preserve(),
      // As many of the control center's models at once as the app lets one person make (OPEN_GENERATIONS_LIMIT).
      LPB_MAX_SESSIONS_PER_ACTOR: "4",
      // Whom the helper beside it asks before it shows the engine's log. It answers on the private network only.
      HELPER_APP_URL: "https://${{app.RAILWAY_PUBLIC_DOMAIN}}",
      LPB_DISCOVERY_URL: internal("discovery", 8939, "/discovery"),
      LPB_SIGNER_URL: internal("paid", 8937),
      LPB_BATTERIES_URL: internal("paid", 8081),
      LPB_BATTERIES_TOKEN: "${{paid.BATTERIES_ENGINE_TOKEN}}",
      LPB_BATTERIES_GRANTS_TOKEN: "${{paid.BATTERIES_GRANT_DESK_TOKEN}}",
    },
  });

  return project("livepeer", {
    resources: [db, media, app, ...own, paidState, paid, ...wallet, ...cardPayments, discovery, engineData, engine],
  });
});
