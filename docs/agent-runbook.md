# Self-hosting with an agent: runbook

For a coding agent walking a person through putting their own instance online. `AGENTS.md` is the
reference for each command (flags, output, exit codes). This is the order to do things in, who does each
step, how to tell it worked, and where people get stuck. Someone who only wants to see it first starts with
`skills/set-up-livepeer/SKILL.md`, on their own computer.

## How to use this

- Do the steps marked **Agent** yourself. Stop at each step marked **Person**, say exactly what you need
  and why, and wait.
- These always stay with the person. Never do them, even if asked: creating accounts, accepting terms,
  paying or adding a subscription, and typing or pasting a secret. Give them the page or the command.
- Never print a secret, and never ask for one in chat. Secrets go from the person straight into `.env` on
  the server, or into the host's own settings page.
- After every stage run the check it names. Don't go on until it passes.
- Don't run paid jobs against a live engine without the person saying so.
- Start in mock-only mode. It needs no keys and no money, and the person sees the product working within
  minutes. Add real sign-in, then the real network, one at a time.

## Choose a path

| | A. One server (recommended) | B. Vercel and managed services |
| --- | --- | --- |
| What runs where | Everything on one Linux server, from this repository's Compose bundle | The web app on Vercel, Postgres on Neon, files in an S3 bucket, the engine on a server anyway |
| Accounts the person needs | A server provider and a domain | Vercel, Neon, a storage provider, a domain, an identity provider, and a server provider once the engine is real |
| Steps only the person can do | About five | About a dozen |
| Choose it when | They want it running with the least to manage. This is the default | They already run on Vercel, or want no server for the web app |

If the person has no preference, use path A.

## What every public instance needs

Ask for these before starting, so nothing stalls halfway.

| Need | Why | Who |
| --- | --- | --- |
| A domain or subdomain they can point at the instance | HTTPS, and sign-in's return address | Person |
| Real sign-in | The built-in test sign-in lets anyone in as the test operator, so it must never face the internet | Path A: nobody, the bundle runs its own (Keycloak). Path B, or a provider they already use: Person creates a client there |
| For the real network only: a funded Ethereum keystore, its password and an Arbitrum One RPC address | The signer pays for compute | Person. Skip in mock-only mode |

Any OpenID Connect provider works in place of the bundle's own (Keycloak, Auth0, PymtHouse and others).
Its client needs one setting: an allowed redirect address of `https://<domain>/auth/callback`. From it you
need the issuer address and the client id (not secret), and the person keeps the client secret for step A5.

If they already have an instance on another machine and want it here with everything in it, don't set up a new one: do A1 to A3,
then follow "Move it to a server" in [getting-started.md](getting-started.md#move-it-to-a-server). They run `./livepeer move` and
type the password themselves, because the file holds their wallet.

## Path A: one server

### A1. A server (Person)

Ask for a Debian or Ubuntu server with 2 vCPUs and 4 GB of memory, a public address, and SSH access for
you. Ports 22, 80 and 443 open and nothing else. Have them turn on the provider's backups.

Before the real network (A9), have them read the provider's acceptable-use policy for wording about
cryptocurrency: the signer holds a funded key, and some providers forbid that.

Check: `ssh <server> 'uname -a && nproc && free -g'`.

### A2. Point the domain at it (Person)

An `A` record for the domain, to the server's address. Check: `dig +short <domain>` prints that address.
It can take a few minutes.

### A3. Install what the bundle needs (Agent)

On the server, as root. These are the installs `deploy/templates/vps/install.sh` makes. The script also
starts and publishes the instance in one go; doing it in steps lets the person see it privately first and
connect sign-in before it is public.

```bash
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | sh && apt-get install -y nodejs; }
command -v caddy >/dev/null || apt-get install -y caddy
```

Then clone this repository on the server (the address you got this file from) and work from its root.

Check: `docker compose version && node --version` (Node 22 or later).

### A4. Start it privately, in mock-only mode (Agent)

Three questions for the person first.

Ask whether their users get an app to make things in. Yes is `--preset full`. No is `--preset headless`,
which serves the API and a developer console where people make keys.

Ask whether they will charge people to use it. No is the default and needs no flag: they pay for everything
that runs. Yes adds `--mode merchant`. Customers pay by card once the owner has run `./livepeer cards`
on the server and given it their Stripe key (`docs/card-payments.md`). Never ask for that key in a chat.

Ask who should be able to sign in. Only their own team is `--sign-up closed`, where headless starts. People
they invite is `--sign-up invite`, where an instance with the app starts. Anyone is `--sign-up open`, which is
refused unless it has the app and charges people. All of this can be changed later in the admin.

```bash
./livepeer setup --preset full --json
./livepeer doctor --json
```

Add the flags their answers call for to the first line. Its output says `sign_up`, and `doctor` has a row "developer console" that says who can reach it.

On a headless instance tell the person that a key belongs to whoever makes it. A backend that uses one key
spends that person's credits, shares their limits (four jobs at once, 120 requests a minute) and stops if
their account is suspended or deleted.

The first run builds the image and takes a few minutes. `setup` prints one JSON line with `"ok":true`;
`doctor` exits 0. The app listens on the server's loopback address only, so nothing is public yet.

Let the person look at it through a tunnel from their own machine, then open `http://localhost:3000`:

```bash
ssh -L 3000:127.0.0.1:3000 <server>
```

Every sign-in method there signs in as a test user. Tell them this is a preview on mock data.

### A5. Real sign-in (Agent)

The bundle runs its own identity provider, Keycloak, so this step needs no account anywhere
(`deploy/README.md`, "The bundle's own sign-in").

1. In `instance.config.json` set `"domain": "<domain>"`. Do this first: the sign-in service reads the
   instance's address once, the first time it starts.
2. `./livepeer setup --identity --json`. It starts the service, points `auth` in the config at
   `https://<domain>/identity`, generates its secrets into `.env`, and waits for it.
3. If only the team should get in for now, run `./livepeer setup --sign-up closed --json`. A headless
   instance is closed already unless A4 changed it. While sign-up is open, whatever Starting budget gives on the
   admin's Funding page (A9) goes to anyone who signs in, and `doctor` warns about it. If the admin's
   Settings page has been saved, it decides who may sign in and `doctor` says so. Change it there.

People sign in with an email address and a password, or a passkey. For Google as well, the person makes a
Google OAuth client first and its three values go in `.env` before step 2 (`deploy/README.md`).

Check: `./livepeer doctor --json` has `sign-in` and `names and emails` passing. The second says the admin's
Team and Customers pages can show who people are. Setup grants that itself, and so does `./livepeer upgrade` for an instance
made by an earlier release. If it fails, run `./livepeer grant-names --json` and check again. If that says
Keycloak didn't accept its admin, the person has replaced the first admin with their own: they follow How to
fix on the console's Team page (Customers, where you charge people), three changes in Keycloak's console. The address itself answers once the instance is
published in A6, at `https://<domain>/identity/realms/livepeer/.well-known/openid-configuration`.

Tell the person that Keycloak has a console of its own at `https://<domain>/identity/admin`, user `admin`,
with the password on the `IDENTITY_ADMIN_PASSWORD` line of `.env`. They read it there themselves. Don't
print it.

**With another provider instead (Person, then Agent).** The person creates the provider's client with
redirect address `https://<domain>/auth/callback` and gives you the issuer and client id. Set
`"auth": { "provider": "oidc", "oidc": { "issuer": "<issuer>", "clientId": "<client id>" }, "signUp": "invite" }`
with only the `"methods"` the provider's login page offers. The person pastes the client secret after
`OIDC_CLIENT_SECRET=` in `.env`, on that one line. Then `./livepeer setup --json`. When that provider is a
Keycloak of their own, the admin lists people by id until its client may read them:
`./livepeer doctor --json` then has `names and emails` failing. The person puts a Keycloak admin's password
after `IDENTITY_ADMIN_PASSWORD=` in `.env` and you run `./livepeer grant-names --admin-user <their admin> --json`,
or they follow How to fix on the Team page (Customers, where you charge people). With any other provider those pages list ids, and nothing reads names yet. If the provider keeps
roles somewhere other than a `roles` or `groups` claim, see `auth.oidc.operatorClaim` in `deploy/README.md`.

Check: `curl -s -o /dev/null -w '%{redirect_url}\n' 'http://127.0.0.1:3000/auth/start?method=email'`
prints an address at the identity provider, not at the instance's own sign-in page.

### A6. Publish it (Agent)

```bash
sed "s/{\$DOMAIN}/<domain>/" deploy/templates/vps/Caddyfile > /etc/caddy/Caddyfile && systemctl reload caddy
```

Caddy gets the HTTPS certificate itself. Check: `curl -fsS https://<domain>/api/health` answers
`"status":"ok"`, and its `"owner"` is `"none"`.

### A7. The first owner (Person)

Have the person open `https://<domain>/console` and sign in. While the instance has no owner and no
`ENGINE_ADMIN_TOKEN`, it shows "Set up <name>" with one button, "Become the owner". Do this straight
after A6: the offer goes to whoever opens that page first.

If the page is a 404 (the admin token is already set, or someone got there first):

```bash
./livepeer invite-operator --url https://<domain> --json
```

Give the person the `url` from its output. It works once, for 72 hours. If a stranger claimed the
instance, the person removes them on the admin's Team page afterwards.

Check: `/api/health` reports `"owner":"set"`. If sign-in ends on "Sign-in didn't complete", read the
app's log for a line starting `[auth] sign-in failed:` (`docker logs livepeer-app-1 2>&1 | grep '\[auth\]'`).
`invalid_client` means the client secret in `.env` doesn't match the provider's.

### A8. Hand over (Agent)

Run `./livepeer doctor --json` once more and tell the person, in plain words:

- the address, and that they are the owner;
- that it is in mock-only mode: generations, the library and credit are sample data until the real network
  is connected (`docs/data-sources.md` lists what is mocked);
- how to add teammates (Team in the admin), and how to upgrade (`git pull && ./livepeer upgrade --json`);
- how to back up: they run `./livepeer backup` in a terminal and choose the password. It puts everything in one locked file, and
  the instance stops for the moment that takes. They keep the file somewhere else, and the password apart from it. Never ask for
  the password in a chat.

### A9. The real network (Person decides; do not start it unasked)

This connects the instance to the Livepeer network through the bundle's own engine, payment provider and
signer, and from then on jobs cost real money.

- **The short way (Person).** On the server, in this folder, they run `./livepeer clearinghouse`. It makes the wallet, has them
  save it, starts everything and prints a link. In the console they then choose an amount and send the ETH for it. You never
  see the wallet. Skip to `./livepeer doctor --json`. The rest of this step is for a wallet they have already funded.
- It needs three files in `deploy/secrets/`: the keystore, its password and the RPC address, as "Running the network
  profile" in `deploy/README.md` says. The person places them; you never read them.
- Then `./livepeer setup --network --json`. It makes every other credential the services need, and stops with the names of
  the files if one of the three is missing.
- **Ask the person how much the instance's grant starts with**, in dollars. It is the most the instance
  may give out, and it is bookkeeping: the money is what the signer's wallet holds. Then
  `./livepeer connect-engine --grant-usd <amount> --json`, which makes the instance's tenant and grant on
  the engine and writes its admin and reader keys to `.env` without printing them. Run
  `./livepeer doctor --json` until the engine, reader token, admin token and provider rows pass.
- **Give people a way to pay for what they run (Person decides the amounts).** Each person gets an engine
  key of their own the first time they sign in, and an allowance to start from. `connect-engine` has set
  `payments.provider` to `batteries` for this; run `./livepeer setup --network --json` so the app starts with it. The
  person then opens Funding in the admin, and under Starting budget chooses what each
  new person starts with. That is real money per sign-up, so it is theirs to decide. `doctor` then has
  a row "keys for new sign-ins" that must pass. Without it people can sign in and look around, but nothing
  they ask for runs on the network. Nobody creates or pastes a builder key by hand: `BUILDER_API_KEY` is
  for development and a production build ignores it. To fix the choice in the deployed config instead, set
  `payments.newAccounts` to `{ "grantId": "<id>", "allowanceUsd": "2.00" }`; the admin's choice wins over it.
- If someone still can't run anything, the reason is in the app's log on a line starting
  `[auth] no engine key`, and on the admin's System page.
- **This profile has been run with pretend ETH and not with real ETH or a paid job.** Tell the person so before they fund
  anything, and suggest the smallest amount first.
- Make sure A7 is done first: the setup page closes once `ENGINE_ADMIN_TOKEN` is set.

## Path B: Vercel and managed services

`deploy/templates/vercel/README.md` is the reference. The order that works:

| # | Step | Who |
| --- | --- | --- |
| B1 | Import the repository as a Vercel project. Choose **Import single project** for `apps/web` (Vercel offers a multi-service setup because of the Dockerfile; decline it). Root Directory `apps/web` | Person creates the account and team; Agent can drive the import |
| B2 | Build command `pnpm -w run db:migrate && pnpm run build`, install command `pnpm install --frozen-lockfile`, or copy the template's `vercel.json` to `apps/web/vercel.json` | Agent |
| B3 | Add Neon from the project's Storage tab. Turn on a database branch for **Preview**. Turn Neon's own **Auth** off | Person accepts Neon's terms; Agent sets the options |
| B4 | Secrets in the project's environment variables: `SESSION_SECRET`, `CRON_SECRET`, `OIDC_CLIENT_SECRET` | Person |
| B5 | `MOCK_ONLY=1`, and `INSTANCE_CONFIG_JSON` with the config on one line (sign-in as in A5), for Production | Agent |
| B6 | A private S3 bucket with the CORS rule from `deploy/README.md` for the instance's address, and a token limited to that bucket. `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` for Production | Person creates the account, subscription and token and pastes its two keys; Agent does the rest |
| B7 | Deploy. `/api/health` reports `"database":"ok"` and `"storage":{"kind":"s3","status":"ok"}` | Agent |
| B8 | The first owner, as in A7 | Person |

The engine, payment provider and signer never run on Vercel. For the real network they go on a server
(A9), and `ENGINE_URL` and the two engine tokens go in Vercel's environment variables.

## Where people get stuck

- **A secret copied with a line break.** `openssl rand … | pbcopy` copies a trailing newline, and the app
  uses the value as stored. Generate secrets with `openssl rand -base64 32 | tr -d '\n' | pbcopy`.
- **The test sign-in on a public address.** The presets' test sign-in lets anyone in as the sample
  operator, so a production build answers it only from the server and private networks, and not at all
  once the config names a public `domain`. Visitors to a published instance that skipped A5 see "This
  instance has only its test sign-in". Don't set `ALLOW_TEST_SIGN_IN=1` unless the person wants an open
  demo.
- **Preview deployments migrating production (Vercel).** Without a database branch for Preview, every
  preview build runs migrations against the production database.
- **Variables changed, nothing happened (Vercel).** Variables are read when a deployment is built.
  Redeploy after changing any.
- **Sign-in comes back to "didn't complete".** Read the `[auth] sign-in failed:` line in the server's log
  (Vercel: the project's Logs). It names the step and the provider's error code.
- **`/console` is a 404 for the person who deployed.** They aren't an operator yet. See A7.
- **Dashboards that ask to verify identity or accept new terms.** Hand those to the person and wait.
- **Uploads refused on a host with no disk.** `/api/health` says `"storage":{"status":"unavailable"}`
  until the `S3_*` values are set.
- **After an upgrade the engine won't start, and its log names the database's schema revision.** An older
  release made the engine's database, and there is no upgrade path from it. The reset loses the engine's
  records, so ask the person first, then follow `AGENTS.md`, "Upgrade". The instance's own database is
  untouched.
