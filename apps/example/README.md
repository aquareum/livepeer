# Postcard, an example app

A small app built on a Livepeer instance the way another team would build one. Someone signs in with their account on
the instance, makes a picture and sees it in their library. It runs on its own, at its own address.

It uses the instance's public API and nothing else. `lib/apart.test.ts` fails if it imports a package of this
repository or a file outside this folder. What it can't do that way is written down in `docs/studio-as-an-app.md`.

## Run it

From the repository's root, start an instance on sample data and then the app, each in its own terminal:

```bash
MOCK_ONLY=1 corepack pnpm dev
```

```bash
corepack pnpm --filter @livepeer/example-app dev
```

Open http://localhost:3200. Sample data makes no files, so a new picture is drawn as a patch of colour. Pointed at an
instance on the network, it makes real pictures that cost money.

`.env.example` lists the three variables. The instance needs both its API and its MCP server on.

## How it signs someone in

`lib/oauth.ts` is all of it: OAuth 2.1 with PKCE, as `docs/agents.md` describes. The tokens are kept in the person's
browser, in a cookie only this app's server can open, so the app has no database. `proxy.ts` renews them.
