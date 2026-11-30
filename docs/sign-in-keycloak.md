# Sign-in with Keycloak

Approved on 30 November 2026, K1 to K9 as recommended. What is built is recorded at the end.

## Why

On 30 November 2026 Mike asked that the open source stack be proven end to end and that Keycloak be
documented as the OIDC login. The project's own instance signs people in through PymtHouse today, which is
a hosted commercial service. Jobs and payments on that instance already run on open source parts (the
engine, Clearinghouse Batteries, the remote signer). Sign-in is the one piece that does not.

This plan adds Keycloak as the sign-in a self-hoster gets from the bundle, moves the project's instance to
it, and keeps every other OIDC provider working, PymtHouse included.

## What is true today

- Sign-in is authorization code with PKCE against any OIDC issuer (`apps/web/lib/auth/oidc-provider.ts`).
  The instance config names the issuer and client id, and `OIDC_CLIENT_SECRET` is in the environment.
- A person's id everywhere is the provider's `sub`. Builder keys, allocations at the engine, the team
  list, conversations, media and generations are all keyed by it.
- Someone is an operator when a top-level `roles` or `groups` claim contains `operator`. Keycloak puts
  realm roles under `realm_access.roles` by default, so it does not match as it is. The fix was already
  decided as A2 in `docs/operator-invitations.md` (a configurable `auth.oidc.operatorClaim`) and never
  built.
- `auth.oidc.methodParam` already exists for Keycloak's `kc_idp_hint`.
- The phones sign in through the instance, never through the provider directly, so they need no change.
- The engine identifies callers by the keys the app issues. It does not read the provider's tokens.

## Decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| K1 | Whose Keycloak. | **Our own, run beside the app.** John has one and offered it, but using it would leave sign-in depending on someone else's server, which is what Mike is asking us not to do. John's realm settings are the reference. |
| K2 | How it ships. | **An optional `identity` service.** In Compose it is a profile, off by default. On Railway it is a service behind `LIVEPEER_IDENTITY=1` in `.railway/railway.ts`, like the network services. Railway mounts no files, so the realm is built into an image of ours, `livepeer-identity`, from the upstream Keycloak image at a version pinned in `release.config.json`. |
| K3 | Where Keycloak keeps its records. | **Its own database on the instance's Postgres server**, never the app's tables. This changes one thing you decided on 23 November. User records (names, emails, passwords) would sit on the instance owner's own infrastructure, inside Keycloak, where before they sat at PymtHouse. The app still stores none itself. |
| K4 | Which sign-in methods. | **Email with a password, passkeys, and Google.** Google needs the owner's own Google client. Password reset and email verification need an SMTP account, so they stay off until one is set. Apple, Discord, Coinbase and wallet are not offered. Apple and Discord can be added later as Keycloak identity providers. |
| K5 | How Keycloak says who is an operator. | **Both.** Our realm sends a top-level `roles` claim, so the app works unchanged. We also build A2, so someone who brings an existing Keycloak or another provider can name their own claim, such as `realm_access.roles`. |
| K6 | What happens to the people on the live instance. | **Start again.** Every `sub` changes, so you would sign in as a new person. You get a new owner link, and I revoke the old keys and allocations and remove the old team rows. Conversations and pictures made under the old ids stay in the database with no owner. The instance is two days old, so this costs little. I will count who is there before anything is removed and show you. |
| K7 | Whether the engine reads Keycloak's tokens. | **No.** Mike's console sets the engine to `LPB_AUTH=jwt`. We keep issuing each person an engine key at sign-in, so no provider token reaches the engine and the three-token rule in `CLAUDE.md` stands. Worth telling Mike, since his Keycloak docs assume JWT. |
| K8 | What the login page looks like. | **Keycloak's own page at first**, with the realm named after the instance. A theme that matches the app is a later slice. People will see the identity service's address during sign-in until the instance has its own domain. |
| K9 | Keycloak's admin console. | **Left on, at the identity service's address.** You set its admin password yourself in Railway. I never see it. |

## What it adds for a self-hoster

One more service and about 1 GB of memory. On Railway that is a few dollars a month, to be measured in
slice 3. The person's steps are setting the admin password and, for Google sign-in, creating a Google
client. Everything else an agent can do from the command line.

Someone who would sooner not run it can still point the instance at any OIDC provider, as today.

## Slices

1. **The service and the claim.** The `livepeer-identity` image and realm (one confidential client, PKCE,
   the `operator` realm role and its `roles` mapper), the Compose profile, `auth.oidc.operatorClaim` with
   its schema and a test per claim shape, and `./livepeer setup` and `doctor` knowing about it. Proven
   locally by signing in as a user and as an operator on the `full` preset.
2. **Docs.** `deploy/README.md`, `docs/agent-runbook.md` (A5 becomes Keycloak from the bundle, with any
   other OIDC provider as the alternative, and PymtHouse no longer called the default), `docs/railway.md`,
   and the README.
3. **Railway.** The service in `.railway/railway.ts`, applied to the project's instance. Then the config
   switch, your new owner link, and the cleanup in K6. Each of those is asked first.
4. **The proof.** On the live instance, with no hosted provider involved, a new person signs in, gets
   their allowance, sends one paid chat message and sees its cost in the console. The paid message is asked
   first. The record goes at the end of this file, for Mike.

## Not in this plan

- Supporting an engine that pays through someone else's clearinghouse. That waits on Mike's answer about
  allotting over HTTP (`docs/research/engine.md` section 9, item 4).
- Removing the unused `pymthouse` value from `payments.provider`.
- Workspaces, which were shaped around PymtHouse and stay on sample data.

## To check while building

- That a realm import takes the client secret from the environment, so no secret is in the image.
- Keycloak's settings behind Railway's proxy (hostname, forwarded headers).
- That an unknown `kc_idp_hint`, such as `email`, falls through to Keycloak's own form.
- Whether revoking an allocation returns what is unspent to the grant.
- Passkeys in the phones' system browser session (Q12 in `docs/engine-requests.md`).
