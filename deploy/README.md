# Deploy

`compose.yaml` is both the local development setup and the standard way to self-host. `./livepeer setup`
drives it; you can also run Compose directly:

```bash
INSTANCE_DIR=$PWD docker compose -f deploy/compose.yaml --env-file .env up -d
```

## Services

| Service | Profile | What it is |
|---------|---------|------------|
| `app` | always | This repository: Studio, console, API, MCP |
| `db` | always | Postgres 17, the instance's own database. No published port |
| `migrate` | always | The app image, run once on every `up`: applies pending migrations, then exits |
| `storage` | always | Garage, an S3-compatible object store, for uploaded files. No published port |
| `storage-init` | always | The app image, run once on every `up`: prepares the storage's bucket and key, then exits |
| `engine` | `network` | The pinned livepeer-builder engine (`lpb serve`) |
| `discovery` | `network` | livepeer/node's discovery service, which the engine reads. Built from the pinned commit with one patch, which raises the size limit on a source's answer (`images/discovery/Dockerfile`) |
| `clearinghouse` | `network` | Clearinghouse Batteries, the payment provider |
| `signer` | `network` | The livepeer/node remote signer |
| `identity` | `identity` | Keycloak, the bundle's own sign-in, with its realm built in |
| `identity-db` | `identity` | Postgres' own image, run once on every `up`: makes Keycloak's database, then exits |

Who may make an account is `auth.signUp` in the config, set by `./livepeer setup --sign-up open|invite|closed`
or on the console's Settings page. Setup starts an instance with Studio at `invite` and a
`headless` one at `closed`; `open` needs selling on (`--mode merchant`). Once the
Settings page has been saved its answer is the one in force, and `./livepeer doctor` says so in its
"developer console" row.

Without the `network` profile only the app, its database and its storage start, in mock-only mode or pointed at an engine
you already run (`ENGINE_URL`). The `identity` profile is separate from it: either can run without the other.

## Database

The bundle runs its own Postgres, with its data in the `db-data` volume and a password `./livepeer setup`
generates (`POSTGRES_PASSWORD`). The `migrate` service brings it to the release's schema before the app
starts, on `setup`, on `upgrade` and on a plain `docker compose up`. If a migration fails nothing is changed,
the app is not started, and `setup` and `upgrade` say so. `./livepeer doctor` and `/api/health` report
whether the database is reachable and whether its schema is the one this release expects.

Everything the instance keeps is in the database: users' and operators' phone sessions, the operators' audit
log, reports, blocks and takedowns of shared characters, what alerts have noticed and said, and what the
console's Settings and Models pages change. The console never writes `instance.config.json`, which
stays mounted read-only: what it saves is laid over that file, and "Reset to deployed config" goes back to
it. Uploaded files are in the bundle's storage (see File storage). The `app-data` volume is no longer written to.

Names and emails are never stored in the clear: where one has to be kept it is encrypted with
`SESSION_SECRET`. Keep that secret with your backups, or a restored database shows people by their ids only
and every phone signs in again.

`./livepeer backup` copies this with everything else (below). To copy only the database, or put it back:

```bash
docker compose -f deploy/compose.yaml --env-file .env exec -T db pg_dump -U livepeer livepeer > backup.sql
docker compose -f deploy/compose.yaml --env-file .env exec -T db psql -U livepeer livepeer < backup.sql
```

To use a Postgres you already run, set `DATABASE_URL` in `.env`: the app and `migrate` use it instead. If it
is a pooled address, also set `DATABASE_URL_UNPOOLED` to the direct one, which migrations need. The bundled
`db` still starts and sits idle; to leave it out, add an override file with `-f` after `compose.yaml`:

```yaml
services:
  db: !reset null
  migrate:
    depends_on: !reset []
```

## File storage

Files people upload (pictures up to 20 MB, videos up to 200 MB) go straight from the browser or phone to
object storage with a short-lived signed address, and are read back the same way. The app's server never
receives them, and the storage key never leaves it. `docs/media-storage.md` has the design.

**This bundle runs its own storage**, so there is nothing to set up: [Garage](https://garagehq.deuxfleurs.fr),
an S3-compatible server, as one node with its files in the `storage-data` volume. `./livepeer setup`
generates its secrets (the `STORAGE_*` values in `.env`), and the `storage-init` service prepares its bucket
and key before the app starts, on `setup`, `upgrade` and a plain `docker compose up`. It has no published
port. Browsers and phones send a file to the instance's own address and the app passes it on to storage
without holding it, so a reverse proxy in front of the app (the VPS template's Caddy) needs no change, and
no CORS rule is needed. Garage is AGPL-3.0 software, run here as its maintainers publish it.

The database holds the record of each file and the `storage-data` volume the file, so they are backed up together:
`./livepeer backup` does.

**To use a storage service of your own instead**, anything that speaks the S3 API, set these in `.env`.
Files then go straight from the browser or phone to that service, and the bundled `storage` sits idle:

| Variable | Cloudflare R2 | AWS S3 | Backblaze B2 |
|----------|---------------|--------|--------------|
| `S3_BUCKET` | your bucket | your bucket | your bucket |
| `S3_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` | `https://s3.<region>.amazonaws.com`, with `S3_FORCE_PATH_STYLE=false` (outside this bundle it can be left empty) | `https://s3.<region>.backblazeb2.com` |
| `S3_REGION` | `auto` | the bucket's region | the bucket's region |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | an API token for that bucket: object read and write | an IAM user allowed `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` on the bucket's objects and `s3:ListBucket` on the bucket | an application key for that bucket |

Keep the bucket private: the app signs every address it hands out. Browsers send files from your site's
address, so the bucket has to allow it (phones don't need this). The rule, as each provider's CORS setting
takes it:

```json
[{ "AllowedOrigins": ["https://your-instance.example"], "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
```

If you let in a Studio at an address of its own (`docs/any-gateway.md`), add that address to `AllowedOrigins` too, or
uploads from it are refused.

If the app's server reaches storage at a different address than your users do (a storage server on a private
network, published under a media domain), put the users' address in `S3_PUBLIC_ENDPOINT`. A proxy in front
of storage must pass the `Host` header through unchanged, since the signature covers it.

Outside this bundle, with no `S3_BUCKET`, files are kept on the app's own disk in `DATA_DIR`. That is
right for development, and can't work on a host with no disk.
`./livepeer doctor` and `/api/health` say which is in use and whether it can be reached. Uploads that were
started and never finished are removed within the hour by the same round of checks that sends alerts.

Back up a bucket of your own with your provider's tools, alongside the database.

## Back up, or move to another machine

```bash
./livepeer backup                                                  # everything in one locked file, then it starts again
./livepeer move                                                    # the same, and this copy stays off
./livepeer restore <file> --domain video.example.com               # on a machine with nothing set up
```

[getting-started.md](../docs/getting-started.md#move-it-to-a-server) has the move step by step.

- **What is in the file.** `.env` and the files beside it, `instance.config.json`, the network's credentials and the wallet, every
  database on the bundle's Postgres (the app's, Keycloak's, card payments'), uploaded files, and what the engine, the payment
  provider and the signer keep. A database or storage of your own (`DATABASE_URL`, `S3_ENDPOINT`) isn't: it stays where it is and
  the new copy uses it too.
- **It is locked with a password you choose**, of 12 characters or more (scrypt and AES-256-GCM). Nobody can open it without that,
  and it can't be recovered. Whoever has both has the wallet and every secret of the instance. While it is written and
  opened, a copy that isn't locked is on this machine's disk, in a folder only your account can read, and is then deleted.
- **It stops while it is copied**, so nothing is half in the file. A video being made then is lost. The file is read back before
  the command says it is done.
- **One copy at a time.** Two would pay from one wallet, each with its own record of what was spent. After `move` the old copy
  refuses to start until `./livepeer move --undo`. Starting it with Compose directly goes round that, so don't. A backup of an
  instance with a wallet opens only once you say the original is off.
- **`restore` writes over nothing.** It needs a copy of the code with nothing set up in it, at the same version as the one the
  file came from or a later one, on a machine that hasn't run an instance. If it fails before it starts the instance, it takes away
  what it wrote. If starting is what fails, `./livepeer setup` carries on.
- **`--domain`** gives the config, the console's saved settings and the bundle's own sign-in the new address. Without it the
  address stays as it was. Another sign-in provider has to be told the new `/auth/callback` address by you.
- **From a script**, `--password-stdin` reads the password, `--yes` says yes to what a terminal would ask, and `--json` prints
  the result.

Tried on 31 December 2026 between two copies on one Linux machine, from `localhost` to a domain, with the bundle's sign-in and the
network services on an empty wallet: the password, an API key, an upload, the funds and the wallet all came across. Not tried: ETH
in the wallet, a Mac to a server, or a large library. On 1 January 2027 the three commands the console shows on Home were run as they
are, on sample data and one Linux machine: `install.sh` put Caddy on, opened the file and served the domain. Caddy made its own
certificate there, so a public one wasn't tried. Railway isn't covered: it keeps the same things in other places.

## Running the network profile

The network services pay for compute on Arbitrum One. `./livepeer setup`, run in a terminal on a new instance, sets them up
with a wallet of its own. To move an instance that runs on sample data to them:

```bash
./livepeer clearinghouse
```

Either asks which wallet should pay, has you save it, and starts everything, the bundle's own sign-in included. Stop it whenever
you like and run it again: it carries on from where it was. Then choose an amount in the console, under Funding, and send the
ETH for it. The instance can't be one that sells.
How it works, what it costs and how to take ETH back is in [`docs/clearinghouse-setup.md`](../docs/clearinghouse-setup.md).

### With files instead

To run it from a script, or with a wallet you have already funded, put three files that only you can give in `deploy/secrets/`:

1. `keystore.json`: an Ethereum keystore with a funded TicketBroker deposit and reserve.
2. `keystore-password`: its password, with no line break after it.
3. `rpc-url`: an Arbitrum One RPC address, the same way.

Then start it, and give the instance its place on the engine:

```bash
./livepeer setup --network
./livepeer connect-engine --grant-usd 50
./livepeer setup --network
```

ETH in a wallet that was already there is left where it is. To have what arrives in it set aside for jobs, run
`./livepeer clearinghouse` and say yes.

The first `setup --network` makes every other credential: what the payment provider, the signer and the engine know each
other by, in `deploy/secrets/` and `deploy/network.env`. It says which files it made and never what is in them, keeps any
that are there, and stops before starting anything while one of your three is missing. Git ignores both places. Back them
up with `.env`: the engine can't read what it has sealed without its `LPB_SECRET_KEY`. To keep them somewhere else, set
`NETWORK_DIR` to that folder whenever you run `./livepeer` or Compose.

Only the account that owns `deploy/secrets/` can read what is in it. The payment provider and the signer run as that account,
never as root, and each is given its own files: only the signer, and the small `wallet` service that sets its ETH aside, see the wallet. Setup writes the account to `.env` as
`NETWORK_USER`. Run as root, setup gives the files to an account number of their own, 10001. With rootless Docker, set
`NETWORK_USER=0:0` in your shell, which wins over `.env`: there, root inside a container is your own account outside it.

`connect-engine` asks the bundle's engine for its first admin key, makes the instance's tenant with a
grant of that many dollars, issues the admin key and the reader key the instance uses, and writes them to
`.env`. It prints none of them. The amount is the most the instance may give out, and it is bookkeeping:
the money is what the signer's wallet holds on chain. An engine issues its first admin key once, so the
command keeps it, in `.env` as `ENGINE_CLEARINGHOUSE_TOKEN` so an Owner can add to the grant from the
console, or with `--host-top-up` in `.env.clearinghouse-admin`, which the app does not read. Run again, it
changes nothing. It also sets `payments.provider` to `batteries` in `instance.config.json`, so that people's jobs are paid
through the engine, unless the instance sells. The last `setup --network` restarts the app with all of it.

Versions are pinned in `release.config.json` and copied into `.env` by `setup` and `upgrade`. The engine
and Clearinghouse Batteries don't publish images yet, so Compose builds them from the pinned Git commits on
first run. The files in `deploy/config/` come from builder-core-console's stack.

**Upgrading an instance that already ran the network profile resets the engine's database.** The engine's
migrations were consolidated into one first revision (`0100`) at engine v0.4.3, and an engine from then on
refuses a database made before it. There is no upgrade path and no downgrade. The instance keeps its own
database (people, conversations) and loses the engine's records: jobs, costs, keys, allocations and its
tenant. The keys in `.env` stop working with them. `AGENTS.md`, "Upgrade", has the steps in order. A fresh
install needs nothing.

**Status:** the `app` service is tested end to end in both presets. The `network` profile is modelled on
builder-core-console's stack and has been run with pretend ETH, not with real ETH or a paid job
([`docs/clearinghouse-setup.md`](../docs/clearinghouse-setup.md), "What has been tried").

## Alerts by email (optional)

With a mail server connected, every owner is emailed when funds run low, run out or are topped up, when the
engine stops being ready, and when jobs are failing. Everyone on the team chooses their own on the console's
Alerts page, which also sends a test and says whether the last one went. What an agent on
the team finds is emailed only to people who switch that on there.

- Any mail service with SMTP works: Resend, Postmark, Amazon SES, or your company's own. Put what it gives you in
  `.env` as `SMTP_HOST`, `SMTP_USERNAME` and `SMTP_PASSWORD`, with `EMAIL_FROM` as the address alerts come from,
  and restart. `SMTP_PORT` is 587 unless you set it. The service has to allow `EMAIL_FROM`, which usually means
  adding your domain there first.
- A password is only sent over an encrypted connection, and the server's certificate has to be a trusted one.
- Set `domain` in the config, or the emails can't link to the console.
- The same round of checks runs these and the phones' alerts (below), so on Vercel they need `CRON_SECRET` too.
- `./livepeer doctor` says what is missing. The System page also asks the mail server whether it accepts the
  sign-in.

## Alerts to a webhook (optional)

The same alerts can go to up to ten places for the whole team: channels in Slack, Discord or Microsoft Teams, or any
address that takes a call. An owner adds each in the console under Alerts, then Settings, chooses which alerts it gets and
sends a test. Nothing has to be set or restarted for that.

One more can be set in `.env`, for an address on this server's own network, or to keep it out of the console. It is listed
with the others, where its alerts are chosen, and can't be removed there.

- **Slack or Discord.** Make a webhook for the channel, put its address in `.env` as `ALERT_WEBHOOK_URL`, and restart.
- **Teams.** Add it in the console.
- **Anything else.** Set `ALERT_WEBHOOK_URL`, and `ALERT_WEBHOOK_SECRET` to what
  `echo "whsec_$(openssl rand -base64 32)"` prints. Give the receiver the same secret.
- The address has to be `https`, unless it is on this server or its own network, such as `http://n8n:5678/alerts`.

Slack, Discord and Teams get a message in their own format. For anything else, each call is a `POST` of JSON:

```json
{
  "type": "alert",
  "timestamp": "2026-12-25T09:30:00.000Z",
  "data": {
    "instance": "Acme Video",
    "kind": "funds_low",
    "over": false,
    "title": "Funds are running low",
    "about": "Jobs stop when the money runs out. Funding shows what is left and how to add more.",
    "url": "https://video.acme.com/console/funding"
  }
}
```

`type` is `test` for a test, with `kind` null. `kind` is `engine_not_ready`, `jobs_failing`, `jobs_waiting`,
`funds_low`, `reports_waiting` or `agent_finding`, whose title is an agent's own words. `over` is true when what an earlier call told of has ended.
`url` is null until `domain` is set in the config. As with email, on Vercel these need `CRON_SECRET`.

Calls are signed as [Standard Webhooks](https://www.standardwebhooks.com) describes, in the `webhook-id`,
`webhook-timestamp` and `webhook-signature` headers, and its libraries check them. Answer with any 2xx status
within 10 seconds. A call that fails is tried again after 1, 5 and 30 minutes, then 2 and 6 hours, with the same
`webhook-id`, so a receiver can ignore one it already has.

## Alerts to operators' phones (optional)

With `surfaces.mobileConsole` on, an operator's phone can be told when the engine isn't ready, jobs are failing,
funds are running low or a report is waiting (`docs/mobile/plan.md` §18.9). The instance sends these itself, straight to Apple and
Google, with credentials from the developer accounts that publish your app. There is no relay, and without
credentials the console on phones works as before and says alerts aren't set up.

- **iPhone.** In your Apple Developer account, give the app's identifier the Push Notifications capability and
  create an APNs authentication key. Put it in `.env` as `APNS_KEY` (the `.p8` file as base64 on one line:
  `base64 -i AuthKey_XXXXXXXXXX.p8`), with `APNS_KEY_ID` and `APNS_TEAM_ID`. The app is the one named in
  `mobile.ios.bundleId`.
- **Android.** Create a Firebase project and register the app under `mobile.android.applicationId`. Put the
  project's public values in the config as `mobile.android.firebase` (`projectId`, `appId`, `apiKey`,
  `senderId`), and a service account that may send messages and nothing else in `.env` as
  `FCM_SERVICE_ACCOUNT` (its JSON file as base64 on one line).
- The server must be able to reach `api.push.apple.com`, `api.sandbox.push.apple.com` (development builds),
  `fcm.googleapis.com` and `oauth2.googleapis.com` on port 443.
- Alerts are sent by a round of checks each minute. This bundle's server runs them itself, with a timer, and
  there is nothing more to set up. On a host with no server between requests (Vercel), set `CRON_SECRET` and
  have a scheduler call `/api/cron/alerts` each minute with it as a bearer token; that also stops the timer,
  so don't set it here. `templates/vercel/` has the schedule for Vercel Cron, which runs each minute on the
  Pro plan and at most daily on Hobby. `./livepeer doctor` and the System page say when nothing has run the checks for five
  minutes. An instance that is down sends nothing, so watch the instance itself from outside.
- `./livepeer doctor` says, for each platform, whether alerts are set up and what is wrong if they are half
  set. The web console's System page says the same, and whether Apple or Google last refused the credentials.

## Templates

- `templates/vps/` — a plain VPS: install script and a Caddy reverse proxy.
- `templates/fly/` — Fly.io, app only, pointed at an engine you run elsewhere.
- `templates/vercel/` — Vercel, app only, with a managed Postgres such as Neon. Read its README first.
- `images/` — the images a host without Compose runs: the app, the pinned engine, and the payment provider
  and signer as one container. `docs/railway.md` is the plan they belong to.

## Sign-in on a public address

The presets sign in with a test sign-in that lets anyone in as a sample user, or as the sample operator.
That is fine for a first look and never for an instance people can reach, so a production build offers it
only to the machine the instance runs on and to private networks, and not at all once the config names a
public `domain`. Anyone else who tries is told the instance needs an identity provider. To publish an
instance, connect one first: the bundle's own (`./livepeer setup --identity`, below), or any other with
`auth.provider` `"oidc"`, its issuer and client id in the config, and `OIDC_CLIENT_SECRET` in `.env`. Until then you can look at it from the server, or through an SSH tunnel
(`ssh -L 3000:127.0.0.1:3000 <server>`, then `http://localhost:3000`).

`ALLOW_TEST_SIGN_IN=1` in `.env` turns this off, for a demo that is meant to be open to anyone, or one
something else in front of it already protects.

## The bundle's own sign-in

The bundle can run its own identity provider, so an instance's sign-in depends on nobody else. It is
[Keycloak](https://www.keycloak.org), run as its maintainers publish it, with one realm and its sign-in pages built in
(`packages/identity`). The plan and its decisions are in `docs/sign-in-keycloak.md`.

```bash
./livepeer setup --identity
```

That starts the `identity` service, points `auth` in `instance.config.json` at it, and writes what it needs
to `.env` (`IDENTITY_URL`, `IDENTITY_APP_URL`, `IDENTITY_NAME`, `IDENTITY_ADMIN_PASSWORD` and
`OIDC_CLIENT_SECRET`). A config that already names an identity provider is left as it is. Later runs of
`setup` and `upgrade` keep the service on.

- **Where it is.** On a server it shares the instance's domain, at `https://<domain>/identity`, and the
  proxy in front passes `/identity/*` to `127.0.0.1:8180` (`templates/vps/Caddyfile`). On your own machine
  it is `http://identity.localhost:8180/identity`.
- **What people can sign in with.** An email address and a password, or a passkey. Making an account asks
  for an email, a password and a name. Anyone can make one; who the instance lets in is still `auth.signUp`. Password reset and email verification are off
  until Keycloak has an SMTP account (its console, Realm settings, Email).
- **Google.** Set `GOOGLE_SIGN_IN=true`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` before the
  first start, with `<IDENTITY_URL>/realms/livepeer/broker/google/endpoint` as the Google client's redirect
  address, and add `"google"` to `auth.methods`.
- **Operators.** Whoever has the realm role `operator` is an owner of the instance, shown on Team as "From
  your identity provider". Give it in Keycloak's console (Users, the person, Role mapping). The owner link
  and invitations work as they do with any provider.
- **Its console.** `<IDENTITY_URL>/admin`, user `admin`, with the password in `IDENTITY_ADMIN_PASSWORD`.
  Setup made that account, and it is yours to keep. Nothing an instance needs day to day is done there:
  the owner gets in with the link from `setup`, the team is invited from the console, and people
  register themselves. It is for the extras, such as Google after the first start, or an SMTP account.
- **One sign-in page.** `setup --identity` sets `auth.oidc.signInPage` to `"provider"`, so Sign in in the
  app opens Keycloak's page directly: it has every way to sign in, and making an account. The app's own
  page then shows only when a sign-in didn't complete. An instance pointed at Keycloak before this adds
  that setting to its config.
- **How it looks.** Its pages are the app's own sign-in card, in the theme the person has on screen, with
  the instance's name, mark (`logo.symbol`) and colours (`theme`). `setup` passes those on each time it
  runs, so a change to the config shows after `./livepeer setup`. A realm made before the pages existed
  shows Keycloak's own until its login theme is set: in Keycloak's console, the `livepeer` realm, Realm
  settings, Themes, Login theme, `livepeer`.
- **The way out for someone without an account.** The sign-in page links to the app, "look around without
  an account". An instance without the user app links to its developer pages instead, "read the docs
  without an account", and only while sign-up is `open`, since a private instance shows a guest nothing.
  `setup` works this out from the config each time it runs (`IDENTITY_BROWSE_URL`), so after changing who
  may sign in, run `./livepeer setup` again.
- **Read once.** The realm is made the first time the service starts. After that the app's address, the
  name, the client secret and Google are changed in Keycloak's console, not in `.env`.
- **Its records.** Names, email addresses and password hashes are in a database called `keycloak` on the
  bundle's Postgres. The app's own tables hold none of them. `./livepeer backup` copies it with the rest.
- **Memory.** About 600 MB.

`./livepeer doctor` checks that it answers and that it calls itself what the config calls it, and that the
admin can read people's names and emails from it.

### Names and emails in the console

The console's Team and Customers pages show who people are by asking Keycloak when the page is opened. The instance keeps no
copy. The sign-in client reads them with a service account that may view users and nothing else. A realm made by
this release is set up for it. `./livepeer setup` and `./livepeer upgrade` give an older one what it lacks, and
`./livepeer grant-names` does that on its own. If you replaced Keycloak's first admin with your own, those can't
sign in to it: those pages then list ids, with How to fix for an owner, three changes in Keycloak's console.

### Optional: a named admin for Keycloak

Keycloak calls the admin that setup makes temporary and shows a banner saying so. That is a label. The
account does not expire, and an instance can run on it for good. Its password sits in `.env`, or in the
host's variables, beside every other secret of the instance.

For a public instance you may want an admin of your own, whose password is nowhere but with you. In
Keycloak's console, in the `master` realm: add a user and switch "Email verified" on, set its password
with "Temporary" off, and give it the realm role `admin`. Sign out, sign in as the new user, and only then
delete `admin`. Keep `IDENTITY_ADMIN_PASSWORD` (on Railway, `KC_BOOTSTRAP_ADMIN_PASSWORD`) where it is: it
opens nothing once that user is gone, and Keycloak does not start without it. Keycloak makes its admin
from those settings only the first time it ever starts.

### Google, after the first start

The realm already has a Google provider, switched off. Make a Google OAuth client (a web application)
with the redirect address `<IDENTITY_URL>/realms/livepeer/broker/google/endpoint`. In Keycloak's console,
in the `livepeer` realm, open Identity providers, `google`, put in the client's id and secret, and switch
it on. Then add `"google"` to `auth.methods` in the instance's config.

### Another Keycloak, or another provider

Any OpenID Connect provider works: set `auth.oidc.issuer` and `clientId`, and `OIDC_CLIENT_SECRET` in
`.env`. A provider says who is an operator with a `roles` or `groups` claim containing `operator`. Where it
keeps roles somewhere else, name the place:

```json
"auth": {
  "provider": "oidc",
  "oidc": {
    "issuer": "https://id.example.com/realms/acme",
    "clientId": "livepeer",
    "methodParam": "kc_idp_hint",
    "operatorClaim": { "path": "realm_access.roles", "value": "operator" }
  }
}
```

With a Keycloak of your own, the console lists people by id until the client may read them. Put an
admin's password in `IDENTITY_ADMIN_PASSWORD` and run `./livepeer grant-names --admin-user <name>`, or follow How
to fix on the Team page (Customers, where you charge people). With another provider it lists ids.

`realm_access.roles` is where Keycloak puts realm roles unless a mapper says otherwise. They are in the
access token by default, so add them to the ID token or userinfo (the `roles` client scope's "realm roles"
mapper has a switch for each).

## Studio

Studio is an app of its own that starts beside the instance, in the same container and at the same address, and uses only
the public API. There is nothing to set. A host that can run only one process needs a second one for it: run `apps/studio`
there with `LIVEPEER_URL` and `APP_URL` both set to the instance's address and an `APP_SECRET`, and give the instance its
address as `STUDIO_URL`. More: `docs/studio-as-an-app.md`.

## Your first owner

An instance starts with nobody running it. How its first owner gets in depends on how it was deployed:

- **This bundle.** `./livepeer setup` prints a link. Open it, sign in, and the console is yours. It works
  once, for 72 hours; `./livepeer invite-operator` prints another.
- **Any other host, before the engine's admin token is set.** Sign in and open `/console`. The instance
  says nobody runs it yet and offers to make you its owner. It offers this once, and only while
  `ENGINE_ADMIN_TOKEN` is empty and sign-in is a real identity provider, so being first gains a stranger
  nothing they could spend. Set the instance up, then add the engine's tokens.
- **Any host, with the admin token already set.** From a checkout, with the instance's `SESSION_SECRET` in
  the environment: `./livepeer invite-operator --url https://your-instance.example`.
- **An identity provider that marks operators.** Someone whose sign-in carries `operator` in its `roles`
  or `groups` is an owner with no other step.

`./livepeer doctor` and `/api/health` say whether the console has an owner. If someone else set up a
keyless instance before you, the offer is gone: use `invite-operator` to get in, and remove them on Team.
Everyone after the first owner joins by an invitation from Team.

## Where each part can run

The app can go wherever a Next.js server or the Docker image runs. The engine, the payment provider and the
remote signer are long-running services with their own state and keys: they run in this bundle's `network`
profile or on machines of your own, never on a serverless host. An app deployed apart from them reaches the
engine through `ENGINE_URL`.

A serverless host (Vercel) keeps no server between requests and no disk, and that costs these things today:

| | Compose, a VPS, Fly | Vercel |
|---|---|---|
| The instance's own state (sessions, team, reports, settings, alerts state) | In Postgres | In Postgres, the same |
| Features still on mock data (generations, library, conversations, characters, API keys, plans, credit, workspaces: `docs/data-sources.md`) | Work, and are lost on restart | Unreliable: the data is in one process's memory and requests land on several. Not fixed until each goes live |
| Uploaded files | The bundle's own storage, a service of yours (`S3_*`), or the disk | A storage service of yours (`S3_*`): there is no disk. Without it, uploads are refused and say why |
| Alerts, by email and to operators' phones | The server's own timer | A scheduler calling `/api/cron/alerts` each minute: Vercel Cron on the Pro plan, or one of your own on Hobby |
| Engine, payment provider, signer | The `network` profile | Elsewhere, always |
