# A developer console without the studio

5 December 2026. A plan for approval. Nothing here is built.

Some operators will not build a consumer product. They want to offer an API to their own users, who sign
in, make a key, read the docs, try a model and watch what they spend. This plan makes that possible, and
fixes a headless instance along the way.

Revised the same day after talking it through with the owner. The first draft added a `developers` switch
and a third preset. This one has neither. Section 3 says why.

Section 2 lists the decisions that are the project owner's. Each has a recommendation. The rest of the
plan assumes the recommendations.

## 1. What is true today

Read on `main` at `85d99c2`. Nothing was run against an engine or the Railway instance for this plan.

### 1.1 The config

- `surfaces` has four required switches (`app`, `console`, `api`, `mcp`) and two optional ones (`mobile`,
  `mobileConsole`). The schema allows no other key.
- Two presets ship. `full` has everything but the phones. `headless` sets `app` off, `signUp` to `closed`
  and `content.characters` off, and keeps `console`, `api` and `mcp`.
- The console's Settings page can switch `app`, `api`, `mcp`, `mobile` and `mobileConsole`. What it saves is
  laid over the deployed config (`apps/web/lib/instance-overrides.ts`).
- `get_instance` reports `surfaces.app`, `console`, `api`, `mcp`, `mobile` and `mobile_console`. Neither
  phone app reads `app`. They read `mobile` and `mobile_console` only.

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
| S1 | What does an operator choose? | Two things. Whether there is a studio, which is one switch. Who may sign in, which is `signUp` and exists already. The developer console is not a third choice. It is where a key comes from, so it is served whenever the API or the MCP server is on. |
| S2 | What is the switch called? | `surfaces.studio`, renamed from `surfaces.app`. It means chat, the studio, characters and the library, which is how the console already describes it. |
| S3 | How do existing instances move? | `app` is still read as an old name for `studio` until the owner says to remove it. `./livepeer setup` renames the key in a file it finds, `doctor` says when the old name is in use, and settings the console saved are read either way. The Railway instance needs one edit to its config, asked for first. Section 3 has the detail. |
| S4 | What does `get_instance` report? | `surfaces.studio` is added. `surfaces.app` stays as a copy of it, because phone builds already released expect the field. Neither phone app acts on either. |
| S5 | Which presets ship? | Two, as now. `full` and `headless`. Headless means what the word means elsewhere, an API with no front end of its own, and it now has a developer console. There is no `developers` preset. |
| S6 | How does an operator say who the API is for? | `./livepeer setup --sign-up open`, `invite` or `closed`. Headless stays `closed` unless asked, so the default is the operator's own API and opening it to their users is a deliberate flag. |
| S7 | Which pages belong to what? | Three groups, in section 4. Studio pages need `studio`. `/developers` needs the API or the MCP server. Settings and a workspace's invitation are the account's, and are served while either group is. No file moves. |
| S8 | Where does a person land with no studio? | An operator lands on the console, as on a headless instance today. Anyone else lands on `/developers`. There is no separate landing page. |
| S9 | Can a stranger read the developer pages of a private instance? | Not with the studio off. There the Overview, models, playground and examples are public only while sign-up is `open`, and need a session otherwise. An instance with a studio is unchanged, since guests already look around all of it by design. |
| S10 | What does the sidebar show with no studio? | The developer console's own pages in place of one Developers item. Overview, Keys, Models, Playground, Examples and Usage. The row of tabs is dropped there. No recent chats and no search. An instance with a studio looks exactly as it does now. |
| S11 | Do Usage and Plan and credits move? | No. They stay at `/settings/usage` and `/settings/plan`, and the sidebar and the Overview link to them. The usage work rebuilds `/settings/usage` in place, so neither piece waits on the other. |
| S12 | How does an operator let in chosen people and nobody else? | A link from the console's Users page that admits new people as ordinary users, which is what `invite` was always meant to do. The operator picks how many people one link admits, so one link with a cap of 50 runs a closed beta and a cap of one invites a single customer. It is the first slice, because it depends on nothing else here and is useful on an instance with a studio today. Until it is built `invite` behaves as `closed`. |
| S13 | Should the console be able to make a key for a person? | No. A key is shown once to whoever makes it, and the console making one would put a credential that acts as a person in an operator's hands, against A7 in `docs/api-keys.md`. Everyone makes their own in the developer console, the team included. |
| S14 | A key belongs to a person. Is that enough for an operator's own backend? | Yes for now, said plainly in the docs. Section 7 lists what such a backend will meet. A key that belongs to the instance and not to a person is its own plan. |
| S15 | Do the MCP server and the phones' switches interact with this? | Barely. An API key already works for `/api/v1` and `/api/mcp`, and the tabs already follow those two switches. The phones are the studio on a phone and have no developer pages, so `mobile` and `mobileConsole` are independent. Keys stay web only, as A7 decided. |
| S16 | What does the console call the switch? | "Studio", in place of "User app". |

## 3. S1 to S6 in full. How the shape was reached

Three shapes were weighed.

| | A. Add `developers` beside `app` | B. `studio` and `developers`, two switches | C. `studio` only (recommended) |
| --- | --- | --- | --- |
| Switches a person sets | Two, and a rule that a missing one follows the other | Two, and a rule that `developers` needs the API | One |
| Existing config files | No edit | Migrated | Migrated |
| A headless instance | Stays unable to run a paid job | Stays unable to run a paid job | Gains a place to make a key |
| The fourth combination, a studio with the API on and no developer pages | Possible | Possible | Not possible. Nobody is expected to want it, and a switch can be added later without breaking anyone |
| Presets | Three | Three, two of which sound alike | Two |

A was the first draft, chosen to avoid a migration. The owner is willing to migrate, which removes its one
advantage. B fell when section 1.3 was checked. Its reason for a second switch was to keep an API with no
pages, and that API cannot generate. C also settled the preset names. `headless` and `developers` would
have been two names for an API without a front end, differing only in who may sign in, and neither name
says that. One preset and a sign-up flag say it directly.

**The config.**

```json
"surfaces": { "studio": true, "console": true, "api": true, "mcp": true, "mobile": false, "mobileConsole": false }
```

**What an operator ends up with.**

| `--preset` | `--sign-up` | What it is |
| --- | --- | --- |
| `full` | `open` (its default) | A studio, with an API for its users |
| `headless` | `closed` (its default) | The operator's own API. The team signs in and makes the key their backend uses |
| `headless` | `invite` | An API for chosen customers, or a closed beta (S12) |
| `headless` | `open` | A public API product |

**The migration.**

- The schema requires `studio` and still allows `app`. The loader copies `app` into `studio` when `studio`
  is absent and then drops `app`, so everything after the loader sees one name. With both present `studio`
  wins.
- `./livepeer setup` renames the key in an existing `instance.config.json` and says so in its output. It
  already edits that file for `--identity`.
- `./livepeer doctor` has a line that passes on the new name and warns on the old one, naming the fix.
- Settings the console saved hold `surfaces.app`. `readSettings` reads either name, and the next save
  writes the new one.
- The Railway instance reads its config from `INSTANCE_CONFIG_JSON`, made from the file at the repo root.
  The file is edited and applied once, with the owner's go-ahead. Until then the old name keeps working.
- `get_instance` reports both names (S4).
- The old name is removed from the schema in a later change of its own, when the owner says so.

## 4. S7 in full. Which path is served when

"404" is the plain not found a switched-off surface answers today.

| Path | Studio, with the API or MCP | Studio, API and MCP off | No studio, with the API or MCP | No studio, API and MCP off |
| --- | --- | --- | --- | --- |
| `/` | Home | Home | An operator to `/operator`, anyone else to `/developers` | To `/operator` |
| `/chat/*`, `/studio/*`, `/characters/*`, `/library` | Served | Served | 404 | 404 |
| `/developers`, `/developers/keys`, `/developers/models/*` | Served | 404 | Served | 404 |
| `/developers/playground`, `/developers/examples` | Served with the API on | 404 | Served with the API on | 404 |
| `/settings/*`, `/join/[token]` | Served | Served | Served | 404 |
| `/sign-in`, `/auth/*` | Served | Served | Served | Served with the console on |
| `/operator/*`, `/join/operator/*`, `/setup` | Follow `console`, as today | | | |
| `/api/v1/*`, `/api/mcp` | Follow `api`, `mcp` and the phones, as today | | | |

The first, second and fourth columns are what those instances do today. Only the third changes, and it is
every headless instance. Sign-in is now served there with the console off too.

**What the API offers does not change.** With the studio off, `/api/v1` and MCP still have conversations,
the library, uploads and characters, because on a headless instance those are the product. A generation
started with a key still lands in the person's library, and they read it back through the API. There is no
library page to browse it on. A page of a developer's past requests is a sensible later addition and is not
in this plan.

**Who can read what signed out (S9).** With a studio, unchanged. With no studio and sign-up `open`, the
Overview, models, playground and examples are public, so a developer can judge the service before making an
account. With no studio and sign-up `invite` or `closed`, every page needs a session and a guest is sent to
sign in. Keys and Settings always need one.

**Settings with no studio.** The same pages, with the parts about the studio left out. General keeps
Appearance and drops Composer, Generating and Adult content. Privacy keeps the rows that are true of an API
call and drops the ones about chat. Devices is shown only where the phones are on, as today. Profile, Plan
and credits, Usage and Workspace are unchanged.

**How it is guarded.** `surfacePathServed` learns the three groups and stays the one place that decides
what is served. `checkAccess` is told whether guests may look around, which is the one new input to the
role guard. The proxy already calls both for every page. The `(app)` layout calls them too with the path
the proxy passes down, in place of its test of `surfaces.app`, so a page is still never protected by the
proxy alone. The layout stops asking for recent conversations when the studio is off.

## 5. Sign-in, landing and the shell

**After sign-in.** A sign-in that began on a page goes back to that page, as today. With nowhere to go and
no studio, an operator goes to the console and anyone else to `/developers`. An operator reaches the
developer console from the console's account menu.

**The console's side.** Its account menu has a link back to the app, shown today only when there is one.
With no studio that link goes to `/developers` and reads "Developer console". Leaving the team sends the
person to `/developers`, and signs them out only when there is nothing left for them to open.

**The sidebar (S10).** With no studio the items are Overview, Keys, Models, Playground, Examples and Usage,
each with its own icon, and the brand mark leads to `/developers`. On a phone's width the tab bar holds
Overview, Keys, Models and Playground, and the rest sit behind the account button with Settings. The
account menu keeps the balance, Plan and credits, Settings and the way to the console for an operator. The
balance rolls its digits as it does now when a playground run spends.

**The Overview.** Signed out it leads with what the service does and two actions. Signed in it is the quick
start it is today, with the person's balance beside it and a link to Usage. The balance is
`getCreditBalance`, which is already live. A usage figure on the Overview waits for the usage work, so this
plan reads `getUsage` nowhere new.

**Sign-in at the bundle's own provider.** The Keycloak page's "look around" link is given an address by
`setup` (`IDENTITY_BROWSE_URL`). It is empty today when the app is off. With no studio it becomes
`/developers` where guests may read it (S9), and stays empty otherwise.

Each of these is a design decision to log in `docs/design-proposals.md` when it is built, with screenshots
in dark, light and at mobile width.

## 6. Sign-up and accounts

**Provisioning needs no change.** The callback gives every admitted person a builder account, an
allocation and their kept engine key before it looks at where to send them. A key made in the developer
console then spends that allocation, exactly as with a studio.

**The three modes with no studio.**

| Mode | Who gets in | What the sign-in page says |
| --- | --- | --- |
| `closed` | The team and people who already have an account. | "This instance isn’t taking new accounts." |
| `invite` | The same, and anyone who opens a link while it has room (S12). | "This instance is invitation only. Open the link you were sent to join." |
| `open` | Anyone. A first sign-in makes the account and gives it what New accounts is set to. | "New here? Signing in for the first time creates your account." |

**Inviting people (S12).** On the console's Users page, "Invite people" makes a link. The operator gives it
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

## 7. S14 in full. What an operator's own backend will meet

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

## 8. The presets, the CLI and the runbook

**Presets.** `full.json` and `headless.json` use `studio` in place of `app`. Nothing else in them changes.
Headless keeps `signUp` at `closed` and characters off.

**`./livepeer setup`.** `--sign-up open|invite|closed` writes `auth.signUp`, on a new config or an existing
one. Without the flag a new config takes its preset's value and an existing one is left alone. An old `app`
key is renamed (section 3). The JSON output gains `sign_up`.

**`./livepeer doctor`.**
- "surfaces" passes on `studio`, and warns on `app` with "rename surfaces.app to surfaces.studio, or run
  setup again".
- "developer console" says whether it is served and who can reach it, from the API and MCP switches and
  sign-up.
- A warning when sign-up is `open` and New accounts gives credit, so the operator has seen that anyone who
  signs in is given some.

**`docs/agent-runbook.md`.** Step A4 starts with two questions for the person, before `setup` runs.

> Ask whether their users get a studio to make things in. Yes is `--preset full`. No is `--preset headless`,
> which serves the API and a developer console where people make keys.
>
> For headless, ask who should be able to sign in. Only their own team is `--sign-up closed`, for an API
> their own app calls. Anyone is `--sign-up open`, for an API they offer to developers. Both can be changed
> later in the console.

Step A5 already asks whether to close sign-up. It gains a line on what New accounts gives when sign-up is
open.

**Other docs.** The README's preset table, its opening lines and the note from section 7.
`docs/architecture.md` (the surfaces line, the presets line, the `setup` line), `docs/route-map.md` (what
each route follows), `docs/mobile/plan.md` and `docs/mobile/dev.instance.config.json` (the new name),
`docs/railway.md` and `deploy/README.md`. `docs/brief.md` says headless is the API and MCP with no user app.
It is the owner's document, so I would add one dated line under that sentence, that headless keeps a
developer console so a key can be made, and change nothing else.

**CI.** The one-command install keeps its two presets. A CLI test covers `--sign-up`.

## 9. Copy

No category labels. The product generates, edits and understands video.

| Where | Words |
| --- | --- |
| Console, Settings, Surfaces, first switch | **Studio.** "Chat, the studio, characters and the library." |
| The same, when switching it off | "Every user loses chat, the studio, characters and the library, including anything they have open. The developer console stays." |
| API and MCP switches, when the last of the two goes off | Added to what each says now. "The developer console goes with it, so nobody can make or revoke a key." |
| Overview, signed out, no studio | Title "Build with {name}". "Generate, edit and understand video from your own code, or connect an agent to do it." Buttons "Sign in" and "Browse models". |
| Overview, signed in, the first step | "Make a key" and "A key acts as you. It spends your credits." |
| Overview, the balance | "{n} credits" and a link, "See what you’ve used". |
| Sign-in, the foot, no studio, guests may read | "Or read the docs without an account." in place of "Or look around without an account." |
| Sign-in, the foot, no studio, private | No such line. |
| A model that runs as a session, no studio | "This capability runs as a live session. It can’t be run as a single request. Examples shows how to open one." |
| Console, account menu, no studio | "Developer console" |
| `doctor`, developer console, team only | "developer console  on, for the team (sign-up is closed)" |
| `doctor`, developer console, public | "developer console  on, for anyone who signs in (sign-up is open)" |
| `doctor`, developer console, none | "developer console  off, because the API and the MCP server are both off" |
| `doctor`, the warning | "sign-up is open and a new account is given credit, so anyone who signs in can spend it" |
| Users, the button (S12) | "Invite people" |
| The sheet's fields (S12) | "Name", with the hint "Only you see this." Then "How many people" and "Runs out". Button "Make link". |
| A link in the list (S12) | "December beta", "12 of 50 joined" and "Runs out 19 December". |
| The invitation page (S12) | "{name} has invited you to make an account." Button "Sign in to join". |
| An invitation that is full (S12) | "This invitation is full. Ask whoever sent it for a new one." |
| An invitation that ran out or was withdrawn (S12) | "This invitation no longer works. Ask whoever sent it for a new one." |

Every sentence in the developer pages that points at the studio or the library page is checked in the slice
that builds the shell, and given a second wording where there is no studio.

## 10. Usage and credits, and the order with the usage work

- No page moves and none is re-homed. Usage stays `/settings/usage`. Plan and credits stays
  `/settings/plan`. This plan changes who is served them (section 4) and adds links to them.
- Both pages go through `getUsage`, `getAccount` and `getCreditBalance` as they do now. Usage shows sample
  data until the usage work lands and real data after, with no change here.
- The usage plan (`docs/usage.md` on the branch `docs/usage-plan`) changes the shape `getUsage` answers
  with. This plan reads `getUsage` nowhere new, so the two can merge in either order.
- The files both pieces might touch are `packages/user-app/src/settings/settings-layout.tsx`, where this
  plan leaves the tabs alone, and `usage.tsx`, which this plan does not open. `general.tsx` loses three
  sections with no studio. The preferences work that last changed it is merged.
- The rename in slice 2 touches many test fixtures across the repo. It should merge when the other
  sessions' branches are quiet, or they rebase over it.

## 11. Tests, and what can be checked without spending

**`packages/config`.**
- The schema takes `studio`. A config with only `app` loads with `studio` set and no `app`. With both,
  `studio` wins. With neither it is refused.
- Both presets are valid, use the new name, and have the surfaces they have today.

**`apps/web/lib`.**
- `surfacePathServed` over the table in section 4, one case a cell. Sign-in is served with no studio and no
  console while the API is on.
- Where `/` leads, for an operator, another person and a guest, in each column.
- `checkAccess` with no studio. Guests read the developer pages while sign-up is open and are sent to sign
  in otherwise. With a studio its answers are the ones it gives today.
- `readSettings` and `withSettings`. A saved `surfaces.app` is read as `studio`, a save writes `studio`,
  and the console still can't be switched off from inside.
- `describeInstance` reports `studio` and `app` with the same value.

**The main flow, as route tests on a headless config.**
- Sign-up closed. A guest at `/` and at `/developers` is sent to sign in. An operator lands on the console
  and can open `/developers/keys`. A stranger who signs in is refused as today.
- Sign-up open. A guest reads `/developers` and is sent to sign in at `/developers/keys`. A signed-in person
  who is not an operator gets `/developers/keys` and `/settings/usage`, and a 404 at `/studio`, `/library`
  and `/operator`.

**`packages/cli`.** `--sign-up` on a new and an existing config, and a wrong value refused. The rename of
an old file, run twice. `IDENTITY_BROWSE_URL` in each case. `doctor`'s new lines.

**The phones.** `corepack pnpm mobile:generate` adds the field to both generated clients. One test each
that an instance description with and without `studio` decodes.

**Inviting people (S12).** The store over memory and Postgres. Admission in each sign-up mode with and
without a link. A full, run-out or withdrawn link refused. The cap held when two people finish sign-in at
the same moment. Someone with an account not counted. The role check on the action. By hand on a mock-only
instance, a link with a cap of two used by three test people.

**By hand, unpaid.** A mock-only instance on a scratch `INSTANCE_CONFIG_JSON` and `DATA_DIR`, as `full`, as
headless closed and as headless open. Screenshots of the Overview signed out and signed in, Keys, Models,
Playground, Usage, Plan and credits, sign-in and the console's Settings page, in dark, light and at mobile
width, into `docs/screenshots/` and reviewed against `docs/design-brief.md`. `./livepeer setup --preset
headless --sign-up open --mock-only` and `doctor` from a clean checkout, and `setup` again over a config
that still says `app`.

**Not needed.** No paid job. The only contact with the Railway instance is the config edit in section 3,
which waits for a yes.

## 12. Slices

Each is one commit and one pull request. Merging any of them deploys to the live instance, so each waits for
the owner's go-ahead before it is opened and again before it is merged. The live instance is `full`, so
nothing a person sees there changes. Operators see the new button on Users and one renamed label on Settings.

1. **`feat(console): invite people to make an account`** (S12). The two tables and the store, the three
   operator functions and operations, admission at the callback, the Users page's button, sheet and list,
   the invitation page, screenshots and the docs. It stands alone, so it goes first and is useful on the
   live instance as soon as it merges.
2. **`refactor(config): rename the app surface to studio`**. The schema and generated types, the loader's
   reading of the old name, both presets, every reader of `surfaces.app`, `readSettings` and `withSettings`,
   `get_instance` with both names and the regenerated phone clients, `setup`'s rename, `doctor`'s line, the
   console's "Studio" label, test fixtures and the docs that name the key. No behaviour changes. After it
   merges, the Railway config is edited once with a go-ahead.
3. **`feat(web): serve the developer console without the studio`**. `surfacePathServed` and where `/`
   leads, the guard in the proxy and the `(app)` layout, guests on a private instance (S9), landing after
   sign-in, and their tests. A headless instance now has working developer pages behind the old shell.
4. **`feat(web): give an instance without a studio its own shell`**. The sidebar and tab bar, the Overview
   signed out and signed in, sign-in's foot, Settings without the studio's parts, the console's link back
   and what leaving the team does, the copy in section 9, screenshots, and the entries in
   `docs/design-proposals.md`, `docs/route-map.md` and `docs/ui-actions.md`. Opened straight after slice 3,
   so headless is not left long with a one-item sidebar.
5. **`feat(cli): let setup say who may sign in`**. `--sign-up`, `IDENTITY_BROWSE_URL`, `doctor`'s developer
   console line and warning, and the README, `docs/architecture.md`, `docs/agent-runbook.md`,
   `deploy/README.md` and the line in `docs/brief.md`.

## 13. What this does not do

- A switch to hide the developer console while the API is on (section 3).
- A third preset.
- Move or rebuild Usage or Plan and credits (section 10).
- A key that belongs to the instance, or higher limits for a backend's account (section 7).
- A page of a developer's past requests or outputs.
- Keys made by the operator for someone else (S13), keys on phones, or key operations in `/api/v1`.
- A developer console on the phones.
- A marketing or pricing page in front of the Overview.
- Anything for the engine maintainer. Nothing here waits on the engine, so `docs/engine-requests.md` is
  unchanged.

## Sources

This repo at `85d99c2`. `packages/config/schema/instance.schema.json`, `presets/`, `src/presets.ts`,
`src/load.ts`, `src/validate.ts`, `src/config.test.ts`; `apps/web/lib/surfaces.ts`, `developers.ts`,
`instance-overrides.ts`, `auth/guard.ts`, `auth/sign-up.ts`, `public-api/auth.ts`, `public-api/instance.ts`;
`apps/web/proxy.ts`; `apps/web/app/(app)/layout.tsx`, `app/sign-in/page.tsx`, `app/auth/callback/route.ts`;
`packages/user-app/src/shell/`, `src/developers/`, `src/settings/`;
`packages/operator-console/src/views/settings.tsx`; `packages/cli/bin/livepeer.mjs`;
`apps/ios/Livepeer/App/InstanceStore.swift`, `apps/android/.../LivepeerApplication.kt`;
`docs/api-keys.md`, `docs/operator-invitations.md`, `docs/agent-runbook.md`, `docs/railway.md`, and
`docs/usage.md` on `docs/usage-plan`.
