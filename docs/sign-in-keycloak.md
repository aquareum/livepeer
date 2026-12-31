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
  allotting over HTTP (R15 in `docs/engine-requests.md`).
- Removing the unused `pymthouse` value from `payments.provider`.
- Workspaces, which were shaped around PymtHouse and stay on sample data.

## To check while building

- That a realm import takes the client secret from the environment, so no secret is in the image.
- Keycloak's settings behind Railway's proxy (hostname, forwarded headers).
- That an unknown `kc_idp_hint`, such as `email`, falls through to Keycloak's own form.
- Whether revoking an allocation returns what is unspent to the grant.
- Passkeys in the phones' system browser session (Q12 in `docs/engine-requests.md`).

## What is built

### Slice 1, the service and the claim (30 November 2026)

- `deploy/images/identity`: Keycloak 26.8.2 (pinned as `identity` in `release.config.json`) with the realm
  `livepeer` built in. One confidential client, `livepeer`, with PKCE required, and a realm role `operator`
  sent as a top-level `roles` claim in the ID token and userinfo. Email and password, passkeys, and Google
  when its three variables are set at the first start. The image holds no secret.
- The `identity` profile in `deploy/compose.yaml`, with `identity-db`, which makes a `keycloak` database on
  the bundle's Postgres. `./livepeer setup --identity` writes its settings, points the config at it and
  waits for it. Later `setup` and `upgrade` runs keep it on. `./livepeer doctor` checks that it answers
  under the issuer the config names.
- `auth.oidc.operatorClaim` (`path`, and `value`, which is `operator` unless said), read from the ID token
  and userinfo. This is A2 in `docs/operator-invitations.md`. A3, a provider naming Member and Viewer, is
  not built.
- `deploy/README.md` has a section on it.

Proven on this machine, twice. First with the app's dev server against the image, then through the bundle
as `./livepeer setup --identity` starts it. Both times a new person registered with an email and password
and came back signed in, was refused the console, and after being given the `operator` role in Keycloak
signed in again as an owner "From your identity provider".

Checked along the way.

- A realm import takes the client secret, the app's address and the name from the environment.
- `kc_idp_hint=email`, which names no identity provider, falls through to Keycloak's own form.
- A request without PKCE, or with another redirect address, is refused.
- Keycloak used 1.8 GB with no limit and about 510 MB with the image's 512 MB heap.
- The `keycloak` database is separate. The app's database has none of its tables.

Not yet checked. Passkeys were switched on and offered on the form but not used to sign in. Google was
not tried, since it needs a Google client. Nothing ran behind a proxy, so the server path
(`https://<domain>/identity` through Caddy) and Railway are unproven until slice 3.

Worth knowing. On an instance with no owner and no engine admin token, the first person to sign in and
open `/operator` is offered ownership. That is how the first owner gets in on hosts without the bundle
(`deploy/README.md`, "Your first owner"), and it is the same with any provider. With open registration
it means a public instance should have its owner before its address is shared.

### Slice 2, docs (30 November 2026)

`docs/agent-runbook.md` no longer asks the person for an identity provider on path A. Step A5 is the
bundle's own sign-in and is the agent's alone, with another provider as the alternative, and PymtHouse is
one example among several. `README.md` and `AGENTS.md` name the flag. `docs/railway.md` waits for slice 3,
when there is something true to say about Railway.

### Slice 3, Railway (30 November 2026)

`.railway/railway.ts` runs the service behind `LIVEPEER_IDENTITY=1`, and the project's own instance signs
people in through it. What was done, what a person has to do, and what was checked are in
`docs/railway.md`, "Slice 6". Two things differ from the plan.

- The identity service holds its own copy of the client secret, and the app is given the same value when
  it is pointed there. Reading the app's would have made the realm with the secret of whatever provider
  the instance used before.
- Keycloak's database was made by hand on Railway that day. In the Compose bundle a one-shot service
  makes it.

### After slice 3, no steps for a person on Railway (30 November 2026)

- The migration step makes Keycloak's database when `IDENTITY_DATABASE` names one, and the Railway file
  sets it. Nobody needs `railway ssh`.
- The agent makes the admin password and pipes it in unseen, as it does every other generated secret.
  `docs/railway.md` section 6 has the commands in order.
- Checked on a local Keycloak. It makes its admin only on its very first start. Started once with no
  admin, it never makes one from the variables afterwards, and a deleted admin is not made again. So the
  Railway file keeps naming the admin, which makes a first start without a password impossible, at the
  cost of one failed deploy before the password is set. And the variable is harmless to leave once a
  permanent admin has replaced the temporary one.


### Slice 4, the proof (30 November 2026)

On the project's own instance, with no hosted provider anywhere in the path.

| Part | What ran it |
| --- | --- |
| Sign-in | Keycloak 26.8.2, the `identity` service on the instance's Railway project |
| Jobs | The engine on its `releases/m4` line, in its `both` role |
| Payments | Clearinghouse Batteries and the livepeer/node remote signer, with the instance's own wallet |

- The project owner registered in Keycloak with an email and a password and came back as a new person.
- At that sign-in the instance issued the person an engine key and an allocation of $2 from its grant.
- The owner then sent chat messages from the app. The engine recorded four jobs for that person between
  18:44 and 18:45 UTC, all `succeeded`, on the app `anlivepeer/chat/gemma4-26b`, each with a cost record.
- The person's allocation shows $0.00048 spent of $2. The grant's spend rose by the same amount.

Read from the engine with the reader token. The console's own view of those jobs and costs was the
owner's to look at and was not checked here.

### Afterwards (30 November 2026)

- The project owner replaced Keycloak's temporary admin on the project's instance with a named one. It
  took seven steps in Keycloak's console, which is too many to ask of someone setting an instance up, and
  none of it is needed. The docs now say the admin setup makes is theirs to keep, and put the replacement
  under an optional heading.
- **Later, if self-hosters ask.** The extras that do need Keycloak's console today (Google after the first
  start, an SMTP account for password reset, giving someone the `operator` role) could each be one
  `./livepeer` command that calls Keycloak's admin API, so nobody opens the console at all. Not planned
  or built.
- **Google, on the project's instance.** Switched on after the first start, as `deploy/README.md` says. The
  project owner signed in with Google using the address they had registered with. Keycloak said the
  account already exists, asked for its password once, and linked the two: still one Keycloak user, with
  the same id, and the same owner. Google's consent screen starts in testing mode, where only listed test
  users get in, until it is published.

### The sign-in pages (30 November 2026)

K8 left Keycloak's own pages in place "at first". They are now ours.

- `packages/identity` holds the realm and the pages. The pages are React, built with Keycloakify 11 into a
  Keycloak login theme, `livepeer`, from `@livepeer/ui`'s tokens and components. `pnpm --filter
  @livepeer/identity dev` shows any page on sample data (`/?page=register.ftl&ui_theme=light`).
- The identity image builds the theme (a JAR, which needs a JDK and Maven, both in the build stage only)
  and the realm names it. The image's context is now the repository.
- Drawn by hand: sign in, create an account, "You already have an account", a page that timed out, and the
  error page. Every
  other page of Keycloak's sits in the same card with our fields and buttons, through a map of its class
  names. Keycloak's stylesheet is never loaded. The decisions are 151 to 155 in `docs/design-proposals.md`.
- The realm asks a new person for an email, a password and a name, and no longer offers "Remember me".
- The app sends `ui_theme` with the sign-in request, from a cookie its theme switch keeps, and the pages
  hold on to it for the steps after the first. The instance's mark and colour overrides reach the pages
  from the identity service's environment (`IDENTITY_SYMBOL_URL`, `IDENTITY_SYMBOL_TINT`,
  `IDENTITY_THEME`), which `./livepeer setup` fills from the config. The app serves its marks with a
  header that lets a page on another address draw them.
- On an instance that still goes by Livepeer's name and mark, the title is in Livepeer's pixel letters and there are
  dots along the bottom, as on the app's own sign-in page (`house.ts`, decision 416).

Checked on a real Keycloak 26.8.2 built from the image, with the app's dev server. A sign-in arrived in
the light theme with the email filled in. A wrong password showed our sentence under the fields. A new
person registered with three fields and came back signed in under the name they gave. With a second realm
standing in for Google, someone whose address an account already had was shown "You already have an
account", gave the password once, and came back signed in. `docs/screenshots/identity` has sign in, a refused
sign-in, create an account and the two linking pages from that Keycloak in dark and light, on a desktop and
at phone width, and the error page in both themes on a desktop. The timed-out, passkey and new-password
pages there are on sample data.

Not checked. The passkey pages beyond how they look on sample data.

One sign-in page, from the owner's review. The app's page and the provider's now looked the same and came
one after the other. `auth.oidc.signInPage: "provider"`, which `setup --identity` sets, sends Sign in
straight to the provider's page, with no method named, and the app's page shows only to say a sign-in
didn't complete. Checked from the app against the same Keycloak: Sign in arrived on the provider's page in
the app's theme, and the Google path with an address an account already had ended signed in on the page
it began from. This also closes the gap where a sign-in that began at the app's Google button reached
Keycloak with no theme, since it now begins on a page that has it.

Tried and dropped. Making the theme Keycloak's default for every realm (`KC_SPI_THEME_DEFAULT`) would have
spared an existing realm a setting, but Keycloak then looks for the theme's admin pages too and its
console answers 500. So a realm made before the pages has its login theme set by hand, once.

Left for later. The phones still name a method, so they pass through the app's choice first, and an
instance moved to its own provider before this needs `signInPage` added to its config by hand.

### The pages on the project's instance (30 November 2026)

Both services were redeployed on the images from pull request 91, after the Railway file set three
variables (`IDENTITY_DATABASE` on the app, `IDENTITY_SYMBOL_URL` and `IDENTITY_BROWSE_URL` on the identity
service). The realm was made before the pages existed, so the project owner set its login theme to
`livepeer` in Keycloak's console. Then `signInPage: "provider"` went into the instance's config.

Checked there. Sign in goes straight to the provider's page, which follows the app's theme in dark and
light with the instance's mark, Google, and the way to look around, and no console errors. The app's page
shows Try again after a failed sign-in. The project owner signed in with Google through the new page.

That realm still asks for a first and a last name and offers "Remember me", since a realm is made once and
those changed afterwards. A new instance asks for three fields and does not.

### People in the console (4 December 2026)

The console's Users list showed ids, because Clearinghouse Batteries keeps no people and the list fell back to
the engine's accounts. Names and emails live in Keycloak, and the project owner decided on 4 December that the
app reads them from there when they are shown and keeps no copy.

- The app's own sign-in client reads them, through a service account with the realm-management role
  `view-users` and nothing more. No new secret: it is `OIDC_CLIENT_SECRET`.
- Since Keycloak 26.8.2 the admin API takes only tokens that asked for the `kc-admin-api` scope, so that scope is
  optional on the client and asked for only by this reader. People's sign-in tokens don't carry it.
- Naming the client's optional scopes in the realm file drops Keycloak's defaults, which stopped sign-in in the
  first local run ("Invalid scopes: openid profile email"). The realm file names both lists.
- The console recognises Keycloak by its issuer (`…/realms/{name}`). Where the client can't read people, the
  list shows ids with a line saying what to grant. Another provider shows ids as before.
- The list searches as it is typed, a third of a second after the typing stops, and keeps the search in the
  page's address (`?q=`). Before any script has loaded it is a plain form that does the same on Enter.
- Search is Keycloak's own, across names, usernames and emails. Keycloak alone matches only the start of a
  word, so each word is sent wrapped in `*` and "gmail" finds an address. Every word typed must match. Its search
  never matches an id, so what was typed is also read as one person's id, and as an engine account's exact id.
- A page shows at most 200 people. Past that, the note about engine accounts nobody signs in to is left out,
  since an account not among the 200 may be someone further down.
- A Keycloak from before 26.8.2 has no `kc-admin-api` scope and refuses a request for it, so the token is then
  asked for without. Not tried against such a version.
- The client can read people and nothing else. Deleting a person and listing clients were both refused (403).
- The phones' list reads names the same way, in the `name` it already had. It has no email field.

**A realm made before this** has none of it, since a realm is imported once. `./livepeer setup` and
`./livepeer upgrade` now give the bundle's own realm what it lacks each time they run, through Keycloak's admin
API with the admin setup made, and change nothing in a realm that has it. `./livepeer grant-names` does the same
on its own, for Railway (`docs/railway.md`) and for a Keycloak that isn't the bundle's. `./livepeer doctor` has a
`names and emails` check. Where the first admin was replaced by a person's own, none of these can sign in, and
the steps are made by hand. In Keycloak's console, in the
`livepeer` realm, open Clients, then `livepeer`:

1. Settings, under Capability config: tick Service account roles, and save. A tab of that name appears.
2. Service account roles: Assign role, choose Client roles, search for `view-users`, tick it and assign.
3. Client scopes: Add client scope, tick `kc-admin-api`, and add it as Optional.

The console says the same. When Keycloak refuses, the Users page shows one line, "Names and emails aren't showing,
because Keycloak hasn't let this instance read them.", with How to fix for an owner, which opens these steps and a
link to that realm's clients. Anyone else is told an owner can fix it. System lists it under Doctor as "Names and
emails". The steps were followed in Keycloak 26.8.2's console on a realm made from the earlier file, and the names
appeared on the next load.

The instance keeps its token for up to five minutes, so taking the permission away shows that much later.

**Checked.** Against Keycloak 26.8.2 in Docker, with this realm file imported fresh: names, search, one person
by id, the reader left out of the list, a wrong secret read as refused, and sign-in still working. Search by
part of a name, by an email's domain, by two words in either order, and ids Keycloak doesn't know. Then the
console against it with a stand-in engine: names and emails, search by name, by an engine account's id and
for no one, a person's page, the line shown when the scope is taken away, in dark, light and at mobile width.

**Not checked.** The project's own Keycloak, until the three steps above are done there, and the phones'
list against a real Keycloak. Last seen still reads "never": the engine doesn't say, and Keycloak keeps no last
sign-in without its event log, which this doesn't read.

**Granted by setup (4 December 2026).** Checked against Keycloak 26.8.2 in Docker, reached at `127.0.0.1` while
it calls itself `identity.localhost`, as Compose runs it. On a realm from the earlier file `doctor` failed
`names and emails`, `grant-names` added the service account, `view-users` and `kc-admin-api`, `doctor` passed,
a second run changed nothing, and the sign-in page still answered. On a realm from this release's file nothing
was changed. A wrong admin password was refused with a message and exit 1. No secret was in any output.
Not run: a whole `./livepeer setup --identity` or `upgrade` through Compose, which call the same function, the
`railway run` line, and a Keycloak older than 26.8.2.

### How each person signs in (27 December 2026)

Your account has a Security page listing the person's passkeys, Google account and password, and owners see the same for
each teammate on Team. The `view-users` role already allows reading `/users/{id}/credentials` and `/federated-identity`,
so an existing instance needs no new grant.

Changes go through Keycloak's own pages with `kc_action` (`webauthn-register-passwordless`, `delete_credential:<id>`,
`UPDATE_PASSWORD`) and come back with `kc_action_status`. The add and remove pages are redrawn in `packages/identity`.
An instance whose identity service is older shows Keycloak's plainer ones, which do the same.

Checked against Keycloak 26.8.2 with this realm, in a phone-sized Chromium with a simulated passkey: adding, leaving
without adding, signing in with the new passkey, changing the password, keeping and removing. The role was refused when
it tried to delete a credential. **Not checked:** a real phone or Mac, Safari, and a Google account.

### Asking again at the moment of a change (6 December 2026)

The console needs a sign-in from the last 8 hours before it changes anything (`docs/web-sessions.md`, W4).
It used to say so in a line across every page, and a change pressed with an older sign-in was refused until
the operator followed the line's link, came back and pressed it again. The project owner found the line
unfamiliar and asked for what Stripe, GitHub and Keycloak itself do. The console says nothing while its
operator reads. A change pressed with an old sign-in sends them to Keycloak to confirm, and is carried out
when they return.

**Since 27 December 2026** this is the way for someone with no passkey at the console. Others confirm in a dialog on
the page (`docs/confirm-in-place.md`).

**The rule is unchanged.** (Since 27 December 2026 four everyday changes don't ask: `docs/web-sessions.md`.) Eight hours, every change, every role that can change something.
`requireOperator` and `runOperation` refuse exactly what they refused before. A viewer is still told their
role doesn't allow the change and is never sent to sign in. Phones are untouched, since a phone confirms each
change with its own key.

**The plan.**

| # | Decision | Why |
| --- | --- | --- |
| P1 | Every server action that changes something is made with one wrapper, `change()` in `apps/web/lib/operator/change.ts`. When the guard refuses for an old sign-in the wrapper keeps the change and redirects the browser to `/auth/start?fresh=1&next=<page>`. | One place. A form does nothing of its own, and a new action gets this by being written like the others. A test fails an action that names a change without the wrapper. |
| P2 | The paused change is a row in `paused_changes` (migration `0022`). It holds the change's name, and what it was asked with and the page it was asked from, sealed with `SESSION_SECRET`. Its key is the browser session's id, so a session has one at most. | Nothing about the change is in the address or in the browser, where it could be read or altered. A row can be taken exactly once, which a cookie can't promise. |
| P3 | It waits five minutes for the confirmation. Once confirmed it waits five more to be carried out. | Long enough for a passkey or a password manager. Short enough that a change is never made on a later visit. |
| P4 | The sign-in callback already replaces the browser's session. It now also moves the paused change to the new session when the same person signed in, and deletes it when anyone else did. | Bound to the person and to the browser. Someone else at the same keyboard gets their own session and no trace of the change. |
| P5 | A sign-in the provider says is older than the press doesn't confirm anything. A provider that gives no time is taken at its word, as the 8 hour rule already takes it. | `prompt=login` is a request. The provider's `auth_time` is the proof it was honoured. |
| P6 | On return the console's layout finds the confirmed change and carries it out before the page is drawn, through one server action, then shows the page with a short line at the foot saying what was done. | The page opens already showing the change, so no view needs code to merge a late result. A second tab or a reload finds nothing left to run. |
| P7 | A change that answers with something shown once (a new engine key, an invitation's link) hands it straight to the page in the same answer, in a sheet with Copy. It is never written down. | A secret kept even for a minute is one more place to lose it. |
| P8 | Four changes are asked about once more instead of being carried out by themselves: refunding a payment, revoking every operator phone, resetting settings and resetting capabilities. Each can't be taken back and either moves money or reaches past the one row it was pressed on. The sheet says "You've confirmed it's you" and repeats the question as it was first asked, so a refund names its amount and its person again. | Minutes may have passed, and these are the ones where a surprise costs most. Everything else, including revoking one key, was already confirmed where it was pressed. |
| P9 | Coming back without confirming returns the operator to their page, still signed in, with "You didn't confirm it was you, so nothing was changed." Coming back after five minutes says so and says to do it again, which then goes through because the sign-in is now new. Going back in the browser reloads the page as it was before the press. | Every way out ends on the same page with a true sentence, and none of them makes the change. |
| P10 | The request to Keycloak is `prompt=login`, `max_age=0` and `login_hint` set to the signed-in person's email. | Keycloak then opens with the person already named and asks only for their password or passkey. |
| P11 | The development sign-in has no page of its own, so a confirmation there comes straight back as the same person. | `MOCK_ONLY=1` demos and tests follow the same path, with nothing to type. |

**What it costs.** One small table and its migration, one wrapper around each of the console's 33 changes,
and one component around the console's pages. An operator who presses one of the four changes in P8 with an
old sign-in presses twice. A change made this way reports with a general line at the foot of the page, where
the form would have reported in its own place.

**Not built, as decided.** No password field in the page, no popup window and no iframe. The instance never
handles a password, and someone who signs in with Google or a passkey has none.

**Built the same day**, as planned, with two things found while running it.

- The framework fetches the address a server action redirects to in the background before the browser opens
  it, once on the server and once from the page. `/auth/start` began a sign-in for each, and now and then
  the last to answer left a flow cookie that didn't match the sign-in the browser was in. The confirmation
  then came back as not confirmed. `/auth/start` now begins a sign-in only for the browser's own request and
  answers the background ones with nothing.
- A page whose list keeps its own state, such as Keys, opened with the list as it was before the change.
  The console now waits for the page's data to be read again before drawing it, for at most four seconds.

**Checked.** Against the Compose bundle (`./livepeer setup --identity --mock-only`) with Keycloak 26.8.2 and
the console's mocked data, in a browser, with the session's sign-in set nine hours back in the database
before each press.

- No line on any console page with the old sign-in.
- Add credit, then Keycloak asking only for the password under "Please re-authenticate to continue", then
  the person's page with the new budget and "$50.00 of credit added."
- Issue key, with the key shown once in its sheet on return and the new row at the top of the list.
- Refund, which asked once more by amount and name, and was made only when pressed there.
- Back from Keycloak without confirming, which showed the page as it was with nothing changed.
- The provider answering without a code, which returned to the page with "You didn't confirm it was you, so
  nothing was changed." and the budget as it was.
- Dark, light and at 375 wide.

**Not checked.** A passkey or a Google sign-in at the confirmation, since the local realm had neither.
Keycloak's own "restart sign-in" as another person, which the tests cover through the routes but no browser
run did. The project's own instance.

**The confirm page's words.** Keycloak drew this step with its sign-in page's words, "Sign in to Livepeer" and
"Please re-authenticate to continue", and didn't show who was being asked. The bundle's theme in
`packages/identity` now words it as a confirmation. The heading is "Confirm it's you", the person's email is
under it, and the button reads "Confirm". Keycloak's notice is left out because the heading says it. Under
the email is "Not you? Use another account", which is Keycloak's own restart of the sign-in, and the same
words the setup page uses. The lines about creating an account and looking around are left off, since the
person is already someone. `confirmingAs` in `src/login/confirming.ts` decides which page this is from what
Keycloak hands the theme (the email field hidden and a known person), so the first sign-in page is unchanged.
Run against the Compose bundle in dark, light and at 375 wide. Confirm carried out the paused change, and
"Use another account" opened the ordinary sign-in page, where a different person signing in left the change
unmade.

**Someone who signs in with Google.** Checked afterwards on the same bundle, with a second realm standing in
for Google and a person who had only ever signed in through it. The confirm page showed "Continue with
Google" above the password field (`docs/screenshots/console-confirm-keycloak-google-light.jpg`). Pressing it
went to the provider, which was handed `prompt=login` and asked for the password again, and the paused change
was made on return. Two things are left. The password field is still drawn for a person who has no password,
because Keycloak doesn't tell the theme whether they have one. And real Google was not tried. It may not ask
again on `prompt=login`, in which case confirming with Google is one press. A passkey on this page was not
seen either.

