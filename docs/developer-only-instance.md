# An instance with a developer console and no studio

5 December 2026. A plan for approval. Nothing here is built.

Some operators will not build a consumer product. They want to offer an API to their own users, who sign
in, make a key, read the docs, try a model and watch what they spend. This plan adds that shape of
instance beside the two that exist.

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
  laid over the deployed config (`apps/web/lib/instance-overrides.ts`). A saved field that is missing takes
  the deployed config's value.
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

### 1.3 What a headless instance is today

- The API and MCP server work. The only web pages are sign-in and the console.
- A person who is not an operator can finish sign-in if sign-up admits them. They are given a builder
  account and an engine key, because the callback provisions one whatever the surfaces are. Then they land
  on `/`, are sent to `/operator`, and get a 404. There is no page where they can make a key.
- The console's Keys page lists and revokes the keys people made. It cannot make one.
- So headless means the operator's own API, reached with `OPERATOR_API_TOKEN` or a key made elsewhere. It
  is not an API product for the operator's users.

### 1.4 Sign-up

- `open` admits anyone. `closed` and `invite` admit operators, people the payment provider has seen before,
  and someone holding an invitation to the team. `invite` admits nobody else yet
  (`apps/web/lib/auth/sign-up.ts`). There is no way to invite a person who is not joining the team.
- What a new account is given comes from the console's New accounts row.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| S1 | What is the config shape? | Keep `surfaces.app` as it is and add one optional switch, `surfaces.developers`. `app` goes on meaning chat, the studio, characters and the library, which is how the console already describes it. `developers` is the developer console. Section 3 compares this with renaming `app` to `studio`. |
| S2 | How do existing instances keep working with no hand edit? | Where `developers` is absent it follows `app`. A `full` instance has both, a `headless` one has neither, and that is what each has today. The same rule holds for settings the console saved before this change, so an operator who switched the user app off in the console does not gain a developer console by upgrading. |
| S3 | Does the developer console need the API? | Yes. It is served when `developers` is on and at least one of `api` and `mcp` is on, which is the rule the section follows today. `doctor` and the console say so when `developers` is on with both off. |
| S4 | What does `get_instance` report? | `surfaces.developers` is added, as the answer after S2 and S3 are applied. `surfaces.app` stays, with its meaning unchanged. Nothing on the phones changes. |
| S5 | Which pages belong to which switch? | Three groups, in section 4. Studio pages need `app`. `/developers` needs `developers`. Settings (profile, plan and credits, usage, devices, workspace) and a workspace's invitation are the account's, and are served while either is on. No file moves. |
| S6 | Where does a person land with no studio, and is there a home page? | `/` goes to `/developers`, and so does a finished sign-in with nowhere else to go. The Overview is the front door, readable signed out as it is today. No separate landing page. |
| S7 | What does the sidebar show with no studio? | The developer console's own pages in place of one Developers item. Overview, Keys, Models, Playground, Examples and Usage. The row of tabs is dropped there since the sidebar now says the same thing. No recent chats and no search. The account menu keeps the balance, Plan and credits, Settings and the way to the console for an operator. An instance with both switches on looks exactly as it does now. |
| S8 | Do Usage and Plan and credits move? | No. They stay at `/settings/usage` and `/settings/plan`, and the sidebar and the Overview link to them. The usage work rebuilds `/settings/usage` in place, so neither piece waits on the other. Section 9 has the detail. |
| S9 | Which sign-up mode does the new preset ship with? | `open`, like `full`. A preset starts on the test sign-in and sample data, so nothing is exposed until the operator connects real sign-in, and the runbook already asks at that step whether to close sign-up. What a new account is given stays the console's New accounts setting. |
| S10 | How does an operator let in chosen people and nobody else? | A link from the console's Users page that admits one new person, which is what `invite` was always meant to do. It is the last slice, built on the team's invitation code, and it works on a `full` instance too. Until it is built `invite` behaves as `closed`, as today. I recommend building it, because without it a developer-only instance is either open to anyone or closed to everyone but the team. It is the one part of this plan that adds functions to the API client. |
| S11 | Should the console be able to make a key for a person? | No. A key is shown once to whoever makes it, and the console making one would put a credential that acts as a person in an operator's hands. That reverses A7 in `docs/api-keys.md`. The person makes their own in the developer console. An operator who wants a key for their own backend signs in and makes one there too. |
| S12 | What is the preset called? | `developers`, the same word as the switch, the section and the sidebar. `./livepeer setup --preset developers`. The presets are then `full`, `developers` and `headless`. |
| S13 | Do the MCP server and the phones' switches interact with this? | Barely. An API key already works for both `/api/v1` and `/api/mcp`, and the tabs already follow those two switches. The phones are the studio on a phone and have no developer pages, so `mobile` and `mobileConsole` are independent and stay off in the new preset. Keys stay web only, as A7 decided. |
| S14 | What does the console call the two switches? | "Studio" for `app`, in place of "User app", and "Developer console" for `developers`. The developer console is also for users, so "User app" would now name half of what users get. |
| S15 | Should `headless` change? | No. It stays the operator's own API with no pages for anyone else. An operator who wants keys for themselves on a headless instance can switch the developer console on and leave sign-up closed. |

## 3. S1 in full. Two config shapes

**Option A, rename.** `surfaces.app` becomes `surfaces.studio`, and `surfaces.developers` is added. `app` is
read for a while as an old name for both.

**Option B, add one switch.** `surfaces.app` stays. `surfaces.developers` is added and follows `app` when
it is absent.

| | A. Rename to `studio` | B. Add `developers` (recommended) |
| --- | --- | --- |
| Existing config files | Valid only while the old name is still read. Every file is eventually edited by hand or by a migration in `setup`. | Valid for good. No edit. |
| `INSTANCE_CONFIG_JSON` on Railway | Has to be rewritten on the live instance. | Untouched. |
| Settings the console saved | A saved `surfaces.app` has to be read as two fields. | A saved document with no `developers` follows its own `app`. |
| `get_instance` | `surfaces.app` has to stay anyway, because phone builds already released decode it. So the old name lives on in the API whatever the config says. | `app` stays and one field is added. |
| The name | `studio` is clearer than `app`. It is also the name of one page inside it, beside chat, characters and the library. | `app` is vague. The console's label says what it means (S14). |
| Code that reads `surfaces.app` | About twenty places change name. | The same places change only where the meaning changes, which is the route guard, the shell and four links. |
| `IDENTITY_BROWSE_URL`, the mobile plan, the deploy docs | All rewritten. | A line each. |

B is recommended. The rename buys a better word in one file and costs a migration of every config, the live
one included, with the old word still in the API. If the name matters later it can be changed by itself,
and nothing in this plan makes that harder.

**How the rule is applied.** One function in `packages/config` answers what an instance serves, and
`validateConfig` fills `developers` from `app` when it is absent, so everything after the loader sees a
boolean. `readSettings` applies the same rule to a saved document before it falls back to the deployed
config. The order matters. A saved `app: false` with no `developers` means off, even over a deployed config
that has both on.

**The four combinations.**

| `app` | `developers` | What it is |
| --- | --- | --- |
| on | on | `full`, as today |
| off | off | `headless`, as today |
| off | on | The new shape, the `developers` preset |
| on | off | A studio with no developer pages for its users. New, and free. Keys people already made keep working, since the API switch is separate. They can't be managed by the person until the switch is back on, and the console can still revoke them. |

## 4. S5 in full. Which path is served when

The console is on in every column. "404" is the plain not found a switched-off surface answers today.

| Path | Studio and developers | Studio only | Developers only | Neither |
| --- | --- | --- | --- | --- |
| `/` | Home | Home | To `/developers` | To `/operator` |
| `/chat/*`, `/studio/*`, `/characters/*`, `/library` | Served | Served | 404 | 404 |
| `/developers`, `/developers/keys`, `/developers/models/*` | Served | 404 | Served | 404 |
| `/developers/playground`, `/developers/examples` | Served with the API on | 404 | Served with the API on | 404 |
| `/settings`, `/settings/general`, `/settings/privacy`, `/settings/plan`, `/settings/usage`, `/settings/devices`, `/settings/workspace` | Served | Served | Served | 404 |
| `/join/[token]` (a workspace's invitation) | Served | Served | Served | 404 |
| `/sign-in`, `/auth/*` | Served | Served | Served | Served, for the console |
| `/operator/*`, `/join/operator/*`, `/setup` | Follow `console`, as today | | | |
| `/api/v1/*`, `/api/mcp` | Follow `api`, `mcp` and the phones, as today | | | |

With the console off as well, "Neither" serves only the API and the health check, as today. With the
console off and developers on, sign-in is still served, which is new.

**What the API offers does not change.** With the studio off, `/api/v1` and MCP still have conversations,
the library, uploads and characters, because on this shape of instance those are the product. A generation
started with a key still lands in the person's library, and they read it back through the API. There is no
library page to browse it on. A page of past requests for a developer is a sensible later addition and is
not in this plan.

**Who can read what signed out.** Unchanged. The Overview, the models, the playground and the examples are
public, so a developer can judge the service before making an account. Keys and Settings need a session.

**Settings with no studio.** The same pages, with the parts about the studio left out. General keeps
Appearance and drops Composer, Generating and Adult content. Privacy keeps the rows that are true of an API
call and drops the ones about chat. Devices is shown only where the phones are on, as today. Profile, Plan
and credits, Usage and Workspace are unchanged.

**How it is guarded.** `surfacePathServed` learns the three groups and stays the one place that decides.
The proxy already calls it for every page. The `(app)` layout calls it too with the path the proxy passes
down, in place of its test of `surfaces.app`, so a page is still never protected by the proxy alone. The
layout stops asking for recent conversations when the studio is off.

## 5. Sign-in, landing and the shell

**After sign-in.** `homePath` answers `/` with the studio on, `/developers` with only the developer console,
and `/operator` with only the console. A sign-in that began on a page goes back to that page, as today. An
operator on a developer-only instance lands on `/developers` like anyone else and opens the console from the
account menu, the way they do on a `full` instance.

**The console's side.** Its account menu has a link back to the app. On a developer-only instance that link
goes to `/developers` and reads "Developer console". Leaving the team sends the person to `homePath`, and
signs them out only when there is nothing left for them to open.

**The sidebar.** With no studio the items are Overview, Keys, Models, Playground, Examples and Usage, each
with its own icon, and the brand mark leads to `/developers`. On a phone's width the tab bar holds
Overview, Keys, Models and Playground, and the rest sit behind the account button with Settings. The
balance in the account menu rolls its digits as it does now when a playground run spends.

**The Overview.** Signed out it leads with what the service does and two actions. Signed in it is the
quick start it is today, with the person's balance beside it and a link to Usage. The balance is
`getCreditBalance`, which is already live. A usage figure on the Overview waits for the usage work, so this
plan reads `getUsage` nowhere new.

**Sign-in at the bundle's own provider.** The Keycloak page's "look around" link is given an address by
`setup` (`IDENTITY_BROWSE_URL`). It is empty today when the app is off. With developers on it becomes
`/developers`.

Each of these is a design decision to log in `docs/design-proposals.md` when it is built, with screenshots
in dark, light and at mobile width.

## 6. Sign-up and accounts

**Provisioning needs no change.** The callback gives every admitted person a builder account, an
allocation and their kept engine key before it looks at where to send them. A key made in the developer
console then spends that allocation, exactly as on a `full` instance.

**The three modes on a developer-only instance.**

| Mode | Who gets in | What the sign-in page says |
| --- | --- | --- |
| `open` | Anyone. A first sign-in makes the account and gives it what New accounts is set to. | "New here? Signing in for the first time creates your account." |
| `invite` | The team, people who already have an account, and after S10 anyone who opens a link made for them. | "This instance is invitation only. Open the link you were sent to join." |
| `closed` | The team and people who already have an account. | "This instance isn’t taking new accounts." |

**Inviting a person (S10).** On the console's Users page, "Invite a person" makes a link, good for seven
days and one use, the way a team invitation is. Opening it shows who runs the service and a button to sign
in. A sign-in that began there is admitted in `invite` and `closed` alike, and the person gets an ordinary
account with no place on the team. Owners and Members can make and withdraw one. A Viewer reads. It adds
`listPersonInvitations`, `createPersonInvitation` and `revokePersonInvitation` to the operator client, the
matching operator operations, a table beside `operator_invitations`, and rows in `docs/ui-actions.md` and
`docs/data-sources.md`. No name or email is stored, in line with where names and emails live.

**Suspending and deleting** work as they do now. Suspending holds a person's keys and deleting removes
them (A5, A6).

## 7. The preset, the CLI and the runbook

**`packages/config/presets/developers.json`.** `surfaces` is `app` off, `developers` on, `console`, `api`
and `mcp` on, `mobile` and `mobileConsole` off. `auth.signUp` is `open`. `content.characters` and
`adultContent` are off. No `home` block, since there is no home page. `full.json` gains
`"developers": true` and `headless.json` gains `"developers": false`, so each preset says what it is.

**`./livepeer setup`.** `--preset` takes `full`, `developers` or `headless`, and the help text and the
unknown-preset error name all three. An existing `instance.config.json` is kept, as now, so the flag only
chooses a starting point. To change an instance that is already running, set `surfaces` in its config or
use the switches on the console's Settings page. That is one edit an agent can make and check with
`doctor`.

**`./livepeer doctor`.** One new line, "developer console". It passes when the switch is off, or on with
the API or the MCP server on, and says which of the two is missing otherwise. It warns when the developer
console is on, sign-up is `open` and New accounts is set to give credit, so the operator has seen that
anyone who signs in is given some. `/api/health` already reports `surfaces`, so it carries the new switch.

**`docs/agent-runbook.md`.** Step A4 starts with one question for the person, before `setup` runs.

> Ask what the instance is for. A studio their users open in a browser is `--preset full`. An API their
> users sign in to and make keys for is `--preset developers`. An API for their own backend, with no pages
> for anyone else, is `--preset headless`. They can change this later in the console.

Step A5 already asks whether to close sign-up. It gains a line for the `developers` preset about what New
accounts gives.

**Other docs.** The README's preset table and its opening lines, `docs/architecture.md` (the surfaces line,
the presets line, the `setup` line), `docs/route-map.md` (which switch each route follows),
`docs/mobile/plan.md` (one line that the phones don't follow the new switch) and `deploy/README.md`.
`docs/brief.md` says two presets ship. It is the owner's document, so I would add one dated line under that
sentence and change nothing else.

**CI.** The one-command install runs in three presets.

## 8. Copy

No category labels. The product generates, edits and understands video.

| Where | Words |
| --- | --- |
| Console, Settings, Surfaces, first switch | **Studio.** "Chat, the studio, characters and the library." |
| The same, when switching it off | "Every user loses chat, the studio, characters and the library, including anything they have open." |
| Second switch | **Developer console.** "Where people make API keys, read the docs, try a model and see what they have used." |
| The same, when switching it off | "People can no longer make or revoke keys or open the docs here. Keys they already made keep working." |
| The same, with the API and MCP both off | The switch is disabled. "Needs the API or the MCP server." |
| Overview, signed out, no studio | Title "Build with {name}". "Generate, edit and understand video from your own code, or connect an agent to do it." Buttons "Sign in" and "Browse models". |
| Overview, signed in, the first step | "Make a key" and "A key acts as you. It spends your credits." |
| Overview, the balance | "{n} credits" and a link, "See what you’ve used". |
| Sign-in, the foot, no studio | "Or read the docs without an account." in place of "Or look around without an account." |
| A model that runs as a session, no studio | "This capability runs as a live session. It can’t be run as a single request. Examples shows how to open one." |
| Console, account menu, no studio | "Developer console" in place of the link to the app. |
| `doctor`, passing | "developer console  on, with the API and the MCP server" |
| `doctor`, failing | "surfaces.developers is on but the API and the MCP server are both off" |
| `doctor`, the warning | "sign-up is open and a new account is given credit, so anyone who signs in can spend it" |
| Users, the button (S10) | "Invite a person" |
| The invitation page (S10) | "{name} has invited you to make an account." Button "Sign in to join". |
| An invitation that can’t be used (S10) | "This invitation has been used or has run out. Ask whoever sent it for a new one." |

Every sentence in the developer pages that points at the studio or the library page is checked in the slice
that builds the shell, and given a second wording where there is no studio.

## 9. Usage and credits, and the order with the usage work

- No page moves and none is re-homed. Usage stays `/settings/usage`. Plan and credits stays
  `/settings/plan`. This plan changes who is served them (section 4) and adds links to them.
- Both pages go through `getUsage`, `getAccount` and `getCreditBalance` as they do now. Usage shows sample
  data until the usage work lands and real data after, with no change here.
- The usage plan (`docs/usage.md` on the branch `docs/usage-plan`) changes the shape `getUsage` answers
  with. This plan reads `getUsage` nowhere new, so the two can merge in either order.
- The files both pieces might touch are `packages/user-app/src/settings/settings-layout.tsx`, where this
  plan leaves the tabs alone, and `usage.tsx`, which this plan does not open. `general.tsx` loses three
  sections on a developer-only instance. The preferences work that last changed it is merged.
- If the usage work later wants a usage figure on the Overview, that is its change to make.

## 10. Tests, and what can be checked without spending

**`packages/config`.**
- The schema takes `developers`, and still takes every config without it.
- `validateConfig` fills `developers` from `app`. An explicit value is kept either way round.
- The function that answers what is served, for all four combinations with the API and MCP on and off.
- Each of the three presets is valid and has exactly the surfaces section 7 lists. Adult content is off in
  all three, and none offers the phones.

**`apps/web/lib`.**
- `surfacePathServed` over the table in section 4, one case a cell, and `homePath` for each combination.
  Sign-in is served with developers on and the console off.
- `developerTabs` with the switch off, and on with the API off.
- `readSettings` and `withSettings`. A saved document with no `developers` follows its own `app`, over a
  deployed config that says otherwise. An explicit saved value wins. The console still can't be switched
  off from inside.
- The role guard is unchanged, and its tests say so for the developer pages.
- `describeInstance` reports `developers` as resolved.

**The main flow, as route tests on a developer-only config.** A guest opens `/` and arrives at
`/developers`. A guest opening `/developers/keys` is sent to sign in and comes back to it. A signed-in
person who is not an operator gets `/developers/keys` and `/settings/usage`, and a 404 at `/studio`,
`/library` and `/operator`. An operator gets the console as well.

**`packages/cli`.** `--preset developers` writes that preset. An unknown name is refused with all three
listed. `IDENTITY_BROWSE_URL` for each preset. `doctor`'s new line in its three states.

**The phones.** `corepack pnpm mobile:generate` adds the field to both generated clients. One test each
that an instance description with and without `developers` decodes.

**Inviting a person (S10).** The store over memory and Postgres, admission in each sign-up mode with and
without a link, a used or withdrawn link refused, and the role check on the action.

**By hand, unpaid.** A mock-only instance on a scratch `INSTANCE_CONFIG_JSON` and `DATA_DIR` for each of the
four combinations. Screenshots of the Overview signed out and signed in, Keys, Models, Playground, Usage,
Plan and credits, sign-in and the console's Settings page, in dark, light and at mobile width, into
`docs/screenshots/` and reviewed against `docs/design-brief.md`. `./livepeer setup --preset developers
--mock-only` and `doctor` from a clean checkout.

**Not needed.** No paid job, and nothing against the Railway instance. It is a `full` instance and stays
one.

## 11. Slices

Each is one commit and one pull request. Merging any of them deploys to the live instance, so each waits for
the owner's go-ahead before it is opened and again before it is merged. The live instance has both switches
on after every slice, so nothing a person sees there changes apart from the console's Settings page in
slice 2.

1. **`feat(config): add the developers surface and preset`**. The schema and generated types, the rule
   that fills `developers` from `app`, the three preset files, `surfacePathServed` and `homePath`, the
   guard in the proxy and the `(app)` layout, `developerTabs`, `get_instance` and the regenerated phone
   clients, `readSettings` and `withSettings`, and their tests. A developer-only config now works, behind
   the old shell with its one Developers item.
2. **`feat(web): give a developer-only instance its own shell`**. The console's two switches and their
   words, the sidebar and tab bar, the Overview signed out and signed in, sign-in's foot, Settings without
   the studio's parts, the console's link back and what leaving the team does, the copy in section 8,
   screenshots, and the entries in `docs/design-proposals.md`, `docs/route-map.md` and
   `docs/ui-actions.md`.
3. **`feat(cli): add the developers preset to setup and doctor`**. `--preset developers`, the help and
   error text, `IDENTITY_BROWSE_URL`, `doctor`'s line and warning, the CI matrix, and the README,
   `docs/architecture.md`, `docs/agent-runbook.md`, `deploy/README.md`, `docs/mobile/plan.md` and the line
   in `docs/brief.md`.
4. **`feat(console): invite a person to make an account`** (S10, if approved). The table and store, the
   three operator functions and operations, admission at the callback, the Users page's button and list,
   the invitation page, and the docs.

## 12. What this does not do

- Rename `surfaces.app` (section 3).
- Move or rebuild Usage or Plan and credits (section 9).
- A page of a developer's past requests or outputs.
- Keys made by the operator for someone else (S11), keys on phones, or key operations in `/api/v1`.
- A developer console on the phones.
- A marketing or pricing page in front of the Overview.
- Anything for the engine maintainer. Nothing here waits on the engine, so `docs/engine-requests.md` is
  unchanged.

## Sources

This repo at `85d99c2`. `packages/config/schema/instance.schema.json`, `presets/`, `src/presets.ts`,
`src/validate.ts`, `src/config.test.ts`; `apps/web/lib/surfaces.ts`, `developers.ts`,
`instance-overrides.ts`, `auth/guard.ts`, `auth/sign-up.ts`, `public-api/instance.ts`; `apps/web/proxy.ts`;
`apps/web/app/(app)/layout.tsx`, `app/sign-in/page.tsx`, `app/auth/callback/route.ts`;
`packages/user-app/src/shell/`, `src/developers/`, `src/settings/`;
`packages/operator-console/src/views/settings.tsx`; `packages/cli/bin/livepeer.mjs`;
`apps/ios/Livepeer/App/InstanceStore.swift`, `apps/android/.../LivepeerApplication.kt`;
`docs/api-keys.md`, `docs/operator-invitations.md`, `docs/agent-runbook.md`, and `docs/usage.md` on
`docs/usage-plan`.
