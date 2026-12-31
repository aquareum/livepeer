# Updates

System in the console says which version runs and whether there is a newer one. Chat answers "Is there an update?" with the same.
On a server of one's own, an owner installs it from there with one press.

## 1. How it can tell

| The instance | What is compared | How it is installed |
|---|---|---|
| The Compose bundle, with the helper that installs updates | The commit it was set up or upgraded from (`APP_COMMIT`, which `./livepeer` writes) with the newest release on GitHub | **Update**, in System or Chat |
| The Compose bundle, without it | The same | One command to paste: `./livepeer update` |
| On Railway, with the app built from `main` | The versions `main` asks for, which the app was built knowing (`deploy/images/tags.mjs`, as `RELEASE_PARTS`), with those the last update set (`RUNNING_PARTS`, which `.railway/railway.ts` gives the app) | The run "Update the live site" on GitHub, which a person approves twice (`docs/railway.md`) |
| Anything else | Nothing | Where it is hosted |

- GitHub is asked when someone opens System or asks Chat, at most every ten minutes, and is sent the commit and nothing else. A
  change to documents, the phone apps or the brand alone isn't called an update.
- Until the first release is published, the bundle is compared with `main`, and the command is `git pull && ./livepeer upgrade`.
- On Railway the console and Studio follow `main` by themselves, so only the engine, discovery, payments, the wallet and
  sign-in can be behind. Nobody is asked anything over the network. `RUNNING_PARTS` first arrives with an update, so until
  then it leads to GitHub, whose first step only lists what would change.

`apps/web/lib/updates` does the comparing and `getUpdates` is the operation. No language model is asked.

## 2. What an update does

`./livepeer update` and the button do the same (`packages/cli/lib/update.mjs`):

1. **Checks the version.** It must be a published tag, on `main`, that follows the commit running here, and whose
   `updatesFrom` in `release.config.json` isn't newer than what runs here. A folder with changes or commits of its own is
   refused, since they would be lost.
2. **Builds it** beside what runs. Nothing is stopped, and if it can't be built nothing has changed.
3. **Waits for what is being made**, for a quarter of an hour at the most (section 3). When something is
   being made, Update asks first whether to wait for it or stop it, and what is stopped is lost. `--now` doesn't wait.
4. **Stops the instance and copies it**: each database, the engine's records, the code's commit, `.env` and the images. The
   newest three copies stay in `.data/before-update/`, readable by the server's own account only. They hold what the instance
   holds, passwords and keys included.
5. **Starts the new version, the app last.** Everything else must be running first, so nobody reaches a half-updated one.
6. **Goes back by itself** if a part doesn't start: the old code, settings, images and databases, as they were in step 4.
   Nothing made in between is lost, because the app wasn't open.

An update cut off by a power cut or a restart of the server leaves a note of how far it was (`.data/update.json`). The helper,
or the next `./livepeer update`, puts the old version back first.

The payment provider's state is copied but never put back by itself: an older record of what was promised could promise the
same money twice.

## 3. Videos during an update

A busy gateway is never quiet, so the update doesn't wait for a quiet moment. It makes one, and nobody is refused a video:

1. Once the new version is built, **new videos wait in line** instead of starting. People see "Waiting", as for any that
   hasn't started, and can cancel one for nothing.
2. **Those being made finish.** The engine makes 16 at once and none for longer than 15 minutes, so that is the longest this takes,
   however many people ask for more. What waits in the engine's own queue is kept there over a restart.
3. With none left, **everything else stops starting too**: an answer from Chat or a run in Playground is refused with "an update is
   being installed". It counts once more, and answers on their way get to arrive.
4. When the update is in, or was called off or went back, **the line starts by itself**, the first asked for first. As many start
   as the engine takes, and whoever asks next waits behind the line until it is gone.

A line is generations with `held_at` set and nothing sent to the engine, so nothing is charged while one waits, and it is in the
database that is copied and put back. `apps/web/lib/updates/install.ts` decides what may start (`doorNow`),
`packages/api-client/src/generation/line.ts` sends the line, and `apps/web/lib/generations/line.ts` looks every five seconds. A
picture given to a model gets a new address as it is sent, since the first has run out. One that can't be sent for a day is given up,
unpaid. If the helper falls silent the line goes within a minute.

The engine finishes the queued jobs it has begun before it stops (`LPB_ASYNC_DRAIN_TIMEOUT_S` and `stop_grace_period` in
`deploy/compose.yaml`), so those aren't waited for.

## 4. The helper

The console has no power over the server. The `updater` service has: it holds Docker's socket, which is the whole server. So:

- It listens on nothing. Every five seconds it asks the console whether an owner pressed Update
  (`POST /api/updates/helper`, with `UPDATES_TOKEN`, which only the two of them have).
- All it takes from the answer is a version's number. It checks that number itself against the repository the folder was
  cloned from, as in step 1, so a console someone broke into can install a published release early and nothing else.
- Only an owner can press Update, after confirming it's them. The press is in Activity.

`./livepeer setup` turns it on for a new instance that a person sets up at a terminal. An instance from before, and one an
agent or a script sets up, starts it with `./livepeer updates on`. `./livepeer updates off` takes it away, and updates are then
`./livepeer update` on the server.

It isn't offered where the database is somewhere else (`DATABASE_URL`), since it couldn't put that back.

## 5. Making a release

Change `version` in `release.config.json` in a pull request. Once it is on `main` and its checks pass,
`.github/workflows/release.yml` tags that commit and publishes the notes, which GitHub writes from the pull requests' titles. Merging
that change is releasing: every instance sees it within minutes.

Set `updatesFrom` to the new version when an instance can't get there by itself, for example when the engine's database must be
reset. The console then says to follow `AGENTS.md`, "Upgrade".

## 6. Not yet

- **One press on Railway.** Its smallest key can read the wallet's keys, so the console holds none, and approving on GitHub stays a
  person's to do. That update doesn't wait for videos either: the card says those being made are lost.
- **Updating with nothing in line.** New videos wait for up to a quarter of an hour. Letting a second engine take them while the
  first finishes needs a change to the engine (#365).
- **Settings on Railway.** An update that changes only a setting in `.railway/railway.ts`, and no version, isn't noticed.
