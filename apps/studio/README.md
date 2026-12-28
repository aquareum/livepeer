# Studio, as an app of its own

Every Studio page, as an app of its own (`docs/studio-as-an-app.md`). An instance starts it and passes `/studio` on to it.

What it knows and does goes through the instance's public API, as another team's app would. It shares how things look
(`@livepeer/ui`, the screens in `@livepeer/user-app`) and the API's types, and `lib/apart.test.ts` fails if it takes anything else.

## Run it

`corepack pnpm dev` at the repository's root starts an instance and Studio with it, at http://localhost:3100/studio.

To run it at an address of its own, as another team would, start an instance with `MOCK_ONLY=1 PORT=3100 corepack pnpm dev`
and Studio in another terminal:

```bash
LIVEPEER_URL=http://localhost:3100 APP_URL=http://localhost:3400 corepack pnpm --filter @livepeer/studio exec next dev --port 3400
```

Then let it sign people in, once: sign in at http://localhost:3100/auth/start?method=operator&next=/console/api, and
under "Your apps" add "Livepeer Studio" with the return address `http://localhost:3400/studio/callback`.
`.env.example` lists the variables.

With `ANY_GATEWAY=1` people choose the instance themselves: `docs/any-gateway.md`.

## How it works

- `lib/api.ts` is every call it makes.
- `lib/oauth.ts` signs people in: OAuth 2.1 with PKCE (`docs/agents.md`, "Apps"). The tokens are kept in the person's
  browser, in a cookie only Studio's server can open, so it has no database. `proxy.ts` renews them.
