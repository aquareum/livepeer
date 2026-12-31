# Moving an instance to Railway

A plan, written on 31 December 2026. Nothing here is built. Moving to a server of one's own is, and
`deploy/README.md`, "Back up, or move to another machine", describes it.

## What a person does

They have an instance on their own computer, from `./livepeer setup`, and want it on Railway. They sign in with
`railway login` and run `./livepeer move --to railway`. It ends with the new address. The old copy stays off, and
`./livepeer move --undo` brings it back while the new one is off.

## What has to travel

| What | From | To |
| --- | --- | --- |
| The services and their settings | the bundle | `.railway/railway.ts`, which describes them already |
| Secrets | `.env`, `deploy/network.env`, `deploy/secrets/` | Variables, under the names in `docs/railway.md`, section 3 |
| The app's, sign-in's and card payments' databases | `db-data`, as SQL | Railway's Postgres |
| Uploads and videos | the bundle's storage | the `media` bucket, one file at a time over S3 |
| The engine's and the payment provider's records | `engine-data`, `paid-state` | volumes of the same names |

The project file can carry none of the last four: it holds settings, and keeps secrets by `preserve()`.

## Filling the volumes and databases

**`railway volume files upload` doesn't suit this.** In the CLI's source (5.91.2, `commands/volume.rs` and
`commands/volume/sftp.rs`) it needs a running deployment of the service, and an SSH key registered with the person's
Railway account. So the engine would already be running on an empty database while its file was replaced. Railway's
documentation says neither.

**Proposed: the services fetch their own part, before they start for the first time.**

1. The command stops the bundle and makes one locked part for each volume and one for the databases, in the format of
   `packages/cli/lib/locked-file.mjs`, with a key made for this move alone.
2. It puts the parts in the instance's own private bucket.
3. It applies the project with `engine`, `paid` and `app` each running a small receiver from the app's image instead
   of their own program. A receiver has the volume, or the database's address, and the key. It fetches its part, checks
   it, puts it in place, and only then reports healthy. It refuses to write where there is data.
4. When all three are healthy, it puts in the secrets and applies the project as it normally is. The volumes stay, and
   the real programs start on full ones.
5. It deletes the parts from the bucket and the key from the variables.

This needs no SSH key and no public address for the database, and no change to the engine's or payment images. The
receiver can be tried without Railway, against the bundle's own storage and Postgres.

## Addresses

Each has to change in the places `packages/cli/lib/move.mjs` changes them for a server. One thing differs: on Railway
sign-in has an address of its own, not a path on the app's. Passkeys belong to an address, so people sign in with a
password and add a new one.

## If it stops halfway

Nothing starts on Railway until step 4, so before that the old copy is started again and the new project can be
deleted. From step 4 on, the old copy stays off: two copies must never pay from the same wallet.

## To find out in a test project

- A service keeps its volume when its image changes from the receiver to the real program.
- The bucket takes uploads from outside Railway, with credentials the CLI gives.
- The first apply works on an empty project, and what a project token may do.
- How long it takes, and what a month costs at rest.
- A whole move with an empty wallet: sign-in, an API key, an uploaded picture, a grant and the wallet's address are
  the same afterwards.
