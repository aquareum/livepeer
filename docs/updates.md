# Updates

"Is there an update?" Chat in the console says whether a newer version is ready, for which part, and leads to where it is
started. It starts nothing itself.

## 1. How it can tell

| The instance | What is compared | Where it leads |
|---|---|---|
| On Railway, with the app built from `main` | The versions `main` asks for, which the app was built knowing (`deploy/images/tags.mjs`, as `RELEASE_PARTS`), with those the last update set (`RUNNING_PARTS`, which `.railway/railway.ts` gives the app) | The run "Update the live site" on GitHub, which a person approves twice (`docs/railway.md`) |
| The Compose bundle | The commit it was set up or upgraded from (`APP_COMMIT`, which `./livepeer` writes) with `main`, by asking GitHub | One command to paste: `git pull && ./livepeer upgrade`, with `--network` where the engine is in the bundle |
| Anything else | Nothing | Chat says to look where it is hosted |

- On Railway the console and Studio follow `main` by themselves, so only the engine, discovery, payments, the wallet and
  sign-in can be behind. Nobody is asked anything over the network.
- For the bundle, GitHub is asked only when someone asks Chat, and is sent the commit and nothing else. A change to
  documents, the phone apps or the brand alone isn't called an update.
- Where it can't tell, it says so. `RUNNING_PARTS` first arrives with an update, so until then it leads to GitHub, whose first
  step only lists what would change.

`apps/web/lib/updates` does the comparing, `getUpdates` is the operation, and the words are in
`apps/web/lib/console-chat/lookups.ts`. No language model is asked.

## 2. Why Chat doesn't start it

Starting an update needs a key to the host. The smallest one Railway has can read the wallet's keys, so the console holds
none, and approving on GitHub stays a person's to do. On a server of one's own it would need Docker's socket, which is the
whole server.

## 3. Not yet

- **One press on a server of one's own.** It needs numbered releases first: every version is called 0.1.0 today.
- **Settings.** An update that changes only a setting in `.railway/railway.ts`, and no version, isn't noticed.
- **Keeping videos through an update of the engine** is issue #365. The card says they are lost.
