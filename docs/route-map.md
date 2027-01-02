# Route map

Proposed against `docs/research/venice-screen-inventory.md` (user app) and
`docs/research/builder-core-console.md` (operator console). "Ref" is the reference's equivalent.
Status: **built** = exists today, otherwise the slice that builds it.

## Studio, the user app

The app is called Studio and is under `/studio`. Its badge beside the logo shows until the instance has a name or
logo of its own (`hasOwnBrand`). Until 18 December 2026 its pages were at the top, and `/studio` was the section for
making things by hand, which is now Create. Old addresses are sent to the same pages (`movedTo`, design decisions
262 and 264). `/` is the front door and holds no page: it sends whoever comes to `/studio`.

Which pages an instance serves follows three groups (`surfacePathServed` in `apps/web/lib/surfaces.ts`,
`docs/developer-only-instance.md` section 4). Studio's pages (`/studio/*`) need
`surfaces.app`. They come from `apps/studio`, which also has `/studio/sign-in`, `/studio/callback`, `/studio/sign-out`, `/studio/signed-out` and `/studio/ended`, and `/studio/generations/[id]`, which answers how something being made is getting on (JSON, for whoever it belongs to). The API pages (`/developers/*`) need the API or the MCP server,
with or without the app. A person's own account is Studio's `/studio/settings/*` and the console's `/console/account/*`. A workspace's
invitation (`/join/[token]`) and sign-in are served while either group is. With no app, `/` sends whoever may open the console to `/console` and anyone else to `/developers`, and a
guest may read the developer pages only while sign-up is open (`guestsMayLook`).

| Route | Screen | Ref | Differs from the reference | Slice |
|-------|--------|-----|----------------------------|-------|
| `/studio` | Home: composer and starting points | `/chat/agent` home | Video-first copy. A starting point sends its name and opens the conversation, where the agent asks for the rest (decision 105). `?with=<slug>` arrives from a character's page with that character cast in the composer. | built |
| `/studio/chat/[id]` | Conversation with the agent (built; video understanding in e) | `/chat/agent/:id` | Larger requests show a plan (script, storyboard, shots, audio, assembly) with each tool call as a step. Attach or link a video to summarise, find moments, ask questions. Any output opens in Create. One chat, not agentic + classic. | b, e |
| (modal) | Search conversations and library | Search modal | Also searches library media by content. | b, e |
| `/studio/create` → `/studio/create/video` | Create, video composer (Frames / References / Edit) | `/studio/video` | Leads the media order. Capability picker lists discovered apps, not branded models. `?cast=<slug>` arrives from a character's page with their portrait as the first frame. | built → c |
| `/studio/create/image` | Image composer: Create and Edit modes | `/studio/image`, `/studio/edit` | Editing is a mode of the image composer, not a separate tab: the same card reshapes. Mask, doodle and crop tools are not in v1. | built |
| `/studio/create/audio` | Music and Voice modes | `/studio/audio` | Voice changer and sound effect are added when a matching capability is discovered. | built |
| `/studio/create/live` | Live broadcast studio | — (ours) | Camera or screen source, live restyle steered by a prompt, saved looks, preview beside output, stream health, destinations, record to library. Mocked; says live sessions aren't connected. | e |
| `/studio/characters` | My characters + public characters | `/character-chat` | Shown only when the instance enables characters. | d |
| `/studio/characters/browse` | Public list: search, sort, filters | `/character-chat/public` | Mature filter follows instance + user settings. | d |
| `/studio/characters/[slug]` | Character detail, start chat | `/c/:slug` | Adds **Call** (voice or video), mocked. | d, e |
| `/studio/characters/new`, `/studio/characters/[slug]/edit` | Create / edit | plan-gated form (inferred) | One form. Edit is the maker's only, and anyone else finds nothing there. | built |
| `/studio/characters/[slug]/call` | Live call | — (ours) | Mocked. | e |
| `/studio/library`, `?item=` | Uploads and generations, opened on one of them | `/library` | Adds content search, automatic descriptions and tags, and capability actions on media (convert, export, open in Create / chat). | d, e |
| `/studio/connect` | Connect: putting the instance in Claude Code, Claude, Grok Build, Codex, ChatGPT, VS Code or another agent, one line that has the agent do it, what to ask it for, and the ones connected | — (ours) | While the MCP server is on (`docs/agents.md`). A guest sees the steps. | built |
| `/studio/api`, `?key=`, `?notice=` | API: your keys, and how to use one | `/settings/api` | `docs/api-keys.md`, section 17. A guest sees how to use a key. Not found with the API and MCP both off. `/studio/confirm` sends someone to confirm it is them, and `/studio/confirm/done` takes them back to the key they were after. | built |
| `/studio/api/playground`, `?model=` | Playground: run any model that answers a single request, then copy the code that does the same | ▸ Playground | A tab beside Keys, on the web and in the desktop app. A picture or a video is asked for in a sentence, or as JSON. The rest are JSON, since the network doesn't say what each model takes (engine request R1). The price is on the button before a run, and the time and cost are shown after it. A guest can look, and signs in to run. | built |
| `/studio/api/models` | Everything this instance offers, from discovery | API ▸ Models | A tab beside Keys. A guest can look. | built |
| `/studio/api/models/[...app]` | One model: what it does, its price, how many runners are ready, and a call to copy | — (ours) | A model that only opens a live session says so in place of a call. One that isn't offered here is not found. | built |
| `/connect/approve` | Asks whether to let an agent in | — (ours) | Where an agent or app sends the browser. Signs the person in first. With `purpose=confirm` it only confirms who someone is, for Studio. Shows nothing for an app the owner trusts, and goes straight back to it. Refuses any other app. | built |
| `/studio/gateway`, `?new=`, `?to=`, `?notice=` | Choosing a gateway: an address or an invitation, or one used before | — (ours) | Only in a Studio with `ANY_GATEWAY=1`; not found in any other (`docs/any-gateway.md`). | built |
| `/connect/studio` | Allow: an owner lets the hosted Studio sign people in | — (ours) | Only with `HOSTED_STUDIO_URL`. Asks for a sign-in. | built |
| `/developers/models`, `/developers/models/[...app]` | The same models, on an instance with no app | API ▸ Models | Leads to `/studio/api/models` where there is a Studio. | d |
| `/developers` | API: your keys, and how to use one in cURL, TypeScript or Python | `/settings/api` | A key that was just made is shown inside a call that is ready to run. The section follows the instance’s API and MCP switches, not the user app's: hidden with both off (`lib/developers.ts`). A guest sees how to use a key, and signs in to make one. It is the front door of an instance with no app, and leads to `/studio/api` where there is one. `/developers/keys` and `/developers/examples` are sent here. | d |
| `/developers/playground`, `?model=` | The same Playground, on an instance with no app | ▸ Playground | Leads to `/studio/api/playground` where there is a Studio, keeping the model. | d |
| `/studio/settings/*` | Profile, General, Privacy, Plan and credits, Usage, Chat, Image, Video, Storage | Settings modal | Routes rather than a modal, so they are linkable; same groups. The same pages are in the console's shell at `/console/account/*`, as "Your account", for whoever can open the console. `/settings/*`, where they were, is sent to Studio's, or to the console's with no Studio. Only a developer portal from before there were modes still has them there. **Privacy** adds the "who can see what" table. Plan and balance come from the provider. Adult content is behind an age confirmation and off by default. | d |
| (sheet) | Add credits; change plan | dialogs | Packs and plans come from the provider interface. | d |
| `/studio/settings/memory` | What the agent remembers across conversations: two switches, and the memories this browser keeps, to read, correct, add to and delete | — | A Settings tab only where the instance has the user app (`surfaces.app`), and not found otherwise. The memories are read from the browser, not the instance (`docs/memory.md`). | app |
| `/studio/settings/devices` | The phones and tablets signed in to the account, each of which can be signed out | — | A Settings tab only where the instance serves the app on phones (`surfaces.mobile`), and not found otherwise. | mobile |
| `/studio/settings/gateway` | The gateway in use, and the others this browser knows: switch to one, sign in, remove | — | The last Settings tab, only in a Studio with `ANY_GATEWAY=1`, and not found in any other (`docs/any-gateway.md`). | built |
| `/console/account/security` | How you sign in, what the console asks for before a change, and where you're signed in | — | Outside Studio this takes the place of Devices, whose old address leads here. On an instance without Studio it is `/settings/security`. | — |
| `/studio/settings/workspace` | The workspace you are working in: name, members, roles, invitations, leaving | — | Shown as a Settings tab only in a workspace; a personal account is sent to the first tab. `docs/workspaces.md`. | workspaces |
| `/join/[token]` | An invitation: who invited you to which workspace, join or decline | — | Needs a session; a guest signs in and comes back. | workspaces |
| `/setup` | Set up an instance nobody runs yet: become its owner | — | Needs a sign-in. Exists only while the team has no owner, the instance holds no engine admin token and sign-in is a real provider's (`firstOwnerOpen`); a 404 otherwise. `/console` sends a signed-in person here while it does. | operator invitations §14 |
| `/join/operator/[token]` | An invitation to the team that runs the instance: who invited you and as what, then join | — | Public, so a signed-out visitor can read it; joining needs a sign-in from the last five minutes. Served whenever the console is on, even with no user app. | operator invitations |
| `/invite/[token]` | An invitation to make an account, from a link an operator made on the console's Users page: who invited you, then sign in to join. Says so when the link is full, ran out or was withdrawn | — | Public, so a signed-out visitor can read it. Someone already signed in is sent to the front door. Served whenever the user app or the console is on. Signing in from it admits a new person while sign-up is by invitation or closed, as long as the link has room (`docs/developer-only-instance.md`, S10). | `personInvitations().read`, `redeem` |
| (menu) | Account menu at the foot of the sidebar, signed in or as a guest | Account menu | Guests can look around, as on Venice: Home, Create (composer works; Generate waits for sign-in), public characters, an empty library and the developer docs. Running anything asks them to sign in, because every job is charged to an allocation. Chats, settings, API keys and creating or calling a character need an account (`lib/auth/guard.ts`). | built |
| `/sign-in`, `/auth/start`, `/auth/callback` | Sign-in with Apple, Coinbase, Discord, Google, wallet, email or passkey, or continue as a guest | Sign in | Methods are instance config. With the development provider every method signs in a test user; with an OIDC provider the chosen method is passed to it as a hint. Wallet sign-in is a login method only: no token features. | built |

### Reference screens we leave out, and why — please confirm

1. **Discover** (templated "star in it" recipes). Not in the brief. *Left out for now.* The example gallery
   came off Home (decision 105); a discovery view is its planned home, and `listShowcase` is kept for it.
2. **Minds** (marketplace of user-built agents, with earnings). Not in the brief and overlaps Characters.
   *Left out.*
3. **Movie Editor** (multi-track timeline). The brief says "same media types and video composer modes";
   a timeline editor is a product in itself. *Left out of v1; the agent's "assembly" step produces the cut.*
   Say if you want it in.
4. **Classic chat as a separate mode.** We ship one chat. *Merged.*
5. **Token features** (dashboard, staking, wallet connect), referral, social feed profile, support
   launcher. *Left out* per the brief.
6. **Temporary chat** and **local-only chat storage**: kept as "don't save this chat"; where chats are
   stored is an instance decision and is stated on the Privacy page.

## The console (`/console/*`)

Called the operator console until 14 December 2026 and the admin until 18 December 2026 (design decisions 222 and 261). It was at `/operator` until 15 December and at `/admin` until 18 December
2026. An old address is sent to the page that took its place (`movedTo`, `apps/web/lib/admin-paths.ts`). The
`operator` role, the `operator_*` operations and the package keep their names.

What is served depends on who pays (`payments.mode`) and whether the app is on; `docs/owner-and-merchant.md`
has the reasons. A group of "None" is the first one in the sidebar, which has no heading. Someone with no role reaches Home, Jobs, Costs, Models, Keys and API, about themselves, where the people
signed in belong to the instance. On a merchant instance with the app, a customer finds nothing under `/console`.

| Group | Route | View | Served | Data |
|-------|-------|------|--------|------|
| None | `/console`, `?range=` | Home: getting started, money over time, what is left, today, recent jobs | always | live + mock (revenue) |
| None | `/console/customers`, `/[id]` | Customers: people who sign in here on a merchant instance with the app, and customers a backend makes. On an owner instance the list is Costs' Customer view, and `/[id]` opens from there | a role | live (accounts) + mock (customers) |
| None | `/console/workspaces`, `/[id]` | Workspaces: the company's and its customers'. In the menu in place of Customers, on sample data | merchant, app on | mock (provider) |
| None | `/console/chat`, `?chat=` (a conversation) | Chat: ask how the instance is doing, or make a video. `/console/chat/read`, `/earlier` and `/week` are what it reads; each answers 404 to anyone without a role | a role | live + mock (as its lookups are) |
| None | `/console/jobs`, `?q=`, `?status=`, `?person=` and `?model=` (each as often as needed), `?when=` or `?from=` and `?to=`, `?show=` (how many) | Jobs: everyone's with a role, else the person's own | always | live (jobs) + mock (sessions, retry) |
| None | `/console/reports` | Reports of what people made and of the characters they share | a role; Studio, the API or the MCP server on | instance |
| None | `/console/reports/results/{id}/file` | A reported picture, video or audio clip, sent on to storage | a role that decides reports, and only while the report is open; otherwise 404 | instance |
| Build | `/console/connect` | Connect: the same page as the app's | MCP on | instance |
| Build | `/console/api` | API: keys (the team's with a role, else the person's own), how to use one, and for the team the apps it trusts (with both on) | API or MCP on | live + instance |
| Build | `/console/playground`, `?model=` | Playground | always with a role, else API or MCP on | live |
| Money | `/console/pricing` | Pricing and plans | merchant | mock (PymtHouse shape) |
| Money | `/console/billing` | Billing: processor, tax, currency, payments, refunds | merchant | mock |
| Money | `/console/costs`, `?by=`, `?range=` | Costs: everyone's with a role, else the person's own. One table, by model, customer or team. A merchant's has revenue and margin | always | live (costs) + mock (retail) |
| Money | `/console/funding` | Funding: what is left, budgets set aside, what new people start with | a role | live |
| Money | `/console/statements`, `?months=` | Statements: what was added, spent and left in each month, in UTC (`docs/monthly-statements.md`) | a role | live + instance |
| Money | `/console/statements/{month}` | One month, such as `2026-11`. Its `/pdf` and `/spreadsheet` are the files, once the month has ended | a role. 404 for a month there hasn't been | live + instance |
| Money | `/console/funding/clearinghouse` | Set up payments: the one command to run on the server, and where it has got to. Its `/progress` answers the page every few seconds | a role that may manage grants, in the Compose bundle, where nothing is sold, until one is connected. 404 otherwise | live, on sample data too |
| Network | `/console/models` | Models: what is offered and at what markup, grouped by type. Without a role, the list alone | always with a role, else API or MCP on | live (discovery) + config |
| Network | `/console/models/[...app]` | One model: as in the app, and for a role what the network asks, how often it worked, how long it took and who ran it. A role also sees one that isn't offered | as Models | live (discovery, jobs) |
| Network | `/console/compute` | Compute | a role | live (runners) + mock |
| Instance | `/console/settings` | Settings, including whether the instance sells | a role | config |
| Instance | `/console/team`, `/[id]` | Team. On an owner instance it lists everyone invited, with or without a role. Its agents are listed under the people (`docs/team-agents.md`) | a role | instance (Postgres) |
| Instance | `/console/activity` | Activity: every change made to the instance, from the web, a phone or the API, with who made it (`docs/team-agents.md`). `?kind=` and `?person=`, each as often as needed, and `?when=` or `?from=` and `?to=` narrow it; `?show=` is how many are listed | a role | instance (Postgres) |
| Instance | `/console/alerts` | Alerts: what is wrong with the service and what the team's agents found, open or done (`?show=done`) | a role | live + instance (Postgres) |
| Instance | `/console/alerts/settings` | Alert settings: what the person signed in is emailed, each place the whole team's alerts go (Slack, Discord, Teams or another address) and what is sent there, and a test of each | a role | instance (Postgres) |
| Instance | `/console/alerts/open` | What the bell in the frame holds, as JSON: every open alert. Not a page | a role; anyone else gets a 404 | live + instance (Postgres) |
| Instance | `/console/costs/over-time` | Home's chart over one range (`?range=`), as JSON. Not a page | a role; anyone else gets a 404 | as `getMoneySeries` |
| Instance | `/console/system` | System | a role | live |

**Where we differ from builder-core-console, flagged:**
- It is read-only pages plus a separate "Operator actions" area; we put actions on the page they belong to,
  each as fill in → review → result (its pattern).
- It never holds an admin token server-side; writes use the signed-in operator's own key. The brief asks for
  a server-held admin token for sign-up provisioning. We follow the brief, and use the admin token only for
  writes and provisioning (engine request Q7).
- Its Money and Usage views read Clearinghouse Batteries directly with a fourth credential. Ours go through
  the provider interface so they are not coupled to one provider.
- Its Builder area (run a job, own jobs, own usage) is our user app.
- "Suspend" maps to allocation status `paused`; revoke is irreversible and separate.

## API surface (same functions as the UI)

| Route | Purpose |
|-------|---------|
| `/api/health` | Health check for the bundle and `doctor`: engine, database (`ok`, `behind`, `unreachable`, `embedded`) and whether the checks behind alerts are running |
| `/api/cron/alerts` | Runs one round of the checks behind operators' alerts, for a scheduler on a host with no server between requests. 404 unless the request carries `Authorization: Bearer $CRON_SECRET` |
| `/api/wallet` | What the program that has the paying wallet is to do with its ETH: `on`, `back` or `again`, and how much of it was the reserve. Readable by anyone and changes nothing (`docs/clearinghouse-setup.md`) |
| `/api/server-logs/ticket` | Whether a ticket is one this instance signed for a program's helper, to read its log or to restart it: 204 or 403 (`docs/server-logs.md`). Anyone may ask, and it says nothing else |
| `/api/updates/helper` | What the helper that installs updates asks and reports (`docs/updates.md`). 403 unless the request carries `Authorization: Bearer $UPDATES_TOKEN` |
| `/api/updates/progress` | How far an update has got, for the console page that follows it through the minute the app is away. Team members only |
| `/api/generations/{id}` | Something the signed-in person asked for in the Playground, as JSON, so that it is followed from whichever page they go on to. Served with the API off too. 401 without a session; null for one that isn't in the account they are working in |
| `/api/v1` | Index of every operation, readable without a key |
| `/api/v1/*` | The instance's REST API: 145 operations (95 for users, 50 for operators), each calling one API client function. Authenticated by an API key, a browser session, or `OPERATOR_API_TOKEN` for operator operations. The key of an agent on the team opens eleven of those: ten reads, and posting what it found. |
| `/api/v1/models`, `/api/v1/images/*`, `/api/v1/videos/*` | The API in OpenAI's format, at the same address (`docs/openai-format.md`). Takes an API key alone, but for the list of models, which anyone can read. Served while the API is on |
| `/api/fal/*` | The API in the format of fal's queue, for an app that already speaks it: submit, status, result and cancel (`docs/switching-from-fal.md`). Takes an API key alone, and is served while the API is on |
| `/api/mcp` | MCP server (streamable HTTP, stateless) exposing the same operations as tools. Takes an API key, the sign-in of an agent, or the key of an agent on the team |
| `/skill.md` | What an agent reads to connect to this instance and to make video with it, in its own name and address. Readable signed out, while the MCP server is on (`docs/agents.md`) |
| `/setup.md` | What an agent reads to set up an instance of someone's own: the repository's `skills/set-up-livepeer`, with the repository's address in it. Readable signed out, on every instance, and named in Studio under "Run your own" (`docs/any-gateway.md`) (`docs/agents.md`) |
| `/setup-by-hand` | Goes to the same setup written for a person: `docs/getting-started.md` in the repository. Open to anyone, on every instance |
| `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/api/oauth/*` | How an agent signs someone in (`docs/agents.md`) |

The REST API and the MCP tools are generated from one list, `apps/web/lib/public-api/operations.ts`.
