# Studio, as an app of its own

Studio is moving out of `apps/web`, a page at a time (`docs/studio-as-an-app.md`). Library is the first page here. The
instance still has its own at `/studio/library`, and Chat, Create and Characters are links to the instance's pages.

What it knows and does goes through the instance's public API, as another team's app would. It shares how things look
(`@livepeer/ui`, the Library screen) and the API's types, and `lib/apart.test.ts` fails if it takes anything else.

## Run it

From the repository's root, start an instance on sample data and then Studio, each in its own terminal:

```bash
MOCK_ONLY=1 corepack pnpm dev
```

```bash
corepack pnpm --filter @livepeer/studio dev
```

Then let it sign people in, once: sign in at http://localhost:3100/auth/start?method=operator&next=/console/api, and
under "Your apps" add "Livepeer Studio" with the return address `http://localhost:3300/callback`.

Open http://localhost:3300. `.env.example` lists the three variables. The instance needs its API and MCP server on.

## How it works

- `lib/api.ts` is every call it makes.
- `lib/oauth.ts` signs people in: OAuth 2.1 with PKCE (`docs/agents.md`, "Apps"). The tokens are kept in the person's
  browser, in a cookie only Studio's server can open, so it has no database. `proxy.ts` renews them.
