# Railway: a whole instance on one service

Decided on 29 November 2026. Railway is where the project's own hosted instance runs and the path we show
people who want a full instance, with a real engine, without looking after a server. The Compose bundle
stays the reference for what runs and how the services are configured. This document is the plan, and
section 9 records what each built slice changed from it.

## 1. Why Railway

We compared a plain server, Fly.io, Render and Railway against one goal. A person's own coding agent
should be able to bring up everything from this repository on one service.

- The whole project is one file in the repository, `.railway/railway.ts`, which an agent applies with
  `railway config plan` and `railway config apply`. Both print JSON.
- Railway ships its own agent skill and MCP server (`railway setup agent`), and nearly every command takes
  `--json`.
- It has Postgres, volumes, a private network and S3-compatible buckets, so nothing has to live elsewhere.
- A destructive change needs an extra flag from a non-interactive caller, and plans hide secret values.

What it costs us is in section 3. The alternatives and why they lost are in section 8.

## 2. What runs

| Service | Image | Public | State | Notes |
| --- | --- | --- | --- | --- |
| `app` | this repository's app image | Yes, a Railway domain or the person's own | none of its own | Migrations run as the pre-deploy command |
| `db` | Railway Postgres | No | Railway's volume | The instance's own state |
| `media` | Railway bucket | No | the bucket | Uploads. Buckets are private, so files pass through the app (`S3_PUBLIC_ENDPOINT=app`) |
| `engine` | the pinned engine | No | a volume at `/data` | `lpb serve` |
| `discovery` | the pinned engine | No | none | `lpb discovery`, with the orchestrator list from a variable |
| `paid` | `livepeer-paid` (section 3) | No | a volume at `/data` | Clearinghouse Batteries and the signer in one container |
| `cards` | this repository's app image | No | its own database, `card_payments`, on `db` | Only with `LIVEPEER_CARDS`: takes customers' cards on Stripe's page |
| `wallet` | `livepeer-wallet` (section 3) | No | none | Only with `LIVEPEER_SET_ASIDE`: sets aside the ETH that arrives in the wallet |

Services reach each other at `<service>.railway.internal`. Only `app` gets a public address.

In mock-only mode only `app`, `db` and `media` are needed. That is the first thing a person sees, as with
the Compose bundle, and the three network services are added when they connect the real network.

## 3. The combined payment image

In the Compose bundle the signer shares the payment provider's network namespace and its volume, and both
read config and key files mounted from disk. A Railway service is one container with its own network and
at most one volume, and it has no file mounts. So the two run in one image, `livepeer-paid`.

- `deploy/images/paid/Dockerfile` copies the two programs out of the images the bundle already builds from
  the pinned commits. No upstream code is copied into this repository.
- `deploy/images/paid/entrypoint.sh` writes the files both programs expect under `/run/secrets` from
  environment variables, starts the payment provider, waits for it to be ready, starts the signer, and
  exits if either one stops so the platform restarts the pair.
- The config files are the bundle's own (`deploy/config/clearinghouse.toml` and `signer.toml`), copied in
  at build time, so there is one copy of each setting.
- `deploy/images/docker-bake.hcl` builds the engine, the payment provider, the signer and `livepeer-paid`
  from the pins in `release.config.json`.

The image also runs anywhere else that gives a service one container, Render included.

Variables the image reads:

| Variable | What it is |
| --- | --- |
| `RPC_URL` | An Arbitrum One RPC address |
| `KEYSTORE_JSON` or `KEYSTORE_JSON_B64` | The signer's keystore file, as it is or as base64 on one line |
| `KEYSTORE_PASSWORD` | Its password |
| `BATTERIES_OPERATOR_TOKEN`, `BATTERIES_ENGINE_TOKEN`, `BATTERIES_GRANT_DESK_TOKEN` | The payment provider's management credentials. The engine is given the second and third |
| `SIGNER_WEBHOOK_TOKEN` | What the signer presents to the payment provider |
| `KAFKA_ACCOUNTING_SECRET`, `KAFKA_PRODUCER_SECRET` | The two sides of the signing-event feed |
| `PAYER_ADDRESS` | Optional. Read from the keystore when empty |

Set `PAYER_ADDRESS` on the `app` service as well, to the wallet's public address, and what is left on Funding is never more than
the wallet has set aside for jobs. It also says how expensive a job the wallet can pay for. The app reads the wallet's public
figures on Arbitrum One and nothing else.

### Setting aside the ETH that arrives

ETH sent to the wallet pays for nothing until a second transaction moves it to the wallet's deposit and reserve. `LIVEPEER_SET_ASIDE=on`
adds a service, `wallet`, that sends it: the program the Compose bundle runs (`docs/clearinghouse-setup.md`), as an image of its own,
`livepeer-wallet`. It also has Funding offer Add ETH, by setting `WALLET_SETS_ASIDE=1` on `app`.

- **It moves what is there already.** As soon as it starts, everything in the wallet but 0.0005 ETH for network fees goes to the
  reserve, when that is under 0.05 ETH, and then the deposit. Say so to the wallet's owner before the first apply.
- **What it holds.** The wallet's file, its password and the RPC address, by reference to `paid`'s variables, so nobody enters them
  again and they stay in one place. A second service can then read the key. It has no public address, listens on nothing, holds no other
  secret, and its program moves ETH only between the wallet and the wallet's own deposit and reserve. It asks the RPC for Livepeer's contract address, so
  use a provider you trust, over `https`: a dishonest one could name another.
- **A changed program is a new image.** The image's tag is made from the program's own files, so an update's plan shows it and a
  person approves it before it is given the key.
- **Taking ETH back.** The program asks the app every few seconds what its owner wants, at `/api/wallet` on the app's own address
  (`APP_URL`). Funding offers Take your ETH back once it has been asked, so after an update that brings this, look for Manage on
  the Reserve line.
- **It is apart from `paid`.** When it stops, jobs are still paid for, and ETH that arrives waits.
- **Turning it off.** `LIVEPEER_SET_ASIDE=off` and an apply. To stop it at once, set `SET_ASIDE` to `off` on `wallet` in Railway,
  deploy that, and wait for its log to say `off`. Then change the flag as well, or the next apply turns it on again. Do this
  before taking ETH back by hand, or what comes back is set aside again. Taken back in the console, it isn't. `./livepeer clearinghouse withdraw` only turns off the
  Compose bundle's. Leaving the flag out plans to delete the service, which holds nothing of its own.

### Taking customers' cards

`LIVEPEER_CARDS=1`, beside `LIVEPEER_NETWORK` and `LIVEPEER_APP_ENGINE`, adds a service, `cards`, that takes cards on Stripe's page
(`docs/card-payments.md`). Applying it changes nothing a customer sees. Two things turn it on:

1. **In Railway, on `cards`, Variables:** `STRIPE_SECRET_KEY`, from your Stripe account. A live key also needs
   `TAKE_REAL_PAYMENTS=1`. A person enters these, and deploys. The service then sets up Stripe's webhook by itself.
2. **In the console, Settings,** an Owner turns selling on.

- **A test key on an instance with ETH in its wallet** gives away real jobs: test payments are free, and what they add is spent like
  any other credit. Only try it where everyone who can sign in is somebody you trust.
- **Before it has a key** it runs and answers that card payments aren't set up. It doesn't touch its database.
- **It adds credit with the app's `ENGINE_CLEARINGHOUSE_TOKEN`**, by reference, so set that on `app`. It has to be a clearinghouse
  admin key.
- **It is the app's image**, or built from `main` with it, so the two change together.
- **To stop taking cards**, turn selling off in the console. To take the key away, delete `STRIPE_SECRET_KEY` and deploy.

## 4. Images

Railway builds from a branch, not a commit, and only from repositories a project member can push to. So
every service runs a published image, unless an instance chooses to have the app built from `main` (below).

| Image | Built from | Published by |
| --- | --- | --- |
| `livepeer` | this repository | this repository's CI |
| `livepeer-engine` | the engine repository at its pin, with the helper that lets the console read its log (`docs/server-logs.md`) | this repository's CI, until the engine publishes its own |
| `livepeer-paid` | the payment provider and signer at their pins | this repository's CI |
| `livepeer-wallet` | this repository and the signer's own command line at its pin | this repository's CI |

The registry, organisation and pins come from `release.config.json`, as they do for Compose.

### Deploying the app on merge

A merge publishes the app's image again under the pinned version, and an instance keeps the build it has
until someone redeploys it. That is what a self-hoster should want.

An instance that should take every merge has Railway build the app from `main` instead. Railway deploys each
commit once every GitHub Actions run on it has finished, and skips it if one failed ("Wait for CI"). Each
deployment names its commit. This needs no Railway token in GitHub.

Apply with `LIVEPEER_FOLLOW_MAIN=1` beside the instance's other flags, reading the plan first. An apply
without it returns the app to the published image.

An instance without the user app that runs its own sign-in also sets `LIVEPEER_IDENTITY_BROWSE`, which says
where the sign-in page sends someone who has no account. `developers` is the developer pages, for an instance
anyone may sign up to. `none` is no link, for one where only the team or invited people sign in. Unset it is
`app`, which is right for an instance with the app.

- It needs Railway's GitHub app on the repository, and a project member who can push to it.
- Each deployment runs the app's migrations first, and the health check must pass before it takes traffic.
  Rolling back to an earlier deployment does not undo a migration.
- Merging is the approval: what reaches `main` reaches the instance, changes that spend money included.
- The engine, discovery, the signer and the sign-in service don't follow. They move when a pin does.
- Pull requests never reach the instance's project. PR environments are off there and stay off; previews have
  their own project (below).

Source: https://docs.railway.com/deployments/github-autodeploys (read 1 December 2026).

### Updating from GitHub

What doesn't follow `main` (the engine, discovery, the payment services, sign-in, and the project file itself)
moves with **Actions, Update the live site**, `.github/workflows/live-update.yml`. It needs nobody's computer,
and each approval can be given from a phone. It never starts by itself: a merge doesn't start it.

1. Someone with write access starts it on `main`. GitHub asks for approval before the key can be used.
2. Approved, it reads the live project and writes what would change on the run's page. Nothing changes. If the
   live site already matches, it ends here.
3. GitHub asks again. Approved, it backs up every volume, waits until the backups are complete, makes exactly
   the changes that were shown, and waits for every service to be running. An app that follows `main` is the exception:
   Railway holds its restart until every run on the commit has finished, this one included, so it restarts just after.
   Start a run once the app has deployed that commit, because one that waits for approval holds the app back too.

- **What was approved is what runs.** The first step saves the plan and the second applies that file. Railway
  refuses it if the live settings have changed since, and then the run is started again.
- **Removals.** It stops if a setting would be removed, unless it was started with "Allow settings to be
  removed". It never deletes a service, a volume or a database: do that in Railway.
- **The flags** the live instance was made with are written in the workflow. Change them there.
- **Chat says when there is one.** "Is there an update?" in the console compares what the last run set with what `main` asks for,
  and leads here (`docs/updates.md`).
- **"Only back up"** makes the backups and nothing else.
- **What is public.** The repository is, so a run's page is too. It shows names of services and settings, and
  hides every value. The saved plan may hold values, so it is encrypted with the key between the two steps.
- **Old backups make room for new ones.** Railway keeps ten backups made by hand for each volume, and each update adds
  one. When a volume is full, the update deletes the oldest one that an update made (`before-update-<run>`). It
  lists what it will delete before the second approval, and deletes nothing that wasn't listed. It never touches
  a backup with another name or one Railway made on a schedule, and always leaves the newest three that updates made.
  If that leaves no room, it names every full volume; someone deletes an old backup from each in Railway, then
  approves. "Only back up" deletes nothing.

**Setting it up, once, by an admin of the repository.** In GitHub, Settings, Environments, make `live`:

- Required reviewers: whoever may approve. Leave "Prevent self-review" off if that person also starts runs.
- "Allow administrators to bypass configured protection rules": off.
- Deployment branches and tags: Selected branches and tags, with `main` alone.
- Then the environment secret `RAILWAY_TOKEN`: a project token made in Railway, in the live project's
  Settings, Tokens, for `production`. Not an account or workspace token, which reach other projects.

Each step checks the first three before it uses the key, and stops if one is missing. To take the access away,
delete the token in Railway.

#### Going back

- **The versions.** Revert the pull request that moved the pin and run the workflow again. The old images stay
  published. If it can't wait, roll the service back in Railway, on its Deployments tab.
- **The data.** In Railway, open the volume's Backups tab, restore the one named `before-update-<run>`, and
  deploy. It puts back everything on that volume, so what happened since is lost. A restore has not been tried.

**Checked on the live project.** On 27 December 2026 "Only back up" backed up all three volumes with a project
token, and a run read the live project and found nothing to change. Making a change this way is still to be seen,
at the first update that has one.

Sources: https://docs.railway.com/cli/config, https://docs.railway.com/integrations/api,
https://docs.railway.com/volumes/backups (read 26 December 2026).

## 5. Secrets

The project file never holds a secret. Each secret variable is written as `preserve()`, which keeps
whatever value Railway already has, and the value is put there once with `railway variable set --stdin`.

- Generated by the agent, never shown: `SESSION_SECRET`, the six payment credentials in section 3,
  `LPB_SECRET_KEY`, `OPERATOR_API_TOKEN` when wanted, and for the instance's own sign-in
  `OIDC_CLIENT_SECRET` and `KC_BOOTSTRAP_ADMIN_PASSWORD`.
- Issued by the engine on first start and stored the same way: `ENGINE_ADMIN_TOKEN` (`lpb bootstrap-admin`)
  and `ENGINE_READER_TOKEN` (an auditor key).
- Entered by the person: `KEYSTORE_JSON`, `KEYSTORE_PASSWORD`, `RPC_URL`, and `OIDC_CLIENT_SECRET` when
  sign-in is another identity provider's. They type these into Railway's own variable editor or pipe them to
  `railway variable set --stdin` themselves. An agent never reads the keystore.

## 6. The flow

| # | Step | Who |
| --- | --- | --- |
| 1 | A Railway account, and `railway login` | Person |
| 2 | `railway init`, then `railway config apply` for the mock-only project: `app`, `db`, `media` | Agent |
| 3 | `railway domain` for the app, and the first owner signs in | Agent, then Person |
| 4 | Real sign-in: the instance's own, below. Or another provider, as in the runbook's A5 | Agent. With another provider, Person then Agent |
| 5 | The keystore, its password and the RPC address | Person |
| 6 | Generate the remaining secrets, apply the network services, issue the engine's keys | Agent |
| 7 | A grant and what new accounts start with, in the admin | Person |

A `./livepeer deploy railway` command will wrap steps 2, 3 and 6 with `--json` output, so the runbook's
Railway path is a handful of commands.

### The instance's own sign-in

Step 4 with nothing for the person to do. It adds one service, `identity`: Keycloak with its realm built in
(`docs/sign-in-keycloak.md`). From the repository root, with the flags the instance was made with:

```bash
# 1. The service, and the database it keeps its records in, which the app's pre-deploy step makes.
LIVEPEER_IDENTITY=1 railway config apply
railway domain --service identity

# 2. Its two secrets, made here and never shown. The app gets the same client secret.
openssl rand -base64 32 | tr -d '\n' | railway variable set OIDC_CLIENT_SECRET --stdin --service identity --skip-deploys
railway variable list --service identity --json | jq -j .OIDC_CLIENT_SECRET | railway variable set OIDC_CLIENT_SECRET --stdin --service app --skip-deploys
openssl rand -base64 32 | tr -d '\n' | railway variable set KC_BOOTSTRAP_ADMIN_PASSWORD --stdin --service identity

# 3. Point the app at it: in the instance's config, set auth to
#    { "provider": "oidc", "oidc": { "issuer": "https://<identity address>/identity/realms/livepeer",
#      "clientId": "livepeer", "methodParam": "kc_idp_hint", "signInPage": "provider" }, "signUp": "open",
#      "methods": ["email", "passkey"] }
jq -c . instance.config.json | railway variable set INSTANCE_CONFIG_JSON --stdin --service app
```

Check: `https://<identity address>/identity/realms/livepeer/.well-known/openid-configuration` answers with
that issuer, and `/auth/start?method=email` on the app redirects there.

- **The first deploy of `identity` fails, and is meant to.** Keycloak makes its admin once, the first time
  it starts, and never again from these variables. The project file names the admin, and Keycloak will not
  start with a name and no password, so it cannot start for the first time without one. Setting the
  password in step 2 deploys it again, and that one succeeds. Tell the person the failed deploy in the
  list is expected.
- **Wait for the app before step 2.** The apply redeploys the app, whose pre-deploy step makes the
  `keycloak` database. `/api/health` answering again says it has.
- **Names and emails in the admin.** A realm made by this release lets the admin's Users page read who people
  are. One made before 4 December 2026 doesn't until it is granted, once, from the repository root:
  `railway run --service identity -- ./livepeer grant-names --identity-url https://<identity address>/identity`.
  It reads the admin's password from the service's own `KC_BOOTSTRAP_ADMIN_PASSWORD` and prints none of it. Where
  the person has replaced that admin with their own, they follow How to fix on the Users page instead.
- **The admin is made for the person, and is theirs to keep.** Keycloak's console is at
  `https://<identity address>/identity/admin`, user `admin`, with the password in the `identity` service's
  variables in Railway, where they read it themselves. Nothing in this flow needs them to open it.
  Keycloak calls an admin made this way temporary, which is a label: it does not expire. Replacing it with
  a named admin is optional (`deploy/README.md`, "Optional: a named admin for Keycloak"). Don't present it
  as a step.
- **The realm is made once.** The app's address, the name and the client secret are read the first time
  only. After that they are changed in Keycloak's console.
- **An instance that already has people** gets new ids for all of them when its provider changes, and a
  session from before the change lasts for as long as it is used, 30 days at most without (`docs/web-sessions.md`). `./livepeer invite-operator` makes the owner a
  new link (run it with `railway run --service app --` so it has the instance's `SESSION_SECRET`).

### Starting the engine on a new database

An engine from v0.4.3 onward refuses a database an older one made (`AGENTS.md`, "Upgrade"). On Railway nothing
has to be deleted: give the engine a new file on the same volume, and the old one stays beside it.

1. Back up the volumes of `engine`, `paid` and `db`. Check that no job is queued or running.
2. Copy the app's `ENGINE_ADMIN_TOKEN`, `ENGINE_READER_TOKEN` and `ENGINE_CLEARINGHOUSE_TOKEN` to variables with
   other names. The way back needs them.
3. On `engine`, set `LPB_DATABASE_URL` to `sqlite+aiosqlite:////data/livepeer-builder-0100.db` without
   deploying. Then move the engine to the new pin's image. `/readyz` should name the new version.
4. Connect the instance again, as in section 9 under slice 4: inside the engine's container, make the first
   admin key, the tenant with its grant, and the reader key. Put the three on the app without showing them,
   and deploy it.
5. On the console's Funding page, choose again what new people start with.

To go back, return the engine to the old image, `LPB_DATABASE_URL` to
`sqlite+aiosqlite:////data/livepeer-builder.db`, and the app to the three old tokens.

## 7. Open before any key is funded

- **Railway's policy.** Checked on 29 November 2026. Its acceptable use policy forbids mining and does not
  forbid a service that holds a signing key or signs transactions. Read it again before funding a key, since
  a policy changes.
- **Key custody.** The keystore sits in a Railway variable. Use a wallet that holds only what the instance
  needs.
- **Plan limits.** The trial allows five services at 1 GB each. A full instance needs the Hobby plan.
- **One volume, one copy.** The payment records and the signer's outbox are on one volume. Railway backs
  volumes up on a schedule. A restore has not been tried.
- **Volume and downtime.** A service with a volume restarts with a short gap on each deploy.
- **A new project from the file.** The docs describe applying to a linked project, so `railway init` comes
  first.
- **The network profile has never been run here**, on Compose or anywhere else. Expect the first start to
  need debugging.

## 8. What we looked at and didn't choose

- **A plain server.** Runs the Compose file unchanged and stays the reference path in the runbook. Not
  chosen as the path we show first, because it leaves the person with a machine to patch.
- **Fly.io.** The only platform that runs the signer beside the payment provider without a combined
  image. No single file for the whole project, and the weakest company signals of the three.
- **Render.** One `render.yaml` and a deploy button, and the best-known name. Its agent tooling can't
  create private services or image-backed ones, and applying a Blueprint from the command line is early
  access. The combined image runs there, so a `render.yaml` can follow.
- **Vercel.** Runs the app only. Kept for preview deployments.

## 9. Built so far

**Slice 1, the images (29 November 2026).**

- `deploy/images/paid/` is the combined image and `deploy/images/docker-bake.hcl` builds it with the app
  and the engine. `deploy/images/pins.mjs` prints the pins the build reads from `release.config.json`.
- `.github/workflows/images.yml` publishes all three on a push to `main`. The engine and the payment image
  are rebuilt only when a pin or their own files change. It has not run yet.
- Tried locally on an arm64 build. With a variable missing the container names it and exits. With every
  variable set and a made-up keystore, the payment provider starts and answers `/readyz`, the signer
  starts, refuses the keystore, and the container exits, which is the pair stopping together as intended.
- Not tried: a real keystore and RPC address, an amd64 build, and the engine talking to the pair over a
  network.
- The container runs as root so it can write to a volume the host mounts as root.

**Slice 2, the project file (29 November 2026).**

- `.railway/railway.ts` describes the whole project. With nothing set it is the app, its database and its
  bucket on sample data. With `LIVEPEER_NETWORK=1` it adds `paid`, `discovery` and `engine` with their
  volumes. It reads the registry, organisation and pins from `release.config.json` and the orchestrator
  list from `deploy/config/orchestrators.txt`.
- The file needs Railway's SDK, so `railway` is a development dependency of the repository.
- `railway config plan` accepts both modes against an empty project, with no diagnostics. Nothing has
  been applied.
- Departures from the plan above. The engine sets `RAILWAY_RUN_UID=0`, because its image runs as its own
  user and Railway mounts a volume as root. Services point at each other with Railway's own
  `${{service.RAILWAY_PRIVATE_DOMAIN}}` references. The app's public address is asked for with
  `railway domain` after the first apply, since a generated address is not part of the file.
- Not checked: the volumes' region name, which a plan does not validate, and whether a variable left as
  `preserve()` before its value exists holds up a first deploy.

**The engine's repository (29 November 2026).** `release.config.json` now builds the engine from the
organisation's own fork, named `engine` with no owner so the organisation stays in one value. The pinned
commit is unchanged.

**Slice 3, the first run (29 November 2026).**

- The images workflow published all three images on its first run. The registry created them private, and
  the organisation did not allow public packages. Allowing them is an organisation setting (Packages,
  Package creation), and each package is then switched to public once. A host on Railway's Hobby plan
  cannot pull a private image.
- `railway config apply` created the database, the bucket and the app. The session secret was piped to
  `railway variable set SESSION_SECRET --stdin --service app --skip-deploys`, and `railway domain --service
  app --port 3000` gave the app its address. Neither shows as drift in a later plan.
- `/api/health` answers `"status":"ok"` with the database `ok` and storage `s3`, `ok`. Migrations ran as
  the pre-deploy command. Uploads through the bucket have not been tried by hand.
- **The instance's own config.** The project file now sends `instance.config.json` from the repository
  root, the file Compose uses, as `INSTANCE_CONFIG_JSON` when there is one, and the `full` preset when
  there is not. The file is git-ignored, so an apply from a checkout without it would put the preset back.
  The plan shows that as a change before anything happens.
- **Sign-in.** With `domain` and `auth` set in that file, `/auth/start` redirects to the identity provider
  with this instance's `/auth/callback`. `OIDC_CLIENT_SECRET` is `preserve()` in the file and set by the
  person.
- **The first owner.** With the callback address added to the identity provider's client and the client
  secret set on the `app` service, the project owner signed in at `/operator` and took ownership.
  `/api/health` reports `"owner":"set"`. The address was public and unowned for about half an hour while
  sign-in was being connected, which the flow in section 6 should shorten by connecting sign-in before
  the app gets its address.

**The engine's release line (29 November 2026).** The pins moved to the engine's current work
(`docs/engine-m4.md`). Discovery is a fourth image, `livepeer-discovery`, and the engine is given
`LPB_BATTERIES_GRANTS_TOKEN`. On Compose, `./livepeer connect-engine` gives an instance its tenant, grant
and keys. On Railway the same four calls still have to be made by hand, because the engine has no public
address there. A `deploy railway` command should make them from inside the project's network. That engine
also has a `work` role that pays through a clearinghouse someone else runs, which is the wallet-free path
section 8 was waiting on.

**The control center's orchestrators (1 December 2026).** `discovery.toml` now lists
`https://controlcenter-api.livepeer.live`, the control center's own list of its orchestrators. Its answer
is about 1.5 MB and the stock discovery service stops at 1 MiB, so `livepeer-discovery` is built from the
pinned source with that limit raised (`deploy/images/discovery/Dockerfile`, `docs/engine-requests.md` R11).
Run once on a laptop with the bundle's list, the patched service read five of the eight addresses and
served 26 orchestrators and 222 app names, 175 of them `storyboard/fal-*` and 17 `ffmpeg-*`. The image
keeps its tag, so the `discovery` service has to be redeployed by hand to take it. No job was run on the
new orchestrators, and none of their app names is on the capability list.

**Current payment software (26 December 2026).** The pins moved to livepeer/node v1.0.14 (`9edd18d`) and Clearinghouse
Batteries v0.0.4 (`c2a5aaa`), the pair the pinned engine is built and tested with. Neither has a database migration or needs a new
setting. The control center's answer has grown to about 5.6 MiB and the stock limit to 3 MiB, so the discovery patch stays.
Both images get new tags, so an instance here takes them when its config is next applied, which restarts `paid` and
`discovery`: jobs can't be paid for while `paid` restarts. Applied to the live
instance the same day, after backups of `paid-state`, `engine-data` and `db`: payments were down for about 4 seconds, the
engine was not restarted, and it reads balances through the new version. No paid job was run. The apply also removed the
app's old `STUDIO_APP` variable, which nothing reads since Studio became its own app.

**One more operator, and a larger ticket (25 December 2026).** `discovery.toml` adds
`https://ai3.eliteencoder.net:8936`, which serves `text-to-image`, and `signer.toml` sets `MaxTicketEV`. Both files
are built into images whose tags don't change with them (`discovery` and `paid`), so each service has to be
redeployed by hand, after the image build on `main` finishes, to take its file.

**One operator fewer (29 December 2026).** `us-central-metrics.speedybird.xyz` has no address any more, so it left
`discovery.toml`. Discovery's tag now names that file, so "Update the live site" takes a new list by itself and leaves the
engine alone. `paid`'s tag still doesn't name `signer.toml`.

**Slice 4, the engine on Railway (29 November 2026).**

- `LIVEPEER_NETWORK=1` added `engine`, `discovery`, `paid` and two volumes. The app stays on sample data
  until `LIVEPEER_APP_ENGINE=1` as well, so starting the engine changes nothing people see.
- The six internal payment secrets and `LPB_SECRET_KEY` were made with `openssl rand` and piped to
  `railway variable set --stdin`. The project owner set the keystore, its password and the RPC address
  from the files his local stack uses, after stopping that stack's signer: one signer per wallet.
- The payment provider and signer started, and the signer reported a healthy chain view. The engine
  started with its tenant desk on. Three of the six orchestrators in `discovery.toml` answer.
- **Connecting the instance.** The engine has no public address, so the four steps of
  `./livepeer connect-engine` ran inside its container over SSH, as a short Python script, and the keys
  went from that script's output to the app's variables without being shown. `railway ssh` needs an SSH key
  registered with the account (`railway ssh keys add --key ~/.ssh/id_ed25519.pub`), and could not accept
  Railway's host key on its own, so plain `ssh` was used with the host from `railway ssh config --dry-run`.
  The grant started at $20.
- The Railway file names the volumes' region (`us-west2`, where Railway put them), because a plan that
  leaves it out wants to move them. It also keeps `ENGINE_CLEARINGHOUSE_TOKEN` on the app.
- `/api/health` reports `"mode":"live"`, `"engine":"ok"` and `"new_accounts":"none"`. No job has run.

**Slice 5, the instance's config lives in Railway (29 November 2026).**

- The project file no longer reads `instance.config.json`. The app's `INSTANCE_CONFIG_JSON` is
  `preserve()`, so an apply from any checkout keeps the config Railway holds. `INSTANCE_CONFIG` names the
  `full` preset, which the app reads only while the JSON is unset.
- To change the config, edit it and send it on one line:
  `jq -c . instance.config.json | railway variable set INSTANCE_CONFIG_JSON --stdin -s app`. Setting the
  variable redeploys the app. The value holds no secret.
- Checked on the live project: the plan from a checkout with no `instance.config.json` leaves the JSON
  alone, and sign-in still goes to the identity provider after the apply.
- **Still fragile.** Which services exist depends on `LIVEPEER_NETWORK=1 LIVEPEER_APP_ENGINE=1` being set
  when the file is applied. An apply without them plans to delete the engine, the payment services and
  their volumes, the payment records with them. A plan shows that, and a non-interactive apply refuses it
  without `--confirm-destructive`, but the mode should live with the project rather than in a person's
  shell. The `deploy railway` command is the place to fix it.

## Previews

Each pull request gets an address on Railway, as Vercel gave it before the Vercel project was disconnected
on 29 November 2026.

- They run in their own project, `livepeer-previews`, so a preview can never reach the instance's engine,
  wallet or database. `.railway/preview.ts` describes its base environment: one service, the app, built by
  Railway from the repository's Dockerfile, on sample data, with the test sign-in, no database or storage of
  its own, and sleeping when idle.
- Railway's own PR environments do the rest. The project has them turned on (Project Settings,
  Environments). Each pull request against the repository gets a copy of the base environment, built from
  its branch, with its own address, and Railway's GitHub app comments when it is ready. The copy is deleted
  when the pull request is merged or closed. No Railway token is kept in GitHub.
- It needs Railway's GitHub app on the organisation, with access to this repository only (installed on
  29 November 2026). A pull request from someone outside the Railway workspace gets no preview.
- Anyone with a preview's address can sign in as the sample operator. It holds only sample data.
- A first version used a GitHub Actions workflow with a workspace token in the repository's secrets. It
  worked by hand but was replaced before it ran, because that token could also have managed the instance's
  own project.

Still to build: `./livepeer deploy railway`, the runbook's Railway path, and a first run on Railway, which
waits on the images being published.

## Sources

- Railway docs: infrastructure as code, private networking, volumes, storage buckets, CLI, MCP server,
  pricing, acceptable use (read 29 November 2026).
- `deploy/compose.yaml` and `deploy/config/`.
- The engine's `deploy/dev-stack/config/init-secrets.py` and builder-core-console's `deploy/first-run.sh`,
  for which credentials exist and who holds each.

**Slice 6, the instance's own sign-in (30 November 2026).** The plan is `docs/sign-in-keycloak.md`.

- `LIVEPEER_IDENTITY=1` adds one service, `identity`: Keycloak from the `livepeer-identity` image, with
  the realm built in. A plan showed that as the only change.
- **Its database was made by hand that day**, over `railway ssh`, which asked a person to trust Railway's
  host key. Since then the app's pre-deploy step makes it (`IDENTITY_DATABASE`), so nobody needs SSH.
- **What it is given.** `railway domain --service identity` for its address, which `KC_HOSTNAME` reads.
  `OIDC_CLIENT_SECRET`, made with `openssl rand` and piped to `railway variable set --stdin`. And
  `KC_BOOTSTRAP_ADMIN_PASSWORD`, which the project owner set in Railway's variable editor that day and an
  agent now makes and pipes in unseen (section 6). Keycloak does not
  start with an admin name and no password, so the service fails until that is set. Two failed deploys in
  the list from before then are expected.
- **Pointing the app at it.** The app's `OIDC_CLIENT_SECRET` was set from the identity service's own, by
  pipe, and `auth` in `INSTANCE_CONFIG_JSON` became the issuer
  `https://<identity address>/identity/realms/livepeer`, client `livepeer`, `methodParam` `kc_idp_hint`
  and the methods `email` and `passkey`. One redeploy of the app.
- **Checked.** Keycloak answers over HTTPS behind Railway's proxy under the address it was given, accepts
  the app's return address and refuses another. The project owner registered with an email and a
  password and came back as a new person, joined as an owner with a link from
  `./livepeer invite-operator`, and was issued an engine key.
- **A session outlives the switch.** Someone signed in before the change stays signed in as who they were
  until they sign out or their session ends, which is 30 days after they last used it. To see the new sign-in, sign out or use a private window.
- **Every id changes.** People are new to the instance after a change of provider. What the old ids made
  stays in the database under them.
- Afterwards: Google sign-in, the app's own design on the sign-in pages and one sign-in page, all recorded
  in `docs/sign-in-keycloak.md`.
- Not checked: passkeys, and how much memory the service uses on Railway.
