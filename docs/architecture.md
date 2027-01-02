# Architecture plan

## Packages

```
apps/web                    Next.js host: routes, session, role guard, /api/v1, /api/fal, /api/mcp, /api/health
apps/studio                 Studio as an app of its own, on the public API alone. Served at the instance's /studio (docs/studio-as-an-app.md)
apps/desktop                Studio as an app on a computer: its server and a window on it (docs/desktop.md)
apps/example                Postcard, an app built from outside on the public API alone (docs/studio-as-an-app.md)
apps/card-payments          Takes card payments: an instance's customers', or owners' for a clearinghouse (docs/card-payments.md)
packages/api-client         Types, one function per operation (live + mock), data-source map, provider interface
packages/config             Instance config: JSON Schema, generated types, presets, loader, surface mapping
packages/db                 The instance's Postgres: Drizzle schema, connection pool, SQL migrations, migration runner
packages/storage            Object storage behind one interface: S3 API, disk (development), memory (tests)
packages/ui                 Tokens, primitives, motion, the video player
packages/user-app           User-app screens (chat, Create in `src/studio`, characters, library, models, developers, settings)
packages/console            The console's screens
packages/cli                `livepeer setup | doctor | update | upgrade`
packages/network            The engine, discovery, clearinghouse and signer without Docker (its README says how)
deploy/                     Compose bundle, platform templates
release.config.json         { org, repo, engine: { repo, ref } } — the one place the org and engine pin live
                            (a repo named without an owner, like "engine", is the organisation's own)
```

Naming: the interface calls the operator console "the admin" ("{name} Admin" in full, capitalized as a product's name is, from 16 December 2026) since 14 December 2026
(`docs/design-proposals.md`, 222). Code, routes, environment variables and this document still say operator
and console; they mean the same place.

One host app, two screen packages. The user app and the operator console are separate packages that the host
mounts by config (`surfaces.app`, `surfaces.console`); a disabled surface's routes answer 404 and its
package is not loaded. The developer console and the account's settings are part of the user app's package
but follow the API and MCP switches, so an instance with no user app still has somewhere to make a key
(`surfacePathServed`, `docs/developer-only-instance.md`). One origin and one session keep self-hosting to a single container.

## Instance config

`instance.config.json`, validated against `packages/config/schema/instance.schema.json` (TypeScript types
generated from the schema). Environment variables hold secrets and the engine URL only, or the whole config
as `INSTANCE_CONFIG_JSON` on a host with no file to mount.

That is the config the instance is deployed with, and the app never writes it. What the console changes is
state laid over it (`apps/web/lib/instance-overrides.ts`): the Settings page's fields as one document, and a
row per capability (`instance_settings`, `capability_settings`). `instance()` is asynchronous and
answers with the two together, validated; a saved layer that no longer validates is left out and the page
says so. One process trusts what it read for 10 seconds, so a change saved on one server reaches the others
within that. Sign-in, the phone apps named, the engine and whether there is a console at all can only be
changed where the instance is deployed.

```
name, logo { symbol, wordmark, tint }, theme { tokens... }            branding
engine { url }                                                  (overridable by ENGINE_URL)
surfaces { app, console, api, mcp, mobile }                     booleans; mobile is off in both presets
mobile { ios { bundleId, minimumVersion }, android { applicationId, minimumVersion } }   the apps built for it
capabilities { allow: string[], block: string[] }               glob rules on discovered app names; one for a model covers its sizes (`model--720p5s`)
capabilityOverrides { [app]: { surfaces?, enabled?, label? } }
auth { provider: "mock" | "oidc", oidc { issuer, clientId, methodParam, operatorClaim { path, value } }, signUp: "open" | "invite" | "closed" }
payments { provider: "batteries" | "pymthouse" | "mock" }
pricing { markup: { default: number, perApp: { [app]: number } }, creditsPerUsd: number, showCredits: boolean }   dollars unless showCredits, and then only to customers
api { sharedKeys { requestsPerMinute, atOnce, giveBacksPerDay } } a shared key's limits, 3000, 100 and 1000 when left out
content { characters: boolean, adultContent: boolean }
privacy { retainChats: boolean } (accepted, no longer read)
```

Presets: `full` (all surfaces) and `headless` (console + api + mcp, no user app; the console can be switched off). Capability rules are
independent of presets. With no user app the developer console (`/developers`, where people make keys) is
still served while the API or MCP is on, and `auth.signUp` says who it is for. `headless` ships with
sign-up `closed`. `full` ships `open` and selling, which is what an instance with no config file runs on, and
`livepeer setup` starts a new one by invitation and not selling (`docs/owner-and-merchant.md`, section 12).

## Capability → surface mapping (`packages/config`)

Discovery gives `app` and `modes` only, so the mapping is rule-based on those, with per-instance overrides:

| Rule (first match) | Kind | Surfaces |
|--------------------|------|----------|
| `live-transcode`, `live-delivery`, `*/ffmpeg-live`, `*-publish` | stream support | Live mode output (not listed as a tool) |
| mode `persistent` and name contains `avatar` | real-time character | characters (call) |
| mode `persistent` and name `fal-*` (a hosted model endpoint served as a session) | generation; understanding for `*-asr`, `*-omni*`, `fal-sam*`; language for `*-text` | none until the request each one takes is known (`docs/engine-requests.md` R12) |
| mode `persistent` and name `ffmpeg-*` or `ffprobe-*` | media action | none, for the same reason |
| mode `persistent` | real-time session | Create ▸ Live |
| `*-understanding`, `transcription`, `translation`, `*-metadata`, `*-extract-frame` | understanding | chat, library |
| `text-to-*`, `image-to-*`, `video-to-video`, `image-edit`, `music`, `*-to-speech` | generation | chat, Create |
| `chat`, `*/chat/*` | language | chat |
| `*transcode*`, `*-scale-*`, `*-trim-*`, `*-merge-*`, `*-compose`, `*-loudnorm` | media action | library actions |
| anything else | unmapped | models catalogue + generic run screen, API, MCP |

Every capability, mapped or not, is in the catalogue, the API and MCP.

## API client

`createApiClient({ engine, tokens, provider, env })`. Each function has a live and a mock implementation
behind one signature, chosen by `DATA_SOURCES` (see `docs/data-sources.md`); `MOCK_ONLY=1` forces mock.
Results carry their source so dev mode can label screens.

Areas: `discovery`, `jobs`, `generations`, `sessions` (live), `conversations`, `library`, `characters`,
`keys`, `costs`, `workspaces` (accounts, members, invitations), `operator.*` (actors, grants, allocations, keys,
capabilities, compute, settings, system, workspaces).

Tokens, least powerful first: builder key (user-app calls, from the sealed session), reader token (operator
reads), admin token (operator writes and sign-up provisioning). All server-side.

**Where conversations are kept.** The instance's database holds each conversation as one row (`conversations`,
`apps/web/lib/conversations`), whole, as the API client shapes it, until the person deletes it. Every instance
keeps them, and the users' Privacy page says so. There is no setting that stops it: the console's "Keep prompts
and outputs on this server" switch was removed on 2026-12-06, and `privacy.retainChats` in a config is accepted
and no longer read. The web also keeps a copy of each conversation in the browser (IndexedDB) and sends the recent
history with every message, so a conversation the instance has lost carries on. The API client still has the
option to keep a conversation for only an hour after its last message (`keepConversations`), which the instance
does not use. Turning storage off is a planned follow-up feature, not a dropped one. It comes back as a setting
once conversations can live on a device alone with nothing held past a running turn, along the lines of Venice's
Memoria, which keeps a person's memory in their own browser (https://venice.ai/blog/venice-memoria-technical-overview).
Memory of that kind is planned in `docs/memory.md`, proposed on 2026-12-06 and not yet approved. It is separate
from the switch, which gets its own plan after it.
The phone apps keep their own copy too, as files in their own storage (`DeviceChats` on each), one set per
person and account, removed when the person signs out or deletes the account.

**A person's builder key is made at sign-in.** `/auth/callback` asks `builderKeyFor` (`apps/web/lib/builder-keys`)
for the person's key before it writes the session. The first time, `createBuilderAccess`
(`packages/api-client/src/builder-access.ts`) opens their allocation from the grant named in
on the console's Funding page under Starting budget, or failing that in `payments.newAccounts`
(`provisionAllocation`, the engine actor's id is the provider's user id) and issues an
actor key with the admin token. The key is kept sealed in `builder_keys` and given back at the next sign-in
after one read with the key itself to see the engine still accepts it. A key the engine no longer knows is
replaced, so an engine that was rebuilt heals at the next sign-in. A paused or revoked allocation gets no key:
that is the operator's off switch. Someone already signed in when the instance couldn't give keys yet, as the
owner setting it up is, gets theirs on their next page (`lateBuilderKey`), with no need to sign in again.
Signing in never fails over a key. When none can be given the reason is in
the server's log (`[auth] no engine key`), on the console's System page and in `livepeer doctor` ("Keys for new
sign-ins"). Only Clearinghouse Batteries can open a budget today, so with any other provider people work on
sample data.

**An API key is the instance's own.** A key someone makes on the API page (`lpi_…`) is issued and checked
by the instance (`packages/api-client/src/api-keys.ts`, `apps/web/lib/api-keys`), which keeps its hash in
`api_keys` and never the key. It is no engine credential and the engine never sees it. `authenticate` finds the
person a key belongs to and builds their API client with the engine key kept for them in `builder_keys`, so
`/api/v1` and MCP do for a key what the screens do for that person, and what it runs spends their allowance.
The plan and its decisions are in `docs/api-keys.md`.

### Provider interface (`packages/api-client/src/provider`)

Uses the engine's terms; not coupled to one provider.

```
identity:   getSession, listUsers, getUser, setUserStatus, setUserRole
budgets:   listGrants, createGrant, fundGrant, getAllocation, provisionAllocation, topUpAllocation, getBalance
cards:     limits, start, read
plans:     listPlans, createPlan, updatePlan, assignPlan, getUserPlan, listCreditPacks
usage:     listUsage, getUsageSummary, getUsageByMember
workspaces: list, listForUser, get, create, rename, setStatus, listMembers, setMemberRole, removeMember,
           transferOwnership, listInvitations, listInvitationsForUser, getInvitation, invite,
           revokeInvitation, acceptInvitation, declineInvitation
features:  supports { plans, allowances, invoices, oidc, ... }
```

Implementations: `batteries` (budgets and usage live through engine routes; plans and identity report
unsupported) and `mock` in PymtHouse's shape (plans, allowances, invoices, OIDC users). A credit balance is
the allocation balance converted by the markup rule; a credit pack is a one-off allocation top-up.

## Workspaces

People often share one budget: a studio, an agency, a company. A **workspace** is a shared account several
people belong to, each with a role. The plan, with what was decided and why, is `docs/workspaces.md`; the web
user app and the web console have it, on mocked data.

- **A workspace is a billing account.** To the provider it is an account id used wherever a user id is, so it
  owns an allocation (the credit balance), a plan, usage and API keys; to the engine it is one actor. None of
  the money model changes and there is no second ledger. A personal account stays what it was, and is not a
  workspace.
- **Membership is the provider's.** `provider.workspaces` (`packages/api-client/src/provider/types.ts`) holds
  workspaces, members with a role (owner, admin, member), and invitations by email. The app stores none of it.
  The mock implements it in the shape PymtHouse is expected to expose (questions Q18 to Q24 in
  `docs/engine-requests.md`); Batteries reports `features.workspaces: false`.
- **The app acts in one account at a time.** The session names the current workspace (`workspaceId`),
  and `workspaceOf` (`apps/web/lib/api.ts`) asks the provider on every request whether the person still
  belongs, falling back to their personal account. `createApiClient({ workspaceId })` then reads and charges
  the workspace's account.
- **Roles are one rule.** `can(role, action)` in `packages/api-client/src/workspaces.ts`: the owner handles
  money, admins handle people and keys, members make things. The API client refuses with it (`NotAllowed`) and
  the screens hide with it. The role is read from the provider on each call, never from the cookie. The
  instance roles `user | operator` are separate.
- **What is the workspace's:** credit, plan, usage (each entry names the member or key that ran it), API keys,
  the library and private characters. Chats are each member's own inside the workspace. Profile, sign-in,
  devices and preferences stay the person's.
- **In the operator console,** Workspaces lists them beside Users; suspending one pauses its allocation and
  leaves its members' own accounts alone.

Not built: member spending limits, deleting a workspace, per-seat pricing, the public `/api/v1` operations,
and the native apps, which work in the personal account only.

## Auth

OIDC-shaped interface (`getSession`, `signIn`, `signOut`, roles `user | operator`). The session is an
AES-256-GCM sealed, httpOnly, SameSite=Lax cookie keyed by `SESSION_SECRET`, holding the user id, role and
builder key. The key is the person's own, made for them the first time they sign in (below). `BUILDER_API_KEY` is a dev shortcut that a production build ignores. The mock provider and role switcher exist in dev only.
`/console/*` is guarded in `proxy.ts` and again in the layout.

**Who is an operator.** Either the sign-in token says so (an OIDC `roles` or `groups` claim; such a person
is always an owner and the console can't change them), or the instance's own `operators` table has a row
for them, put there by an invitation link or by setting the instance up (`docs/operator-invitations.md`).
An instance with no owner and no engine admin token is set up by whoever signs in and opens the console
first (`/setup`, section 14 there); with the token set, by a link from `livepeer invite-operator`. The table holds the provider's
opaque user id, one of three roles and a sealed name and email. A session whose role comes from the table
is checked against it on every request (`current()` in `apps/web/lib/auth/session.ts`), so removing someone
ends their console at once, on the web and on their phone. The session also carries when the person signed
in: accepting an invitation needs a sign-in from the last five minutes.

**Operator roles are one rule.** `operatorCan(role, action)` in `packages/api-client/src/operator/roles.ts`:
an owner does everything; a member looks after people and jobs (invite people, suspend, top up, refund, retry, decide
reports, switch a capability off); a viewer changes nothing. Every server action names the action it needs
(`requireOperator(action)`), every operator operation declares it (`needs`), and the screens hide with the
same function. A test reads the actions' source so none can skip the check. A viewer's API client is built
with the reader token and never holds the admin token.

**Sign-up is enforced at the callback.** With `signUp` set to `closed` or `invite`, `/auth/callback` admits
operators, people the payment provider already knows (`provider.identity.isKnown`) and a sign-in that
carries a waiting operator invitation, and sends everyone else back to sign-in with `closed`. `invite`
behaves as `closed` until workspace invitations are live.

The native apps sign in through the same `/auth/start` and `/auth/callback`, opened in the system's auth
session with `client`, a PKCE `challenge` and their own `state`. The callback sets no cookie for them: it
redirects to `<bundle id>://auth` with a 60-second one-time code, only for an app named in the config's
`mobile` block. The app exchanges the code and its verifier at `POST /api/v1/auth/device` for a device session
(`aqd_…`; it never does operator work, whatever the person's role), sent as a bearer token. Sessions live in `apps/web/lib/devices` behind a
`DeviceSessionStore` (Postgres), stored as an HMAC keyed with `SESSION_SECRET`. They
end after 90 days unused, on sign-out or revocation, when the user is suspended, or when `SESSION_SECRET`
changes. With `surfaces.mobile` off, a device session gets 403 `mobile_off`. Sign-in addresses are built from
the configured domain, or else the address the request came in on, so a phone reaching a development server
at another address comes back to it.

**The console on phones** (`surfaces.mobileConsole`, off in both presets; `docs/mobile/plan.md` §18) has its
own session, so that a phone alone is never enough to administer an instance. `apps/web/lib/operator-devices`
holds it:

- *Sign-in.* `/auth/start` with `purpose=operator` asks the provider for a new sign-in (`prompt=login`,
  `max_age=0`). The callback gives a one-time code only if the provider says the sign-in happened in the last
  5 minutes (`auth_time`) and marks the identity an operator; otherwise the app gets `not_fresh` or
  `not_operator`. `POST /api/v1/auth/operator-device` exchanges the code, the PKCE verifier and the phone's
  P-256 public key for an operator device session (`aqo_…`): 7 days idle, 30 days absolute, no builder key.
- *Proofs.* The token alone does nothing. The phone asks for a nonce (`POST /operator/device/challenge`:
  single use, 60 seconds) and signs it with the key in its secure hardware, which it does only after a face
  or fingerprint. An unlock signature (`livepeer-operator-unlock\n<nonce>`) opens reads for 5 minutes. A
  change needs its own signature over `livepeer-operator-confirm\n<nonce>\n<operation>\n<input hash>`, sent
  as `X-Operator-Proof: <nonce>.<signature>`; the input hash is base64url SHA-256 of the whole input as
  canonical JSON, and the instance recomputes it from what arrived. Test vectors for the apps are in
  `docs/mobile/fixtures/operator_proof_vectors.json`.
- *One gate.* `authenticate()` (`lib/public-api/auth.ts`) recognises `aqo_` before `aqd_` and returns a caller
  with `via: "operator_device"`. `runOperation` (`lib/public-api/dispatch.ts`) is the only place a request
  reaches an operation's `run`, for REST and MCP both, and for that caller it checks in order: the flag; a
  per-session rate limit; the operation is an operator operation marked `mobile` in `operations.ts` (an
  allow-list: no mark is 403 `web_only`) or one of five the session itself needs (`get_instance`, `get_me`,
  challenge, unlock, sign out; anything else a user can do is 403 `operator_session`); a read needs the
  session unlocked (401 `locked`); a change needs a valid unused proof for exactly this operation and input
  (401 `proof_required`), and five refused proofs in a row revoke the session. A phone's change takes its
  input from the body and path only, never the query string. MCP refuses an `aqo_` token outright. The
  `operator(context)` guard inside each operator operation stays as the second line, and `checkAccess` (the
  web role guard) is unchanged: an `aqo_` token never opens `/console` pages and never becomes a cookie.
- *Record.* Every sign-in, unlock, change, refusal and revocation is written to the audit log
  (`operator_audit`), shown with the enrolled phones on the web console's System page, where
  phones are revoked. For two days after a phone is enrolled every console page says so to each operator,
  the one who enrolled it included, until that operator dismisses it; from then System carries a dot in the
  sidebar until that operator opens System, where the phone is tagged "New" in the list for the two days. A
  dismissal is one row of `operator_phone_notice_dismissals` (the operator's id and the session's, and when
  they next saw it on System), and goes with the session.
- *Clients.* `pnpm api:openapi` writes these operations with `x-operator` and `x-mobile`;
  `packages/mobile-codegen` generates them into a separate `OperatorAPI` (Swift) and `OperatorApi` (Kotlin)
  that take an operator transport, and every change takes an `OperatorProof` argument.

**Alerts to operators' phones** (`docs/mobile/plan.md` §18.9; the server half is built, the apps are not) tell
a phone that something needs its operator and where to look. Nothing can be done from a notification.

- *What triggers one.* `apps/web/lib/alerts/decide.ts` is the rules as one pure step: what was known, one
  observation, what to send. The engine not ready on two checks a minute apart (and "ready again" after two
  good ones, to the phones that were told); Status's own failing-jobs rule starting; a report being filed;
  a phone being enrolled. The sentences are Status's (`ATTENTION` in `operations.ts`), and
  `alerts/compose.ts` builds every notification from a closed list of them, with at most a count.
- *Who notices.* One round of checks (`alerts/round.ts`, `runAlertRound`), which anything may ask for. On a
  server that stays running, `apps/web/instrumentation.ts` starts a timer that asks each minute
  (`alerts/watcher.ts`). On a host with no server between requests, a scheduler calls `GET /api/cron/alerts`
  with `Authorization: Bearer $CRON_SECRET` each minute; setting `CRON_SECRET` is what turns the timer off.
  Whoever asks, a round starts at most once in a little under a minute: it is claimed by one statement that
  moves `alert_state.round_claimed_at` forward, so two servers, a timer and a scheduler, or one call tried
  twice run it once. A round keeps nothing in memory. It tidies lapsed sign-ins and sessions; then, while
  the console is offered on phones and some phone has alerts on, or someone would be emailed, it reads the engine's health, and every
  five minutes recent jobs, through `buildReaderClient()`: the operator client with the reader token and no
  admin token. Reports and enrolments are raised where they happen (`fileReport`,
  `create_operator_device_session`) and sent after the request is answered (`after()`), so a function isn't
  stopped before the send is done. `/api/health`, `doctor` and the System page say when no round has run in
  five minutes.
- *Where a push token lives.* On the phone's operator device session record, sealed with `SESSION_SECRET`,
  set only by `operator_set_alerts`, which needs a proof bound to that push token. It is never answered,
  logged or written to the audit log, and it ends with the record, however that ends. A phone whose console
  has idled out is kept, signed out, to its 30-day end while alerts still reach it.
- *Sending.* `apps/web/lib/push` has one `PushSender` interface and three implementations with no
  dependency: APNs over `node:http2` with a signed ES256 token, Firebase Cloud Messaging's HTTP v1 API as a
  service account, and one that only records (to `push_outbox`), which mock-only mode always
  uses. Credentials are environment variables (`APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
  `FCM_SERVICE_ACCOUNT`); the Android app's public Firebase values are config (`mobile.android.firebase`) and
  are served in `get_instance`. A dead push token is dropped and the phone shows as not reached; refused
  credentials are remembered for the System page; every send is an `alert` entry in the audit log.

**The same alerts by email.** `apps/web/lib/alerts/email.ts` tells the people who run the instance, through the
mail server in `SMTP_*` (`apps/web/lib/email`, over nodemailer). The rules, the round and the sentences are the
phones'; `email-compose.ts` adds a line on what it means and a link. An owner starts with the engine, failing
jobs and funds, and anyone else with nothing, until they choose. A choice is kept on the person's `operators`
row, and the address is read from it, unsealed, at the moment of sending, so leaving the team ends both.
`engine_told` and `funds_told` name people emailed (`email:` and their id) beside phones' sessions. A send is
tried three times and what became of it is kept on the row, in our own words. Mock-only mode records to
`email_outbox`, without the address. The round runs while a phone has alerts on or someone would be emailed.
What an agent found isn't part of the round: it is sent as it is posted, by email and to the webhook, never to a phone.

Everything the instance keeps is in Postgres, on every host (`packages/db`, plan and progress in
`docs/database.md`). `DATABASE_URL` names the server; with none set, the app runs a Postgres inside its own
process (PGlite), kept in `DATA_DIR` and brought to this release's schema as the server starts
(`apps/web/instrumentation.ts`). So `pnpm dev`, tests and CI need nothing installed and run the same
statements production does, and there is one implementation of each store. `apps/web/lib/data/database.ts`
hands out the database; `/api/health` reports it as `ok`, `behind`, `unreachable` or `embedded`. Migrations
are SQL files generated by `pnpm db:generate` from `packages/db/src/schema.ts` and committed;
`pnpm db:migrate`, the bundle's `migrate` service and a serverless host's build run the same bundled runner
against a server, under an advisory lock, in one transaction.

Each kind of state has its own store interface, asynchronous, with one method per thing asked of it:
`DeviceSessionStore`, `OperatorDeviceStore`, `AuditStore`, `ModerationStore`, `AlertsStore`, `OutboxStore`
and `SettingsStore`, each beside the service that holds its rules, with its implementation in `postgres.ts`
(or beside it). The rules stay in the services; a store only keeps, finds and removes. Tests get a real
Postgres in memory (`lib/data/testing.ts`). A person's name and email are one sealed value per row
(`lib/data/identity.ts`, encrypted with `SESSION_SECRET`), kept only because the provider can't yet answer
`getUser`; no column reads as a person.

`apps/web/lib/moderation` keeps reports of shared characters, what each person blocked, and what the operator
took down. Every character read (`list_characters`, `get_character`, the web's pages and Home's cast) filters
through `moderation().visible(userId)`; the console's Reports page decides reports.

## MCP, and where request planning will live

Three things answer to the name "MCP server" around this project. They are different layers, and only the
first is ours.

| | Speaks for | Signed in with | What it does |
| --- | --- | --- | --- |
| The instance's, at `/api/mcp` | A person signed in to one instance | Their API key (`docs/api-keys.md`) | The product's operations, the same list as `/api/v1`, spending that person's credits at the instance's prices |
| The engine's, at `/mcp` | One builder account on the engine | An engine key or a JWT | The engine's job routes as tools. It runs the capability the caller names, at wholesale cost. It plans nothing and chooses nothing |
| Livepeer agent, hosted at `agent.livepeer.org` | Its own accounts | Its own sign-in | Turns a request in plain words into a priced plan, picks the models and runs the steps |

The engine's server was three open pull requests on 4 December 2026 (236 to 238 in the engine's repository,
ticket ISS-30). It is off by default and is not in the engine version pinned in `release.config.json`.

What follows from this.

- The app keeps calling the engine over REST. The engine's MCP server is a second way into the same calls,
  made for a model to drive. It can't queue an async job and has no admin or session tools.
- A person using an instance connects to the instance's server, never the engine's. The engine's needs an
  engine key, and no engine key leaves the server.
- Leave the engine's server off on an instance's engine unless someone is debugging with it.
- **Request planning will be built into the instance.** The project owner said so on 5 December 2026.
  It means what Livepeer agent does, which is choosing the capabilities for a request and running them as
  a plan. It belongs in the instance because each job has to run on the person's own engine key, so that
  credits, retail prices, the library and moderation keep working. It is not routed through the engine's
  MCP server and not handed to the hosted agent. Nothing is planned or built yet. A plan in `docs/` comes
  first, and the instance's MCP server gets the planner too, since both are served from one list of
  operations.

Not verified. Livepeer agent's code has not been read, so what it is built on is not known here. The table
row for it comes from the instructions its server gives a client.

## Runs anywhere

The app is meant to be hosted wherever its operator likes: the Compose bundle on any server, a container host
such as Fly, or a serverless host such as Vercel with a managed Postgres. These rules keep that true, and a
change that breaks one needs a reason written down.

- **The web app keeps no state of its own.** State lives in Postgres (`docs/database.md`), in object storage
  (`docs/media-storage.md`), or with the engine and the payment provider. Any request can land on any server,
  and a server can be thrown away at any moment. What is still held in memory is mock data waiting to go live,
  and is listed as such (`docs/database.md` D8).
- **Standard interfaces only.** A database is a `DATABASE_URL` to Postgres. Files are reached through the S3
  API. Nothing is built on a feature only one host has (a host's own blob store, key-value store or queue).
- **Background work is an HTTP endpoint anything can call.** A round of checks is `GET /api/cron/alerts` with
  a bearer secret; a server that stays up calls the same code from a timer. Nothing needs a worker process.
- **Migrations are a separate step.** They run before the app starts (the bundle's `migrate` service, a
  release command elsewhere), never as a side effect of serving a request.
- **Configuration is environment variables and the instance config.** Secrets and addresses are environment
  variables; everything else is `instance.config.json` (or `INSTANCE_CONFIG_JSON`) with the console's changes
  laid over it in the database. The app never guesses which host it is on.
- **The Compose bundle is the reference stack.** It runs every piece (app, Postgres, object storage) with
  nothing external. Other hosts are thin templates in `deploy/templates/` that point the same image or build
  at services the host provides.
- **Development needs nothing installed.** With no `DATABASE_URL` and no `S3_BUCKET`, the app runs a Postgres
  inside itself and keeps files on disk, both in `DATA_DIR`, behind the same interfaces.

## Self-hosting

`deploy/compose.yaml` references published images by `${REGISTRY}/${ORG}/...` tags read from
`release.config.json`: app, engine (pinned ref), Clearinghouse Batteries, node remote signer, discovery. It
also runs the instance's own Postgres and object storage (Garage), each prepared by a one-shot service.
`livepeer setup --preset full|headless [--mode owner|merchant] [--sign-up open|invite|closed] [--config file] [--json]` writes `.env`
(generated secrets), `instance.config.json` and starts the bundle; it is idempotent. `--sign-up` writes
`auth.signUp` on a new or an existing config, and its JSON output says `sign_up`. `livepeer doctor` checks
engine, provider, config and keys, with exit codes. It also says whether the developer console is served and
who can reach it, asking the running app (`sign_up` in `/api/health`) since the console's Settings page can
change it, and warns when sign-up is open and a new account is given credit. `livepeer upgrade` moves app and engine pins together. Because the engine
and Batteries publish no images today (engine request R6), the bundle builds them from pinned Git contexts
until they do, and mock-only mode needs neither. The app keeps its own state in the bundle's Postgres and
files in object storage (`docs/database.md`, `docs/media-storage.md`).

## Live versus mocked (summary; full table in `docs/data-sources.md`)

Live: discovery, runners, jobs (sync run, list, get, cost), cost summary and projections, allowance,
actors, keys, grants and allocations (with a real admin key), readiness.
Mocked: async jobs and results, sessions, events, conversations, library, characters, plans, billing,
retail revenue, compute performance, instance content.
