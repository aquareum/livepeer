# Livepeer

The open-source video platform you own.

Use it as a ready-made video studio, or headless as the video backend for your own app. Livepeer brings the
product, the API and the console; the Livepeer Network's open market of GPUs brings the compute, paid per job.

<img alt="The Livepeer app on the web and on iPhone: a prompt box under the heading Direct anything, with shortcuts to make a video, animate an image, understand a video or restyle a live camera." src="docs/readme/app.jpg" width="100%">

- **Yours to run:** your name, branding, prices, users and rules, in one config file. MIT-licensed, so no one
  can switch it off for you.
- **Two ways in:** Studio, a complete app for making and understanding video, an API and MCP server for your own
  products and agents, or both.
- **One console:** choose the network's capabilities, manage users and keys, and see usage and cost job by
  job. Plans, credits and payments are there when you sell to others.
- **Simple economics:** you pay the network its wholesale cost per job. If you sell to others, they pay you in
  credits and the markup is yours.

Run it yourself with one command, or have it hosted.

## A look around

The console, where you run the instance, on the web and on your phone:

<img alt="The console on the web and on iPhone: the sidebar with every section, active customers, today's jobs, revenue, network cost and margin, a 14-day chart, the engine's status and the latest jobs." src="docs/readme/console.jpg" width="100%">

The iOS and Android apps have one side for your users and one for you:

<img alt="The native iOS app has two sides. For your users: the library of made images and videos, and a finished chat with a generated shot. For you: the console's job list, and revenue and margin for today and the last 14 days." src="docs/readme/phones.jpg" width="100%">

## This repository

It holds everything that makes up an instance:

- Studio (the user app), the console, and the instance API and MCP server.
- The bundle that starts them together with a pinned engine.

Each surface can be switched on or off in the instance config. An instance can run the console and API
without Studio (the `headless` preset), or the API alone. Without Studio it still has its API pages,
where people sign in, make an API key and see what they have used. An app made for OpenAI can
[make pictures and video here by changing its address, key and model](docs/openai-format.md), and one made for fal
[by changing its address and key](docs/switching-from-fal.md).

The engine ([livepeer-builder-core](https://github.com/NE-Build-Track/livepeer-builder-core)) is a separate
service, reached over its REST API.

## Quick start

New here? [Getting started](docs/getting-started.md) goes from nothing to your first video, one step at a time, with pictures.

**With an agent.** Paste this into Claude Code, Codex or another agent that can run commands:

```text
Set up my own Livepeer: https://app-production-1a35bbd1.up.railway.app/setup.md
```

It starts an instance on your computer with sample data and shows it to you. When you ask, it takes you on to real video, or
puts it online. It asks before it adds anything your computer is missing or publishes anything, and the wallet and the money stay in your hands.

**By hand.** You need Docker with the Compose plugin and Node 22.

```bash
./livepeer setup --preset full
```

It asks whether you will charge people to use it, whether you have a domain, and has you save the wallet that will pay for
jobs. Then it builds and starts everything, which takes several minutes the first time, and prints a link. Open it to make
your account. In the console, choose how much to spend and send that much ETH to the wallet, and it can run jobs. Until you
do, nothing costs anything. How that works is in [docs/clearinghouse-setup.md](docs/clearinghouse-setup.md).

To look around first, with sample data and no wallet:

```bash
./livepeer setup --preset full --mock-only
```

`./livepeer clearinghouse` moves it to real jobs later. To charge your own customers by card, connect your
Stripe account: [docs/card-payments.md](docs/card-payments.md).

To connect a real engine, set `ENGINE_URL`, `ENGINE_READER_TOKEN` and `ENGINE_ADMIN_TOKEN` in `.env` and run
`./livepeer setup` again. To start the engine, payment provider and signer from the same bundle, see
[deploy/README.md](deploy/README.md).

Real jobs come with real sign-in: the bundle runs its own identity provider (Keycloak), which depends on no outside service.
On sample data people sign in with a test sign-in, which is only for looking around. To have the real one there too:

```bash
./livepeer setup --identity
```

Any other OpenID Connect provider works too. Both are in [deploy/README.md](deploy/README.md).

```bash
./livepeer doctor      # checks config, keys, engine and provider, and says what to fix
./livepeer update      # installs the newest release, and goes back by itself if it doesn't work (docs/updates.md)
./livepeer upgrade     # moves the app and its pinned engine to this checkout's release
./livepeer clearinghouse     # says what the wallet that pays for jobs has; with `withdraw`, takes unspent ETH back
./livepeer backup            # everything in one locked file; `move` makes the same and turns this copy off, `restore` opens it elsewhere
./livepeer invite-operator   # prints a link that makes whoever opens it an owner of the instance
```

### The team

`./livepeer setup` prints a link until the instance has an owner. Whoever opens it and signs in becomes the first
owner of the instance. Owners invite everyone else from **Team** in the console: pick a role (owner,
member or viewer), copy the link and send it. A link works once and lasts 72 hours. If nobody can reach the
console, `./livepeer invite-operator` prints a new owner link. On a host without the bundle (Vercel, Fly),
the first person to sign in and open `/console` sets the instance up and becomes its owner, as long as it
holds no engine admin token yet ([deploy/README.md](deploy/README.md), "Your first owner"). The plan and its decisions are in
[docs/operator-invitations.md](docs/operator-invitations.md).

Agents: see [AGENTS.md](AGENTS.md) for exact commands, expected output and failure fixes, and
[docs/agent-runbook.md](docs/agent-runbook.md) to walk someone through hosting their own instance.

## Development

```bash
corepack pnpm install
corepack pnpm dev            # http://localhost:3100, Studio with it, reads the root .env
MOCK_ONLY=1 corepack pnpm dev
corepack pnpm embeddings:fetch   # once: the 23 MB model memory's vectors are made with (docs/memory.md)
corepack pnpm test           # runs every package's tests
corepack pnpm typecheck
```

To check a change in a real browser, start the app with `MOCK_ONLY=1` and run
`node .claude/skills/verify/scripts/verify.mjs`. It needs Playwright, runs the main flows, and takes a picture of each
main screen in both themes at desktop and phone width. Claude Code has it as the `verify` skill.

In development a small badge on each screen says whether its data is live or mocked, and a Preview control at
the bottom right switches the use case (selling or not, app on or off) and who is signed in, so each
design can be looked at without changing the config. Neither is ever shown to end users.

Workspaces (shared team accounts) run on mocked data until the payment provider has them. The development
user belongs to one, "Northlight Studio", and switches to it from the account menu; `docs/workspaces.md` has
the plan and what is built.

## Folder structure

```
apps/web                  Next.js host: routes, sessions, role guard, /api/v1, /api/fal, /api/mcp, /api/health
apps/studio               Studio as an app of its own, on /api/v1 alone. apps/web starts it and passes /studio on to it
apps/desktop              Studio as an app on a computer, in Electron (docs/desktop.md)
apps/example              Postcard, a small app built from outside on /api/v1 alone
apps/card-payments        Takes card payments (docs/card-payments.md): customers' for an instance that sells, or owners' for a clearinghouse
apps/ios                  Native iOS app (Swift, SwiftUI): a client of an instance's /api/v1
apps/android              Native Android app (Kotlin, Compose): a client of an instance's /api/v1
packages/api-client       Types and one function per operation (live + mock), data-source map
packages/config           Instance config schema, generated types, presets, capability and surface rules
packages/db               The instance's Postgres: schema, connection, migrations and the migration runner
packages/storage          Object storage behind one interface: the S3 API, or the app's own disk in development
packages/ui               Theme tokens, primitives, motion, the video player
packages/identity         The bundle's own sign-in (Keycloak): its realm, and its pages drawn with the app's tokens
packages/user-app         User-app screens
packages/console          The console's screens
packages/network          The engine, discovery, clearinghouse and signer on one machine without Docker
packages/cli              livepeer setup | doctor | update | updates | upgrade | invite-operator | connect-engine | clearinghouse | grant-names
deploy/                   Compose bundle and deploy templates
brand/                    Livepeer's logo and its animations, how to use them, and the code that makes them
docs/                     Brief, research, design brief, route map, architecture, data sources
release.config.json       The GitHub organisation, registry and pinned engine/provider/signer versions
```

## Native apps

iOS (`apps/ios`, Swift and SwiftUI) and Android (`apps/android`, Kotlin and Compose) are native clients of an
instance's `/api/v1`. They are opt-in: `./livepeer setup` never builds them, and whoever runs an instance
and wants them builds and publishes their own. The plan, and what is built so far, is in
`docs/mobile/plan.md`.

A build belongs to one instance. `apps/ios/Config/Instance.xcconfig` holds the only build-time values (name,
bundle identifier, instance URL); theme, sign-in methods and features come from the instance at run time.

Phones are a surface the team switches on (`surfaces.mobile`, off in both presets), naming the apps built
for the instance in `mobile.ios.bundleId` and `mobile.android.applicationId`: sign-in hands a session only to
those. The apps sign in in the system's own browser session and get a revocable device session of their own;
the instance keeps sessions, and reports and blocks of shared characters, in its Postgres database. The
Compose bundle runs one; with no `DATABASE_URL`, as in `pnpm dev`, the app runs a Postgres inside itself and
keeps it in `.data/`, so there is nothing to install.

Files people upload go straight from the browser or phone to object storage and never through the app's
server. Storage is anything that speaks the S3 API (Cloudflare R2, AWS S3, Backblaze B2, a server you run),
set with the `S3_*` variables in `.env.example`. The Compose bundle runs its own (Garage); with none set,
as in `pnpm dev`, the app keeps files in `.data/media` behind the same interface. `docs/media-storage.md` has the design.

The operator console on phones is a second switch (`surfaces.mobileConsole`, also off in both presets). The
server side is built: an operator's phone gets its own short-lived session, bound to a key in the phone's
secure hardware, which reads only after a face or fingerprint and needs a new one for every change; phones
are listed and revoked on the web console's System page. On iOS the first stage is built: Status, Jobs,
Reports and Users, deciding a report and suspending or resuming a user, each change confirmed with Face ID.
Android is not built yet. See `docs/mobile/plan.md` section 18. The development config below turns it on; sign in to the app as `sam@example.test`, the
mock provider's operator, to be offered it (`jo@example.test` is an ordinary user).

```bash
# an instance with the apps switched on, for the apps to talk to, on :3100
MOCK_ONLY=1 INSTANCE_CONFIG=docs/mobile/dev.instance.config.json corepack pnpm dev
open apps/ios/Livepeer.xcodeproj              # then Run, on any iOS 18+ simulator
(cd apps/android && ./gradlew :app:installDebug)   # onto a running emulator, Android 10+
corepack pnpm mobile:generate                 # after changing tokens, operations or API types
```

The apps' design tokens, API models and client are generated (`packages/mobile-codegen`) from
`packages/ui/src/styles/tokens.css`, `apps/web/lib/public-api/operations.ts` and the API client's types. CI
fails when the generated files are out of date.

## Instance config and presets

What the console's Settings and Models pages change is kept by the instance itself, laid over this
config; the config is never written by the app, and "Reset to deployed config" on either page goes back to
it. On a host with no file to mount, give the config itself in `INSTANCE_CONFIG_JSON`.

An instance is one file, `instance.config.json`, validated against
[`packages/config/schema/instance.schema.json`](packages/config/schema/instance.schema.json), plus
environment variables for secrets (see [.env.example](.env.example)). It covers the name, logo and colours,
the engine URL, which surfaces are served (Studio, which is `surfaces.app`, the console, API, MCP), capability allow and block
rules, the auth and payment provider, pricing markup, what a shared key may do (`api.sharedKeys`) and content policy.

Two presets ship in `packages/config/presets/`:

| Preset | Serves |
|--------|--------|
| `full` | Studio, console, API and MCP |
| `headless` | Console, API and MCP, with API pages for making keys: no customer-facing app, as with a headless CMS |

Studio, the API and the MCP server are switched on the console's Settings page, under What's on, and the phone
apps too once the config names one. The console can't switch itself off there: to run an instance without it, set
`surfaces.console` to `false` in the config file.

A new instance isn't selling: you pay for everything that runs on it, and people join by invitation. Say yes
when setup asks, or use **Start selling** on the console's Settings page, to charge people instead. In the config
file this is `payments.mode`, and a script passes `--mode`:

| Selling | `payments.mode` | Who pays | What it adds |
|---------|-----------------|----------|--------------|
| Off | `owner` | You pay the network for everything, at its own price. Sign-up is by invitation or closed | People have a budget in dollars |
| On | `merchant` | Your customers pay you, and you pay the network | Pricing and plans, Billing, and Workspaces with Studio on |

A config without it is selling with Studio on and not with it off, unless sign-up is open. An instance with no
config file runs on the `full` preset as it is, which sells and is open to anyone.
The console warns that funding is running low when less than a week is left at the last 14 days' average, or not
enough for three days like the busiest of them. `payments.lowBalanceUsd` adds an amount under which it always
warns. Collecting money from customers, and customers made by your own backend, run on mocked data for now.

Who may sign in is a separate choice, made with `--sign-up` at setup or on the console's Settings page.

| `--sign-up` | Who can make an account | Use it for |
|-------------|-------------------------|------------|
| `closed` | Only your team. The `headless` preset starts here | An API your own app calls |
| `invite` | Your team, and people who open a link made in the console. Setup starts an instance with Studio here | Your team, chosen customers, or a closed beta |
| `open` | Anyone. Needs Studio and selling on (`--mode merchant`) | An app you offer to the public |

```bash
./livepeer setup --preset headless --sign-up invite
```

A key belongs to the person who made it. A backend that calls a headless instance with one key spends that
person's credits, shares their limits (four jobs at once and 120 requests a minute), and stops if their
account is suspended or deleted. Every job it runs is recorded as theirs.

Which capabilities an instance offers is separate from the preset. For example, a headless instance that
starts with transcoding only:

```json
{ "capabilities": { "allow": ["*transcode*"], "block": [] } }
```

## Switching a function from mock to live

Every API function has a live and a mock implementation behind one signature.
[`packages/api-client/src/data-sources.ts`](packages/api-client/src/data-sources.ts) decides which is used.

1. Implement the live call in `packages/api-client/src/live/`.
2. Branch on `resolveSource("<name>", env)` in `packages/api-client/src/index.ts`.
3. Set the function to `"live"` in `data-sources.ts`.
4. Update [docs/data-sources.md](docs/data-sources.md).

`MOCK_ONLY=1` forces every function to its mock, for tests, CI, demos and first runs.

A live function that spends needs the signed-in user's builder key. Each person gets their own the first time they
sign in, with a starting allowance from the fund an owner chooses on the console's Funding page, so
nobody creates one by hand. In development `BUILDER_API_KEY` stands in for it. The agent in chat is the first
function that spends. With a key each message is one paid job to a language model on the network, which
decides whether to answer, ask, or make a picture or a video. Without a key the mock agent decides.

## Licence

MIT.
