# A developer console without the user app

Approved on 5 December 2026, S1 to S14 as recommended. What is built is recorded at the end.

Some operators will not build a consumer product. They want to offer an API to their own users, who sign
in, make a key, read the docs, try a model and watch what they spend. This plan makes that possible, and
fixes a headless instance along the way.

Revised the same day after talking it through with the owner. Earlier drafts added a `developers` switch
and a third preset, and then renamed `surfaces.app` to `studio`. This one changes nothing in the config.
Section 3 says why.

Section 2 lists the decisions that are the project owner's. Each has a recommendation. The rest of the
plan assumes the recommendations.

## 1. What is true today

Read on `main` at `85d99c2`. Nothing was run against an engine or the Railway instance for this plan.

### 1.1 The config

- `surfaces` has four required switches (`app`, `console`, `api`, `mcp`) and two optional ones (`mobile`,
  `mobileConsole`).
- Two presets ship. `full` has everything but the phones. `headless` sets `app` off, `signUp` to `closed`
  and `content.characters` off, and keeps `console`, `api` and `mcp`.
- The console's Settings page can switch `app`, `api`, `mcp`, `mobile` and `mobileConsole`, and can change
  sign-up.
- `get_instance` reports the surfaces. Neither phone app reads `app`. They read `mobile` and
  `mobile_console` only.

### 1.2 The routes

- Everything a person uses lives in one route group, `apps/web/app/(app)/`. That is the home page, chat,
  the studio, characters, the library, Developers, Settings and a workspace's invitation. Its `layout.tsx`
  answers not found when `surfaces.app` is off.
- `surfacePathServed` (`apps/web/lib/surfaces.ts`) gives the console and the API their own prefixes, serves
  sign-in while the app or the console is on, and treats every other path as the app. `homePath` sends `/`
  to `/operator` when the app is off and the console is on.
- The Developers section follows the API and MCP switches (`apps/web/lib/developers.ts`). With both off
  there is no section. The playground and the examples need the API.
- A guest can read `/developers`, the models, the playground and the examples. Keys and Settings need a
  session (`apps/web/lib/auth/guard.ts`).

### 1.3 A headless instance cannot run a paid job through its API

- The only web pages are sign-in and the console.
- `OPERATOR_API_TOKEN` administers the instance. It has no person behind it and no engine key
  (`apps/web/lib/public-api/auth.ts`), so anything paid is refused for it.
- The only credential that can generate is an API key a person made. Keys are made on the Developers page,
  which headless switches off. The console's Keys page lists and revokes keys and cannot make one.
- A person who is not an operator can finish sign-in if sign-up admits them, and is given a builder account
  and an engine key. Then they land on `/`, are sent to `/operator`, and get a 404.
- So an API with no pages for anyone is not a working shape. Nobody has hit this yet because no headless
  instance runs on the network.

### 1.4 Sign-up

- `open` admits anyone. `closed` and `invite` admit operators, people the payment provider has seen before,
  and someone holding an invitation to the team. `invite` admits nobody else yet
  (`apps/web/lib/auth/sign-up.ts`). There is no way to invite a person who is not joining the team.
- What a new account is given comes from the console's New accounts row.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| S1 | What does an operator choose? | Two things. Whether there is a user app, which is `surfaces.app`. Who may sign in, which is `auth.signUp`. Both exist. The developer console is not a third choice. It is where a key comes from, so it is served whenever the API or the MCP server is on, with or without the app. |
| S2 | What changes in the config? | Nothing. No new switch, no renamed switch, no migration, and `get_instance` answers as it does now. Section 3 has what was considered. |
| S3 | Which presets ship? | Two, as now, with their files unchanged. `headless` means what the word means elsewhere, an API with no front end of its own, and it gains a developer console. There is no `developers` preset. |
| S4 | How does an operator say who the API is for? | `./livepeer setup --sign-up open`, `invite` or `closed`. Headless stays `closed` unless asked, so the default is the operator's own API and opening it to their users is a deliberate flag. |
| S5 | Which pages belong to what? | Three groups, in section 4. App pages need `app`. `/developers` needs the API or the MCP server. Settings and a workspace's invitation are the account's, and are served while either group is. No file moves. |
| S6 | Where does a person land with no app? | An operator lands on the console, as on a headless instance today. Anyone else lands on `/developers`. There is no separate landing page. |
| S7 | Can a stranger read the developer pages of a private instance? | Not with the app off. There the Overview, models, playground and examples are public only while sign-up is `open`, and need a session otherwise. An instance with the app is unchanged, since guests already look around all of it by design. |
| S8 | What does the sidebar show with no app? | The developer console's own pages in place of one Developers item. Overview, Keys, Models, Playground, Examples and Usage. The row of tabs is dropped there. No recent chats and no search. An instance with the app looks exactly as it does now. |
| S9 | Do Usage and Plan and credits move? | No. They stay at `/settings/usage` and `/settings/plan`, and the sidebar and the Overview link to them. The usage work rebuilds `/settings/usage` in place, so neither piece waits on the other. |
| S10 | How does an operator let in chosen people and nobody else? | A link from the console's Users page that admits new people as ordinary users, which is what `invite` was always meant to do. The operator picks how many people one link admits, so one link with a cap of 50 runs a closed beta and a cap of one invites a single customer. It is the first slice, because it depends on nothing else here and is useful on an instance with the app today. Until it is built `invite` behaves as `closed`. |
| S11 | Should the console be able to make a key for a person? | No. A key is shown once to whoever makes it, and the console making one would put a credential that acts as a person in an operator's hands, against A7 in `docs/api-keys.md`. Everyone makes their own in the developer console, the team included. |
| S12 | A key belongs to a person. Is that enough for an operator's own backend? | Yes for now, said plainly in the docs. Section 7 lists what such a backend will meet. A key that belongs to the instance and not to a person is its own plan. |
| S13 | Do the MCP server and the phones' switches interact with this? | Barely. An API key already works for `/api/v1` and `/api/mcp`, and the tabs already follow those two switches. The phones are the app on a phone and have no developer pages, so `mobile` and `mobileConsole` are independent. Keys stay web only, as A7 decided. |
| S14 | What does the console's Settings page say? | The "User app" switch keeps its name and says the developer console stays when it goes off. The API and MCP switches say the developer console goes with the last of them. |

## 3. S1 to S4 in full. How the shape was reached

| | A. Add `developers` beside `app` | B. Rename `app` to `studio` | C. Change nothing (recommended) |
| --- | --- | --- | --- |
| Switches a person sets | Two, and a rule tying them together | One | One |
| Existing config files | No edit | Migrated, the live one included | No edit |
| A headless instance | Stays unable to run a paid job | Gains a place to make a key | Gains a place to make a key |
| The name | `app` beside `developers` is vague, since both are for users | Studio is one page of four inside the thing it would name, beside chat, characters and the library | `app` is the app, `mobile` is the app on phones, and the brief calls it the user app |
| A user app with the API on and no developer pages | Possible | Not possible | Not possible. Nobody is expected to want it, and a switch can be added later without breaking anyone |
| Presets | Three, two of which sound alike | Two | Two |

A was the first draft. It fell when section 1.3 was checked. Its second switch existed to keep an API with
no pages, and that API cannot generate. B came from the owner being willing to migrate, but the new name is
no better than the old one and the migration buys nothing else. C also settled the preset names. `headless`
and `developers` would have been two names for an API without a front end, differing only in who may sign
in, and neither name says that. One preset and a sign-up flag say it directly.

**What an operator ends up with.**

| `--preset` | `--sign-up` | What it is |
| --- | --- | --- |
| `full` | `open` (its default) | The user app, with an API for its users |
| `headless` | `closed` (its default) | The operator's own API. The team signs in and makes the key their backend uses |
| `headless` | `invite` | An API for chosen customers, or a closed beta (S10) |
| `headless` | `open` | A public API product |

**What sign-up is for.** The three values are stages more than products. `closed` is for an operator's own
backend, for setting up before launch, and for pausing new accounts while existing ones carry on. `invite`
is for a beta or chosen customers. `open` is for selling to anyone.

**What an existing headless instance sees on upgrade.** It gains the developer pages. With sign-up
`closed`, which is the preset's value, only the team can reach them. One left on `open` would show them to
anyone, who could already sign in there and be given an account. None runs on the network today.

## 4. S5 in full. Which path is served when

"404" is the plain not found a switched-off surface answers today.

| Path | App, with the API or MCP | App, API and MCP off | No app, with the API or MCP | No app, API and MCP off |
| --- | --- | --- | --- | --- |
| `/` | To `/studio` | To `/studio` | An operator to `/operator`, anyone else to `/developers` | To `/operator` |
| `/studio/*` | Served | Served | 404 | 404 |
| `/developers`, `/developers/keys`, `/developers/models/*` | Served | 404 | Served | 404 |
| `/developers/playground`, `/developers/examples` | Served with the API on | 404 | Served with the API on | 404 |
| `/settings/*` | To `/studio/settings/*` | To `/studio/settings/*` | To `/console/account/*` | To `/console/account/*` |
| `/join/[token]` | Served | Served | Served | 404 |
| `/sign-in`, `/auth/*` | Served | Served | Served | Served with the console on |
| `/operator/*`, `/join/operator/*`, `/setup` | Follow `console`, as today | | | |
| `/api/v1/*`, `/api/mcp` | Follow `api`, `mcp` and the phones, as today | | | |

The first, second and fourth columns are what those instances do today. Only the third changes, and it is
every headless instance. Sign-in is now served there with the console off too.

**What the API offers does not change.** With the app off, `/api/v1` and MCP still have conversations, the
library, uploads and characters, because on a headless instance those are the product. A generation started
with a key still lands in the person's library, and they read it back through the API. There is no library
page to browse it on. A page of a developer's past requests is a sensible later addition and is not in this
plan.

**Who can read what signed out (S7).** With the app, unchanged. With no app and sign-up `open`, the
Overview, models, playground and examples are public, so a developer can judge the service before making an
account. With no app and sign-up `invite` or `closed`, every page needs a session and a guest is sent to
sign in. Keys and Settings always need one.

**Settings with no app.** The same pages, with the parts about the app left out. General keeps Appearance
and drops Composer, Generating and Adult content. Privacy keeps the rows that are true of an API call and
drops the ones about chat. Devices is shown only where the phones are on, as today. Profile, Plan and
credits, Usage and Workspace are unchanged.

**How it is guarded.** `surfacePathServed` learns the three groups and stays the one place that decides
what is served. `checkAccess` is told whether guests may look around, which is the one new input to the
role guard. The proxy already calls both for every page. The `(app)` layout calls them too with the path
the proxy passes down, in place of its test of `surfaces.app`, so a page is still never protected by the
proxy alone. The layout stops asking for recent conversations when the app is off.

## 5. Sign-in, landing and the shell

**After sign-in.** A sign-in that began on a page goes back to that page, as today. With nowhere to go and
no app, an operator goes to the console and anyone else to `/developers`. An operator reaches the developer
console from the console's account menu.

**The console's side.** Its account menu has a link back to the app, shown today only when there is one.
With no app that link goes to `/developers` and reads "Developer console". Leaving the team sends the
person to `/developers`, and signs them out only when there is nothing left for them to open.

**The sidebar (S8).** With no app the items are Overview, Keys, Models, Playground, Examples and Usage,
each with its own icon, and the brand mark leads to `/developers`. On a phone's width the tab bar holds
Overview, Keys, Models and Playground, and the rest sit behind the account button with Settings. The
account menu keeps the balance, Plan and credits, Settings and the way to the console for an operator. The
balance rolls its digits as it does now when a playground run spends.

**The Overview.** Signed out it leads with what the service does and two actions. Signed in it is the quick
start it is today, with the person's balance beside it and a link to Usage. The balance is
`getCreditBalance`, which is already live. A usage figure on the Overview waits for the usage work, so this
plan reads `getUsage` nowhere new.

**Sign-in at the bundle's own provider.** The Keycloak page's "look around" link is given an address by
`setup` (`IDENTITY_BROWSE_URL`). It is empty today when the app is off. With no app it becomes
`/developers` where guests may read it (S7), and stays empty otherwise.

Each of these is a design decision to log in `docs/design-proposals.md` when it is built, with screenshots
in dark, light and at mobile width.

## 6. Sign-up and accounts

**Provisioning needs no change.** The callback gives every admitted person a builder account, an
allocation and their kept engine key before it looks at where to send them. A key made in the developer
console then spends that allocation, exactly as with the app.

**The three modes with no app.**

| Mode | Who gets in | What the sign-in page says |
| --- | --- | --- |
| `closed` | The team and people who already have an account. | "This instance isn’t taking new accounts." |
| `invite` | The same, and anyone who opens a link while it has room (S10). | "This instance is invitation only. Open the link you were sent to join." |
| `open` | Anyone. A first sign-in makes the account and gives it what New accounts is set to. | "New here? Signing in for the first time creates your account." |

**Inviting people (S10).** On the console's Users page, "Invite people" makes a link. The operator gives it
a name for their own reference ("December beta"), how many people it admits (1 to 500, 1 by default) and
when it runs out (seven days by default, or a date up to 90 days off). Opening the link shows who runs the
service and a button to sign in. A sign-in that began there is admitted in `invite` and `closed` alike, and
the person gets an ordinary account with no place on the team and whatever New accounts gives. Once they
have an account they sign in without the link, as anyone does.

- A link counts a person once, when their account is made. Someone who already has an account and opens it
  is signed in and not counted.
- The Users page lists each link with its name, how many have joined out of how many, when it runs out, and
  the people who joined through it. Their names are read from sign-in when the page is shown.
- Withdrawing a link stops it at once. People who already joined keep their accounts. Removing a tester is
  suspending or deleting them, as today.
- Ending a beta is switching sign-up to `open` on the Settings page. Links still waiting then do nothing
  extra and can be withdrawn.
- Owners and Members can make and withdraw a link. A Viewer reads.

It adds `listPersonInvitations`, `createPersonInvitation` and `revokePersonInvitation` to the operator
client, the matching operator operations, a table beside `operator_invitations` and one beside it that
records which link each person came through, by their id only. `docs/ui-actions.md` and
`docs/data-sources.md` get the rows. No name or email is stored, in line with where names and emails live.
An allow list of email addresses is left out for that reason, and so is a waiting list.

**Suspending and deleting** work as they do now. Suspending holds a person's keys and deleting removes
them (A5, A6).

## 7. S12 in full. What an operator's own backend will meet

A headless instance with sign-up closed is used by one backend holding one key, made by someone on the team.
That key is a person's, with a person's limits.

- It spends that person's allocation. The operator tops it up from the console's Users page like any
  account.
- Four jobs in flight at once (G9) and 120 requests a minute (A8). Both were sized for one person at a
  screen. A backend serving many end users will reach the first quickly.
- It dies with the person. Removing them from the team leaves the key working, since it is their account's
  and not their role's. Deleting or suspending their account stops the backend.
- Every job is recorded as that one person's, so the operator's own customers are not told apart.

None of this is new. It is how a key has worked since 4 December, and it is enough to make headless work
where today it cannot generate at all. The README and the runbook say it in a few lines so nobody finds out
in production. Raising the limits for one account, or a key that belongs to the instance, is a plan of its
own and is not started here.

On such an instance the console's Pricing and Billing pages have little to say, because the operator's
money is made in their own product. Hiding or reframing them there is also its own piece of work.

## 8. The CLI and the runbook

**Presets.** Unchanged.

**`./livepeer setup`.** `--sign-up open|invite|closed` writes `auth.signUp`, on a new config or an existing
one. Without the flag a new config takes its preset's value and an existing one is left alone. The JSON
output gains `sign_up`.

**`./livepeer doctor`.**
- "developer console" says whether it is served and who can reach it, from the API and MCP switches and
  sign-up.
- A warning when sign-up is `open` and New accounts gives credit, so the operator has seen that anyone who
  signs in is given some.

**`docs/agent-runbook.md`.** Step A4 starts with two questions for the person, before `setup` runs.

> Ask whether their users get an app to make things in. Yes is `--preset full`. No is `--preset headless`,
> which serves the API and a developer console where people make keys.
>
> For headless, ask who should be able to sign in. Only their own team is `--sign-up closed`, for an API
> their own app calls. People they invite is `--sign-up invite`. Anyone is `--sign-up open`, for an API they
> offer to developers. All of this can be changed later in the console.

Step A5 already asks whether to close sign-up. It gains a line on what New accounts gives when sign-up is
open.

**Other docs.** The README's preset table, its opening lines and the note from section 7.
`docs/architecture.md` (the presets line and the `setup` line), `docs/route-map.md` (what each route
follows) and `deploy/README.md`. `docs/brief.md` says headless is the API and MCP with no user app. It is
the owner's document, so I would add one dated line under that sentence, that headless keeps a developer
console so a key can be made, and change nothing else.

**CI.** The one-command install keeps its two presets. A CLI test covers `--sign-up`.

## 9. Copy

No category labels. The product generates, edits and understands video.

| Where | Words |
| --- | --- |
| Console, Settings, "User app", when switching it off | Added to what it says now. "The developer console stays while the API or the MCP server is on." |
| API and MCP switches, when the last of the two goes off | Added to what each says now. "The developer console goes with it, so nobody can make or revoke a key." |
| Overview, signed out, no app | Title "Build with {name}". "Generate, edit and understand video from your own code, or connect an agent to do it." Buttons "Sign in" and "Browse models". |
| Overview, signed in, the first step | "Make a key" and "A key acts as you. It spends your credits." |
| Overview, the balance | "{n} credits" and a link, "See what you’ve used". |
| Sign-in, the foot, no app, guests may read | "Or read the docs without an account." in place of "Or look around without an account." |
| Sign-in, the foot, no app, private | No such line. |
| A model that runs as a session, no app | "This capability runs as a live session. It can’t be run as a single request. Examples shows how to open one." |
| Console, account menu, no app | "Developer console" |
| `doctor`, developer console, team only | "developer console  on, for the team (sign-up is closed)" |
| `doctor`, developer console, invited | "developer console  on, for the team and people they invite (sign-up is invite)" |
| `doctor`, developer console, public | "developer console  on, for anyone who signs in (sign-up is open)" |
| `doctor`, developer console, none | "developer console  off, because the API and the MCP server are both off" |
| `doctor`, the warning | "sign-up is open and a new account is given credit, so anyone who signs in can spend it" |
| Users, the button (S10) | "Invite people" |
| The sheet's fields (S10) | "Name", with the hint "Only you see this." Then "How many people" and "Runs out". Button "Make link". |
| A link in the list (S10) | "December beta", "12 of 50 joined" and "Runs out 19 December". |
| The invitation page (S10) | "{name} has invited you to make an account." Button "Sign in to join". |
| An invitation that is full (S10) | "This invitation is full. Ask whoever sent it for a new one." |
| An invitation that ran out or was withdrawn (S10) | "This invitation no longer works. Ask whoever sent it for a new one." |

Every sentence in the developer pages that points at the studio or the library page is checked in the slice
that builds the shell, and given a second wording where there is no app.

## 10. Usage and credits, and the order with the usage work

- No page moves and none is re-homed. Usage stays `/settings/usage`. Plan and credits stays
  `/settings/plan`. This plan changes who is served them (section 4) and adds links to them.
- Both pages go through `getUsage`, `getAccount` and `getCreditBalance` as they do now. Usage shows sample
  data until the usage work lands and real data after, with no change here.
- The usage plan (`docs/usage.md` on the branch `docs/usage-plan`) changes the shape `getUsage` answers
  with. This plan reads `getUsage` nowhere new, so the two can merge in either order.
- The files both pieces might touch are `packages/user-app/src/settings/settings-layout.tsx`, where this
  plan leaves the tabs alone, and `usage.tsx`, which this plan does not open. `general.tsx` loses three
  sections with no app. The preferences work that last changed it is merged.

## 11. Tests, and what can be checked without spending

**`packages/config`.** Nothing changes, so its tests stand. One is added that `headless` still ships with
sign-up `closed`, since the plan now leans on it.

**`apps/web/lib`.**
- `surfacePathServed` over the table in section 4, one case a cell. Sign-in is served with no app and no
  console while the API is on.
- Where `/` leads, for an operator, another person and a guest, in each column.
- `checkAccess` with no app. Guests read the developer pages while sign-up is open and are sent to sign in
  otherwise. With the app its answers are the ones it gives today.
- `get_instance` answers exactly as before, so the phones' generated clients do not change.

**The main flow, as route tests on a headless config.**
- Sign-up closed. A guest at `/` and at `/developers` is sent to sign in. An operator lands on the console
  and can open `/developers/keys`. A stranger who signs in is refused as today.
- Sign-up open. A guest reads `/developers` and is sent to sign in at `/developers/keys`. A signed-in person
  who is not an operator gets `/developers/keys` and `/settings/usage`, and a 404 at `/studio`,
  `/studio/library` and `/operator`.

**`packages/cli`.** `--sign-up` on a new and an existing config, and a wrong value refused.
`IDENTITY_BROWSE_URL` in each case. `doctor`'s new lines.

**Inviting people (S10).** The store over memory and Postgres. Admission in each sign-up mode with and
without a link. A full, run-out or withdrawn link refused. The cap held when two people finish sign-in at
the same moment. Someone with an account not counted. The role check on the action. By hand on a mock-only
instance, a link with a cap of two used by three test people.

**By hand, unpaid.** A mock-only instance on a scratch `INSTANCE_CONFIG_JSON` and `DATA_DIR`, as `full`, as
headless closed and as headless open. Screenshots of the Overview signed out and signed in, Keys, Models,
Playground, Usage, Plan and credits, sign-in, and the console's Users and Settings pages, in dark, light
and at mobile width, into `docs/screenshots/` and reviewed against `docs/design-brief.md`. `./livepeer
setup --preset headless --sign-up open --mock-only` and `doctor` from a clean checkout.

**Not needed.** No paid job, and no change to the Railway instance's config.

## 12. Slices

Each is one commit and one pull request. Merging any of them deploys to the live instance, so each waits for
the owner's go-ahead before it is opened and again before it is merged. The live instance is `full`, so
nothing a person sees there changes. Operators see the new button on Users after slice 1.

1. **`feat(console): invite people to make an account`** (S10). The two tables and the store, the three
   operator functions and operations, admission at the callback, the Users page's button, sheet and list,
   the invitation page, screenshots and the docs. It stands alone, so it goes first and is useful on the
   live instance as soon as it merges.
2. **`feat(web): serve the developer console without the user app`**. `surfacePathServed` and where `/`
   leads, the guard in the proxy and the `(app)` layout, guests on a private instance (S7), landing after
   sign-in, and their tests. A headless instance now has working developer pages behind the old shell.
3. **`feat(web): give an instance without the user app its own shell`**. The sidebar and tab bar, the
   Overview signed out and signed in, sign-in's foot, Settings without the app's parts, the console's link
   back and what leaving the team does, the copy in section 9, screenshots, and the entries in
   `docs/design-proposals.md`, `docs/route-map.md` and `docs/ui-actions.md`. Opened straight after slice 2,
   so headless is not left long with a one-item sidebar.
4. **`feat(cli): let setup say who may sign in`**. `--sign-up`, `IDENTITY_BROWSE_URL`, `doctor`'s developer
   console line and warning, and the README, `docs/architecture.md`, `docs/agent-runbook.md`,
   `deploy/README.md` and the line in `docs/brief.md`.

## 13. What this does not do

- Any change to the config schema, the presets or `get_instance` (section 3).
- A switch to hide the developer console while the API is on.
- A third preset.
- Move or rebuild Usage or Plan and credits (section 10).
- A key that belongs to the instance, higher limits for a backend's account, or a console trimmed for an
  operator who sells nothing here (section 7).
- A page of a developer's past requests or outputs.
- Keys made by the operator for someone else (S11), keys on phones, or key operations in `/api/v1`.
- A developer console on the phones.
- An allow list of email addresses, or a waiting list.
- A marketing or pricing page in front of the Overview.
- Anything for the engine maintainer. Nothing here waits on the engine, so `docs/engine-requests.md` is
  unchanged.

## Built so far

### Slice 1, inviting people (5 December 2026, branch `feat/invite-people`, merged)

What it is. An operator presses "Invite people" on the console's Users page, names a link, says how many
people it admits (1 to 500) and the day it runs out (seven days unless changed, 90 at most), and gets a link
that is shown once. A new person who opens it and signs in gets an ordinary account while sign-up is by
invitation or closed, until the link is full. Owners and members can make and withdraw links, viewers can
only read the list. Each make and withdraw is in the audit log.

Where it lives. The service and its store interface are `packages/api-client/src/person-invitations.ts`,
the Postgres store `apps/web/lib/invitations/postgres.ts`, the tables `person_invitations` and
`person_invitation_joins` (migration `0019_person_invitations`). The operator client gained
`listPersonInvitations`, `createPersonInvitation` and `revokePersonInvitation`, and `/api/v1` the three
operations of the same names under `/operator/invitations`. The page is `/invite/[token]`. Admission is in
`apps/web/lib/auth/sign-up.ts`.

Three things differ from what section 9 said, each small.

- Someone who came through a link is let in from then on by the instance's own record of it, without
  asking the payment provider whether it has heard of them. The plan relied on the provider. On mock data
  the provider never learns of a new person, and on real data there is a moment between the first sign-in
  and the account being provisioned, so in both the person could have been turned away on their second
  visit.
- A new role action, `invite_people`, which members have. The plan said "owners and members" without
  naming one.
- The list keeps a link for 30 days after it ends, then drops it, so the page doesn't grow for ever.

Checked.

- Tests for the service, the store over Postgres and memory under one contract (including twelve people
  asking for three places at once, and one person asking four times at once), sign-in in each mode with and
  without a link, the three operations with each role, the routes and the guard. The whole suite, typecheck
  and lint pass.
- By hand on a mock instance with sign-up by invitation: a link for two people let the first two test
  people in and turned the third away, with "2 of 2 joined" and both of them on the list. Someone with no
  link was turned away. One who had joined signed in again without the link, and again after the link was
  withdrawn. The page says the link is full, and that a withdrawn or made-up link no longer works.
- Screens in dark, light and at phone width are in `docs/screenshots/` (`operator-invite-people-*`,
  `invite-*`), reviewed against `docs/design-brief.md`. Decisions 194 to 197 in `docs/design-proposals.md`.

Not checked.

- Against the live instance, Keycloak or PymtHouse. Nothing here has been deployed.
- Two people taking the last place at the same moment on a real Postgres server. The tests run on the
  Postgres built into the test process, which answers one request at a time. The place is taken by one
  conditional `UPDATE`, which is the same statement either way.
- The names of people who joined. The mock provider doesn't learn of new people, so the who-joined sheet
  showed their ids. On a real instance the names come from sign-in, as they do for the rest of the page.

Nothing changed on the phones. The three operations aren't marked for them, so the generated clients are
the same.

### Slice 2, the developer console without the user app (5 December 2026, branch `feat/developer-console-without-app`, merged)

What it is. `surfacePathServed` knows the three groups of section 4, so `/developers/*` follows the API
and MCP switches and `/settings/*` and a workspace's invitation follow either group. With no app, `/`
sends an operator to the console and anyone else to the developer console. The role guard takes one new
input, whether guests may look around, which is false with no app unless sign-up is open. The proxy and the
`(app)` layout both apply the two checks. The layout no longer asks for conversations when there is no app.
The old shell is still there, showing one Developers item. Slice 3 replaces it.

Checked.

- `surfacePathServed` over the table in section 4, one case a cell. Where `/` leads for an operator,
  another person and a guest. The guard with and without guests.
- A route test through the proxy and the sign-in routes on a headless config (`apps/web/proxy.test.ts`),
  with sign-up closed and open, plus an instance with the app, which answers as before.
- By hand on a headless mock instance. Closed: a guest is sent to sign in everywhere, the operator lands on
  the console and can open Keys, someone with an account lands on the developer console, a stranger is
  turned away. Open: a guest reads the Overview, models, playground and examples and is asked to sign in at
  Keys and Settings, and a new person lands on the developer console.

Not checked. The live instance, which has the app and so sees no change.

### Slice 3, the shell for an instance without the user app (5 December 2026, branch `feat/developer-console-shell`, merged)

What it is. With no app the sidebar lists the developer console's pages and Usage, the tabs are dropped,
and each page has its own title. The Overview greets a guest and shows a signed-in person their balance.
Settings, Privacy, the models pages, sign-in's foot, the console's account menu, leaving the team and the
Settings page's turn-off review all say what is true without the app. The copy is section 9's. Decisions
198 to 203 in `docs/design-proposals.md`.

How it is built. The shell tells its pages whether there is an app through one context
(`useAppAvailable`), so no page takes a new prop for it. Server components are passed it directly.

Two things differ from the plan.

- Each standalone page has one line under its title. Section 9 gave words for the Overview only. The four
  others are short and plain, and are in `developers-layout.tsx`.
- The Devices tab in Settings was left alone in this slice. Section 4 said it is shown only where the phones
  are on "as today", but it was always shown. The tidy-up below does it.

Checked.

- Tests for the sidebar's items in each shape, which item a page belongs to, the privacy wording with and
  without the app, and where leaving the team leads. The whole suite, typecheck and lint pass.
- By hand on a headless mock instance, sign-up open, as a guest, as a person and as the operator, in dark,
  light and at phone width. Screenshots are in `docs/screenshots/` (`developer-console-*`,
  `operator-account-menu-developer-console-dark.jpg`, `operator-settings-turn-off-api-mcp-dark.jpg`).
- An instance with the app was opened too, and its sidebar, Developers tabs and Settings are as before.

Not checked.

- The sentence in the turn-off review has no unit test, because the console package has no test runner. It
  was read on screen with the API and the MCP server both switched off.
- Leaving the team by hand. The redirect is covered by a unit test of where it leads.
- The live instance, which has the app.

### Slice 4, the setup flag and the docs (5 December 2026, branch `feat/setup-sign-up`, merged)

What it is. `./livepeer setup --sign-up open|invite|closed` writes `auth.signUp` on a new config or an
existing one, says `sign_up` in its JSON output and refuses any other value before writing anything.
`doctor` has a "developer console" row in section 9's words, and a "new accounts" row marked `warn` when
sign-up is open and a new account is given credit. The warning never fails the checks, since an open
instance that gives credit is a choice and not a fault. The bundle's own sign-in page links to
`/developers` on an instance with no app while sign-up is open, and to nothing while it is not.

Three things differ from the plan.

- `/api/health` now says `sign_up`. The console's Settings page is saved over the config file, so the file
  alone can be out of date. `doctor` asks the running app first, and when the two disagree it says which
  is in force. With the app down it reads the file.
- `setup --sign-up` on an instance whose Settings page has been saved changes the file and not what is in
  force. `doctor` says so, and the runbook tells the agent to change it in the console then.
- The Keycloak page's link reads "read the docs without an account" when it leads to `/developers`, to
  match the app's own sign-in page. The plan gave it an address only.

Left for the tidy-up below. The Railway deploy (`.railway/railway.ts`) always pointed that link at the app.

Checked.

- CLI tests for the flag on a new and an existing config, with `--identity`, a wrong value, and the link's
  address in each case. A config test that `headless` ships closed and `full` open. The whole suite and
  typecheck pass.
- By hand on a headless mock instance. `setup --preset headless --sign-up open --mock-only`, then `doctor`
  with the app down and with it running, then `--sign-up closed` and `doctor` again. Each row read as
  section 9 has it.

Not checked.

- The warning row. It needs an instance that gives new accounts credit, which a mock instance never does.
  The condition is three lines in `doctor` and was read, not run.
- The Keycloak page with the new link, which needs the identity image rebuilt. Its typecheck passes.
- The line `doctor` adds when the Settings page and the file disagree, for the same reason as the first.

### Tidy-up (5 December 2026, branch `fix/developer-console-loose-ends`)

All four slices were merged to `main` on 5 December 2026, in order. Three loose ends were closed after.

- **Devices.** Settings shows the Devices tab only where the instance serves the app on phones
  (`surfaces.mobile`), and `/settings/devices` is not found otherwise. This changes an instance with the app
  too. One with phones off loses a tab that could only ever say "No phones signed in".
- **Railway.** `LIVEPEER_IDENTITY_BROWSE` says where the sign-in page sends someone without an account. It
  is `app` unless set, so an apply without it changes nothing. `developers` and `none` are for an instance
  without the user app, open and private. The file never reads the instance's config, so it has to be told.
- **This record.** Each slice above now says it is merged.

Checked. A test of the Settings tabs in each shape, the whole suite and typecheck. The Railway file was read
and not applied, since an apply changes the live instance.

This repo at `85d99c2`. `packages/config/schema/instance.schema.json`, `presets/`, `src/presets.ts`,
`src/load.ts`, `src/config.test.ts`; `apps/web/lib/surfaces.ts`, `developers.ts`, `instance-overrides.ts`,
`auth/guard.ts`, `auth/sign-up.ts`, `public-api/auth.ts`, `public-api/instance.ts`; `apps/web/proxy.ts`;
`apps/web/app/(app)/layout.tsx`, `app/sign-in/page.tsx`, `app/auth/callback/route.ts`;
`packages/user-app/src/shell/`, `src/developers/`, `src/settings/`;
`packages/operator-console/src/views/settings.tsx`; `packages/cli/bin/livepeer.mjs`;
`apps/ios/Livepeer/App/InstanceStore.swift`, `apps/android/.../LivepeerApplication.kt`;
`docs/api-keys.md`, `docs/operator-invitations.md`, `docs/agent-runbook.md`, and `docs/usage.md` on
`docs/usage-plan`.

**15 December 2026.** The section is three pages: Keys (with how to use one), Playground, and Models and
services. Overview is gone and its quick start is under the keys. The examples are gone until live sessions
work. The playground is there with the MCP server alone, without its code. A guest reads `/developers` and is
asked to sign in there to make a key.
