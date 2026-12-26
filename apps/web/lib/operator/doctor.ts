import "server-only";

import { isRetiredPortal } from "@livepeer/config";
import type { SystemCheck } from "@livepeer/console";

import { roundStatus } from "../alerts/round";
import { peopleReadable } from "../auth/people";
import { signInConnected } from "../auth/session";
import { builderAccess } from "../builder-keys";
import { checkedEmailSetup } from "../email";
import { alertDestinations } from "../webhook";
import { env } from "../env";
import { instance } from "../instance";
import { storageStatus } from "../media/storage";
import { pushSetup } from "../push";

/** "just now", "40 seconds ago", "2 minutes ago". */
const ago = (ms: number): string => (ms < 10_000 ? "just now" : ms < 90_000 ? `${Math.round(ms / 1000)} seconds ago` : `${Math.round(ms / 60_000)} minutes ago`);

/** What to do when nothing is running the rounds of checks, by how the instance says they are run. */
const alertChecksFix = () =>
  env("CRON_SECRET")
    ? "CRON_SECRET is set, so a scheduler has to call /api/cron/alerts every minute with it as a bearer token (on Vercel, a cron in vercel.json; every minute needs the Pro plan). Or unset CRON_SECRET on a host whose server stays running, and it runs them itself."
    : "This host isn't keeping a server running between requests, so nothing runs the checks. Set CRON_SECRET and have a scheduler call /api/cron/alerts every minute with it as a bearer token.";

const DESTINATION_FIX = "Remove it under Alert settings in the console and add it again. If ALERT_WEBHOOK_URL is set in .env, correct it there or take it out, then restart: one that isn't Slack's or Discord's also needs ALERT_WEBHOOK_SECRET, whsec_ followed by what openssl rand -base64 32 prints";
const EMAIL_FIX = "Set SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD and EMAIL_FROM in .env as your mail service gives them, and SMTP_PORT if it isn't 587, then restart";

async function probe(url: URL, token?: string): Promise<number> {
  try {
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    return response.status;
  } catch {
    return 0;
  }
}

/** The same checks as `livepeer doctor`, run from inside the app. Never returns a secret. */
export async function runDoctor(): Promise<SystemCheck[]> {
  const checks: SystemCheck[] = [];
  const add = (name: string, ok: boolean, detail: string, fix?: string) => checks.push({ name, ok, detail, ...(fix && !ok ? { fix } : {}) });
  const mockOnly = env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true";

  try {
    const config = await instance();
    add("Instance config", true, `valid (${config.name})`);
    if (isRetiredPortal(config)) add("Sign-up", false, "open, with Studio off", "This arrangement is no longer offered: people sign in to an API page and nothing else. It still runs. Turn Studio on, or make sign-up by invitation or closed, under Settings.");
  } catch (error) {
    add("Instance config", false, "invalid", error instanceof Error ? error.message : "Fix instance.config.json");
  }

  const secret = env("SESSION_SECRET") ?? "";
  add("SESSION_SECRET", secret.length >= 32 || mockOnly, secret.length >= 32 ? "set" : mockOnly ? "development default (mock-only)" : "missing", "Set a 32+ character SESSION_SECRET in .env");

  if (!(await signInConnected())) add("Sign-in", false, "no sign-in service is connected, so nobody can sign in: the test sign-in works only on sample data", "Run ./livepeer setup --identity on the server for the bundle's own, or set auth.provider to \"oidc\" with its issuer and client id in the config, and OIDC_CLIENT_SECRET in .env");

  const files = await storageStatus();
  add(
    "File storage",
    files.status === "ok",
    files.status !== "ok" ? files.detail : files.kind === "s3" ? "object storage, reachable" : "this server's own disk, in DATA_DIR (set S3_BUCKET to use object storage)",
    files.kind === "s3" ? "Check S3_BUCKET, S3_ENDPOINT, S3_REGION and the access key in .env, and that the key may read, write and delete in that bucket" : "Set S3_BUCKET and the other S3_* values in .env to keep files in object storage, or make DATA_DIR writable",
  );

  // Alerts to operators' phones are optional: no credentials is fine, half-set or unreadable ones are not.
  if ((await instance()).surfaces.mobileConsole === true) {
    const setup = await pushSetup();
    add("Alerts to iPhone", setup.ios.state !== "problem", setup.ios.state === "none" ? "not set up (optional)" : setup.ios.detail, "Set APNS_KEY (the .p8 file as base64 on one line), APNS_KEY_ID and APNS_TEAM_ID in .env, and mobile.ios.bundleId in the config");
    add("Alerts to Android", setup.android.state !== "problem", setup.android.state === "none" ? "not set up (optional)" : setup.android.detail, "Set FCM_SERVICE_ACCOUNT (the service account's JSON as base64 on one line) in .env, and mobile.android.firebase in the config from the same Firebase project");
  }

  // Email is optional too. Asked of the mail server itself, since a wrong password looks the same as a right one here.
  const email = await checkedEmailSetup();
  add("Email", email.state !== "problem", email.state === "none" ? "not set up (optional), so alerts aren't emailed" : email.detail, EMAIL_FIX);

  // No receiver is called: a call is an alert. Alert settings sends a test.
  const destinations = await alertDestinations();
  const broken = destinations.filter(({ problem }) => problem !== null);
  add("Alert destinations", broken.length === 0, broken.length > 0 ? broken.map(({ name, problem }) => `${name}: ${problem}`).join("; ") : destinations.length > 0 ? `to ${destinations.map(({ name }) => name).join(", ")}` : "none added (optional)", DESTINATION_FIX);

  // Alerts are only sent by the rounds of checks. With nothing running them, nobody is told anything and nothing says so.
  const round = await roundStatus();
  if (round.status !== "off") {
    add("Alert checks", round.status !== "overdue", round.status === "running" && round.lastAt !== null ? `running (last round ${ago(Date.now() - round.lastAt)})` : round.status === "starting" ? "starting: the first round hasn't run yet" : "nothing has run them in the last five minutes", alertChecksFix());
  }

  // The console's lists of people read names and emails from sign-in, where sign-in is Keycloak.
  const names = await peopleReadable().catch(() => "unavailable" as const);
  if (names) {
    add(
      "Names and emails",
      names === "yes",
      names === "yes" ? "read from sign-in (Keycloak)" : names === "not_allowed" ? "Keycloak refused" : "Keycloak didn't answer just now",
      names === "not_allowed"
        ? "In Keycloak's console, give the sign-in client a service account with the realm-management role view-users, and the optional client scope kc-admin-api. The Team page (Customers, where you charge people) has the steps under How to fix, and `livepeer grant-names` on the host does the same."
        : "Check that Keycloak is running. Until it answers, the console lists people by id.",
    );
  }

  if (mockOnly) {
    add("Engine", true, "skipped in mock-only mode");
    add("Payment provider", true, "built-in mock");
    return checks;
  }

  const url = (await instance()).engine?.url ?? env("ENGINE_URL");
  if (!url) {
    add("Engine", false, "ENGINE_URL is not set", "Set ENGINE_URL in .env, or MOCK_ONLY=1 to run without the engine");
    return checks;
  }
  const ready = await probe(new URL("/readyz", url));
  add("Engine", ready === 200, ready === 200 ? "reachable" : ready === 0 ? "unreachable" : `HTTP ${ready}`, `Check the engine is running at ${url}`);
  if (ready !== 200) return checks;

  const reader = env("ENGINE_READER_TOKEN");
  const readerStatus = reader ? await probe(new URL("/v1/jobs?limit=1", url), reader) : -1;
  add("Reader token", readerStatus === 200, reader ? (readerStatus === 200 ? "accepted" : `refused (HTTP ${readerStatus})`) : "missing", "ENGINE_READER_TOKEN must be an auditor key issued by the engine");

  const admin = env("ENGINE_ADMIN_TOKEN");
  // A tenant's own grant answers a tenant admin or an auditor, and refuses every other kind with 403.
  const adminStatus = admin ? await probe(new URL("/v1/clearinghouse/grant", url), admin) : -1;
  add("Admin token", adminStatus === 200, admin ? (adminStatus === 200 ? "accepted" : `refused (HTTP ${adminStatus})`) : "missing", "ENGINE_ADMIN_TOKEN must be a tenant admin key. An actor (builder) key or a clearinghouse admin key is refused with 403.");
  add("Payment provider", adminStatus === 200, adminStatus === 200 ? "reachable through the engine" : "not verified", "Fix the admin token; the grant is read through the engine");

  // Whether someone signing in for the first time gets an engine key of their own. Without one they can run nothing.
  const access = await builderAccess();
  if (!access) {
    add("Keys for new sign-ins", true, 'not given: payments.provider isn\'t "batteries", so people who sign in work on sample data');
  } else {
    const able = await access.check();
    add("Keys for new sign-ins", able.ok, able.detail, able.ok || able.problem === "admin_refused" ? undefined : "On the console's Funding page, choose a fund under New people and set what each new person starts with");
  }
  return checks;
}
