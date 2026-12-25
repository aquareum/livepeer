# Studio, as an app of its own

Every Studio page, as an app of its own (`docs/studio-as-an-app.md`). An instance still serves its own copy until it is
told to use this one.

What it knows and does goes through the instance's public API, as another team's app would. It shares how things look
(`@livepeer/ui`, the screens in `@livepeer/user-app`) and the API's types, and `lib/apart.test.ts` fails if it takes anything else.

## Run it

From the repository's root, start an instance on sample data and then Studio, each in its own terminal:

```bash
MOCK_ONLY=1 corepack pnpm dev
```

```bash
corepack pnpm --filter @livepeer/studio dev
```

Then let it sign people in, once: sign in at http://localhost:3100/auth/start?method=operator&next=/console/api, and
under "Your apps" add "Livepeer Studio" with the return address `http://localhost:3300/studio/callback`.

Open http://localhost:3300. `.env.example` lists the variables. The instance needs its Studio, or its API, on.

To run it beside the instance at one address, as the image does with `STUDIO_APP=1`, there is nothing to add. Start the two
like this and open http://localhost:3100/studio:

```bash
STUDIO_URL=http://localhost:3300 MOCK_ONLY=1 corepack pnpm dev
```

```bash
LIVEPEER_INTERNAL_URL=http://localhost:3100 corepack pnpm --filter @livepeer/studio dev
```

## How it works

- `lib/api.ts` is every call it makes.
- `lib/oauth.ts` signs people in: OAuth 2.1 with PKCE (`docs/agents.md`, "Apps"). The tokens are kept in the person's
  browser, in a cookie only Studio's server can open, so it has no database. `proxy.ts` renews them.
