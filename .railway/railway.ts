// A whole instance on Railway (docs/railway.md). Apply it from the repository root:
//
//   railway config plan                      # what would change, changing nothing
//   railway config apply                     # the app, its database and its uploads bucket, on sample data
//   LIVEPEER_NETWORK=1 railway config apply  # the same, with the engine, discovery and payment services
//   LIVEPEER_NETWORK=1 LIVEPEER_APP_ENGINE=1 railway config apply
//                                            # and the app reads from the engine, once it has its engine keys
//
// The instance's own config (its name, domain, sign-in, features) is instance.config.json at the repository
// root, the file Compose uses, when there is one. It is git-ignored and holds no secret. Without it the app
// runs the built-in `full` preset. LIVEPEER_INSTANCE_CONFIG names another file.
//
// No secret is written here. A secret variable is `preserve()`, which keeps whatever value Railway already
// holds, and the value is put there once with `railway variable set` (docs/railway.md, section 5).
import { existsSync, readFileSync } from "node:fs";
import { bucket, defineRailway, image, postgres, preserve, project, ref, service, volume } from "railway/iac";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// The registry, organisation and pins are the ones Compose uses.
const pins = JSON.parse(read("../release.config.json"));
const registry = `${pins.registry}/${pins.org}`;
const paidTag = `${pins.provider.ref.slice(0, 12)}-${pins.signer.ref.slice(0, 12)}`;

// One line of JSON for the app, or nothing when the instance has no config of its own.
const instanceConfigUrl = new URL(process.env.LIVEPEER_INSTANCE_CONFIG ?? "../instance.config.json", import.meta.url);
const instanceConfig = existsSync(instanceConfigUrl) ? JSON.stringify(JSON.parse(readFileSync(instanceConfigUrl, "utf8"))) : null;

const network = process.env.LIVEPEER_NETWORK === "1";
// The app stays on sample data until the instance has its place on the engine (`ENGINE_ADMIN_TOKEN` and
// `ENGINE_READER_TOKEN` set on the app), so starting the network services changes nothing people see.
const appOnEngine = network && process.env.LIVEPEER_APP_ENGINE === "1";
// Where the volumes live. Railway put the first ones in its default region; moving a volume is destructive,
// so the file names the region it is in.
const region = process.env.LIVEPEER_RAILWAY_REGION ?? "us-west2";

// Another service's address on the project's private network.
const internal = (name: string, port: number, path = "") => `http://\${{${name}.RAILWAY_PRIVATE_DOMAIN}}:${port}${path}`;

export default defineRailway(() => {
  const db = postgres("db");
  const media = bucket("media", { region: "iad" });

  const app = service("app", {
    source: image(`${registry}/livepeer:${pins.version}`),
    preDeploy: "node migrate.cjs migrations",
    healthcheck: "/api/health",
    env: {
      PORT: "3000",
      ...(instanceConfig ? { INSTANCE_CONFIG_JSON: instanceConfig } : { INSTANCE_CONFIG: "/app/presets/full.json" }),
      SESSION_SECRET: preserve(),
      // Only read when sign-in is a real identity provider that needs one.
      OIDC_CLIENT_SECRET: preserve(),
      DATABASE_URL: db.env.DATABASE_URL,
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
            ENGINE_ADMIN_TOKEN: preserve(),
            ENGINE_READER_TOKEN: preserve(),
            // Optional: lets an Owner add to the instance's grant from the console.
            ENGINE_CLEARINGHOUSE_TOKEN: preserve(),
          }
        : { MOCK_ONLY: "1" }),
    },
  });

  if (!network) return project("livepeer", { resources: [db, media, app] });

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

  // livepeer/node's discovery service, with the bundle's list of orchestrators built into the image.
  const discovery = service("discovery", {
    source: image(`${registry}/livepeer-discovery:${pins.signer.ref.slice(0, 12)}`),
  });

  const engineData = volume("engine-data", { region, sizeMB: 1024 });
  const engine = service("engine", {
    source: image(`${registry}/livepeer-engine:${pins.engine.ref}`),
    healthcheck: "/livez",
    volumeMounts: { "/data": engineData },
    env: {
      PORT: "8080",
      // The image runs as its own user, and Railway mounts a volume as root.
      RAILWAY_RUN_UID: "0",
      LPB_ENGINE_ID: "livepeer",
      LPB_DEFAULT_CURRENCY: "USD",
      LPB_LOG_JSON: "true",
      LPB_SECRET_KEY: preserve(),
      LPB_DISCOVERY_URL: internal("discovery", 8939, "/discovery"),
      LPB_SIGNER_URL: internal("paid", 8937),
      LPB_BATTERIES_URL: internal("paid", 8081),
      LPB_BATTERIES_TOKEN: "${{paid.BATTERIES_ENGINE_TOKEN}}",
      LPB_BATTERIES_GRANTS_TOKEN: "${{paid.BATTERIES_GRANT_DESK_TOKEN}}",
    },
  });

  return project("livepeer", {
    resources: [db, media, app, paidState, paid, discovery, engineData, engine],
  });
});
