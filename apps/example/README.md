# Postcard, an example app

A small app built on a Livepeer instance the way another team would build one. Someone describes a place and gets a
picture of it. They never hear of Livepeer: the app's server holds an API key, and whoever runs the app pays.

It uses the instance's public API and nothing else. `lib/apart.test.ts` fails if it imports a package of this
repository or a file outside this folder.

## Run it

From the repository's root, start an instance on sample data and then the app, each in its own terminal:

```bash
MOCK_ONLY=1 corepack pnpm dev
```

```bash
LIVEPEER_API_KEY=lpk_mock_only_demo_key corepack pnpm --filter @livepeer/example-app dev
```

Open http://localhost:3200. Sample data makes no files, so a new picture is drawn as a patch of colour. Pointed at an
instance on the network, it makes real pictures that cost money. `.env.example` lists the three variables.

## What to copy

- **The key stays on the server.** `lib/livepeer.ts` is every call the app makes. Use a shared key with a budget, from
  the console's API page, so the app can never spend more than you gave it.
- **The app knows whose picture is whose.** To the instance they are all the app's. `lib/album.ts` keeps each person's in
  a cookie only this server can open, and nothing is shown to anyone whose album it isn't in.
- **Files come from the app's own address** (`app/pictures/[id]/route.ts`).
- **A refusal is translated.** The instance's words go to the server's log, since they are about a key and a balance the
  person has never heard of.

## Before you open an app like this to the public

Add your own accounts and a limit for each person. Here, anyone who can open the page can spend the key's budget.

To let people use their own account on the instance instead, see "Apps" in `docs/agents.md`.
