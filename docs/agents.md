# Agents people connect

Built on 15 December 2026, asked for by the owner: many people would rather make video from the agent they already
work in, so connecting one has a page of its own, and needs no key.

## What a person does

They open Connect, pick their agent, and do its one to three steps. The agent opens their browser, they sign in if
they haven't, and a page here asks "Connect Claude Code to Acme?". After that the agent works as them. Connect lists
what is connected, when each was last used, and disconnects it.

| Where | When |
|-------|------|
| `/studio/connect` in Studio's sidebar, and a line under the prompt box on Home | app and MCP server on, whoever pays. A guest sees the steps |
| `/console/connect` under Build | MCP server on. Open without a role where the admin is everyone's |

The first thing on the page is one line to paste into an agent, "Set up Acme for me: https://acme.example/skill.md". The
agent reads the skill there and does the steps itself, or walks the person through them. The steps for each agent are
still below it.

With no Studio, it goes to `/console/connect` where the admin is everyone's. With the MCP server off, neither
page nor anything below is served.

## What a connected agent may do

The same as that person's personal API key (`docs/api-keys.md`): make and change things in their library, and spend
their credits or budget. It never gets the admin's tools, whoever connected it, and can't make keys or touch the
account. It works at `/api/mcp` and nowhere else (an app's works at `/api/v1` and nowhere else; see "Apps"). Suspending a person holds their agents, and deleting an account
ends them.

An agent that loses an answer can ask again safely: `create_generation` takes an `operation_ref` of the agent's own, and
the same one starts and charges for one generation (`docs/generation.md`, section 16).

A file's address is sent to an agent whole (`https://…/api/media/…`), because the agent hands it to a person to open.

## What an agent is told

Each instance serves a skill at `/skill.md`, written from its own name and address by
`packages/user-app/src/connect/skill.ts`. Anyone can read it signed out, because an agent needs it before it connects,
so it holds nothing private. It is there only while the MCP server is on.

It covers connecting, settling the idea, choosing a capability from `list_studio_mediums`, first and last frames and
references, writing a prompt, quoting, waiting for a yes, creating once with an `operation_ref`, following it, handing
over the link, and what to do on each refusal. It names no capability, price or limit, since those change: it says
which tool to ask. A new refusal code needs a row in it, and `apps/web/lib/public-api/skill.test.ts` fails to compile
until the code is listed.

Many agents never read a skill, so the MCP server's `instructions` say the part that protects someone's money by
themselves: quote, show the price, wait for a yes, create once. They stay under 2,000 characters.

Both ask an agent to wait. Neither can make it: what limits an agent that doesn't is its spending limit.

A tool that refuses answers with `isError`, the reason with its code at the end, and the same two in
`structuredContent.error`. The codes are the REST API's.

A second skill, `skills/set-up-livepeer/SKILL.md`, is for someone who has no instance yet. It is in the repository,
and every instance serves it at `/setup.md` with the repository's address in it (`apps/web/lib/setup-guide.ts`). It gets them from nothing to an instance of their own on sample data, then hands over to
`docs/agent-runbook.md` to put it online. `packages/cli/test/skill.test.mjs` checks its commands and links.

## What an agent may spend

The approval page asks for the most the agent can spend in a calendar month (UTC), and starts at $5 or its worth in
credits. Empty is no limit. A person changes it on Connect, which also shows what is used. Agents connected before
limits existed have none.

"Add a daily limit", on both, sets the most for one day (UTC) as well, and starts at a fifth of the month's. The month's
is the budget. The day's is for an agent that gets stuck repeating itself: it loses a day's worth and not the month's.
Either works without the other, and everything below holds for both.

- **It is a limit and not a balance.** The provider still holds what a person has. `agent_spending` counts each thing
  an agent starts, at the quoted price, and at what it took once the agent has read the finished generation.
- **A price that is an estimate can end higher.** Then the month can pass the limit by the difference. Nothing more is
  started after that.
- **Only what has a price first.** With a limit, an agent is refused `run_capability`, `create_conversation`,
  `send_message`, `understand_video`, `extract_memories` and `open_session` (`agent_limit_unpriced`), and isn't offered
  them as tools. Their cost is known only afterwards. A new operation that costs money needs `unpriced` or a price.
- **It holds under many requests at once.** The agent's row is locked while what it has spent is added up, so two
  never both take the last of it. A repeat under one `operation_ref` counts once.
- An agent reads it as `agent_limit` beside its balance and each quote, with only the limits it has. It can't change it.
- A refusal is `agent_limit_reached` for either, and its words say which. When both would be passed it names the month's.
- Connecting an agent again asks for its limit again, and the count starts from nothing.
- A person's API key has the same two limits, by the same rules, under its own names: `key_limit`, `key_limit_reached` and
  `key_limit_unpriced` (`docs/api-keys.md`, section 14).

The rules are in `apps/web/lib/agents/spending.ts`, and the count in `packages/api-client/src/spending.ts`.

## How signing in works

The instance signs agents in itself, following the MCP authorization specification of 25 November 2025.

1. The agent calls `/api/mcp` with no token. The 401 names `/.well-known/oauth-protected-resource/api/mcp`.
2. That names this instance as the place to sign in, and `/.well-known/oauth-authorization-server` lists the addresses.
3. The agent registers at `/api/oauth/register`. Nothing is stored: the id it gets is its own registration, sealed.
4. It opens `/connect/approve` in the browser, with a PKCE challenge (S256 only).
5. The answer is posted to `/api/oauth/approve`, which sends the browser back to the agent with a code.
6. `/api/oauth/token` exchanges the code, once and within its time, and later renews. `/api/oauth/revoke` ends it.

| | |
|-|-|
| Access token | one hour. Sealed, and checked against the connection on every call, so disconnecting works at once |
| Refresh token | replaced on each use. Using an old one again ends the connection, after 60 seconds' grace for a lost answer |
| Connection | ends after 90 days without use (an owner's app: 30, with the browser). Connecting the same agent again replaces it |
| Kept | `agent_connections`: hashes, never a token (`docs/database.md`) |
| Approval | asked every time. The page can't be shown inside another site, and its form is answered only from this one |

The name on the approval page is what the agent calls itself, so the page also says where the answer goes.

Not supported: Client ID Metadata Documents, the specification's other way to register. It would have the instance
fetch an address a stranger gives it, and every agent on the page also registers the way above.

## Apps

Most apps built on Livepeer need none of this. The app's server holds an API key, the developer pays, and the app's own
people never hear of Livepeer. `apps/example` is one.

An app the owner runs beside the instance, as Studio would be, is different: people use it with their account here. The
owner lists it under "Your apps" on the console's API page, by a name and the app's return address, and is said to trust
it. No other app can sign people in (the owner, 25 December 2026: nobody has a use for it), except Livepeer Studio on someone's
own computer, which they are asked about each time (`docs/desktop.md`).

It signs a person in the way an agent does, and calls the REST API as them. The person signs in to the app by its own
name, "Sign in to Livepeer Studio", and is in it. They aren't asked anything, and someone already signed in to the
instance sees no page at all.

- It asks for `resource=<instance>/api/v1` where an agent asks for `/api/mcp`. `/api/v1` answers a call with no valid
  token with the address that says so, `/.well-known/oauth-protected-resource/api/v1`.
- The connection keeps which of the two it was (`agent_connections.audience`), a token opens only that one, and renewing
  can't change it. Naming neither means the MCP server.
- It does what its person could do in the browser, as the phone apps do: their accounts, their workspaces, their devices.
  It has no spending limit, so chat works, and it isn't on Connect, which is for agents. It never does an operator's work,
  whoever signed in.
- **It is signed in for as long as the browser is.** The connection belongs to the browser session it began in
  (`agent_connections.browser_session_id`) and goes with it, and an app that revokes its token ends that session. So signing
  out of the app, of the instance, or of that browser under Settings ▸ Devices is one thing. Using the app keeps both alive.
- **After signing out, the provider is asked to ask again** (`prompt=login`), for the instance too. It may have a session of
  its own in that browser, which would let the next person straight in.
- It works in one of its person's accounts at a time, kept with the connection and changed with `switch_account`.
- It works with the API and the MCP server off, as the phone apps do, as long as Studio is on.
- **It is known by its return address**, compared character for character. A registration proves nothing about who is
  asking, but the code that signs someone in is only ever sent to that address. Anything looser, such as the whole
  site, would trust every page there that sends people on. It is https, or on this computer when the instance is too.
- **Nobody is asked because it is all one product to them.** So a request that someone else wrote is answered too. It gains
  them nothing: the code goes to the app's own address, and the app refuses an answer to a sign-in it didn't begin.
- **The connection keeps which app it was approved as** (`agent_connections.trusted_app_id`). Trusting an app changes
  nothing for people already signed in to it until they sign in again. No longer trusting it deletes their connections.
- **Its name reaches the sign-in page two ways**: from the list on the instance's own page, and as `ui_app` on the way to
  the bundle's Keycloak pages, which keep it as they keep the theme. Another provider's page says what it always does.
- The name and email are kept sealed with the connection, only for a trusted app, and go with it. They are what they were
  when the person signed in, as with a phone's session.

The rules are in `apps/web/lib/agents/trusted.ts`, and `straight-in.ts` lets the person in.

What an app still can't do is in `docs/studio-as-an-app.md`.

## Each agent's steps

The steps are in `packages/user-app/src/connect/setups.ts`. Read on 15 December 2026:

| Agent | Source | Tried |
|-------|--------|-------|
| Claude Code | [Docs](https://code.claude.com/docs/en/mcp) | Yes, version 2.1.347: added, signed in and connected |
| Claude | [Docs](https://claude.com/docs/connectors/custom/remote-mcp) | No: needs a public https address |
| Grok Build (was Cursor) | Docs for the [desktop app](https://docs.grok.com/build/agents-window/mcp/install-links) and the [terminal](https://docs.grok.com/build/features/mcp-servers) | No |
| Codex | [Docs](https://learn.chatgpt.com/docs/extend/mcp) | No |
| ChatGPT | [Docs](https://developers.openai.com/api/docs/guides/developer-mode.md) | No: needs a public https address |
| VS Code | [Docs](https://code.visualstudio.com/api/extension-guides/ai/mcp) | No |

Claude and ChatGPT connect from their own servers. On an address they can't reach, the page says so.

Cursor was renamed Grok Build. Its install links still start with `cursor://`, and its files are still under `.cursor`.

The logos are from [Lobe Icons](https://github.com/lobehub/lobe-icons) 1.107.0 and [Devicon](https://github.com/devicons/devicon), both MIT.
They are their owners' trademarks and only name the agent. The approval page shows none, since an agent's name is
its own word.

An agent with no browser, as on a server, sends an API key as a bearer token instead.
