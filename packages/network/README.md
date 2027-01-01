# The network without Docker

One command that runs what an instance needs for real jobs, on your own machine: the engine, discovery, the clearinghouse and
the signer. The Docker bundle runs the same four (`deploy/compose.yaml`, the `network` profile). This is for where Docker
isn't, such as Studio on a computer, which has the same programs inside it (`lib/own.mjs`, `docs/desktop.md`). It runs on macOS and Linux. It can't run on Windows until the clearinghouse and
signer do (R17 in `docs/engine-requests.md`).

```sh
corepack pnpm install
node packages/network/bin/livepeer-network.mjs build    # once for each version; needs git, Go 1.27.5, a C compiler and uv
node packages/network/bin/livepeer-network.mjs wallet   # makes the wallet that pays, and has you save a copy
node packages/network/bin/livepeer-network.mjs start    # Ctrl+C stops everything
```

To pay from a wallet you already have, put its file and password in `secrets/keystore.json` and `secrets/keystore-password`
in the folder below, instead of running `wallet`. Then write `on` in `secrets/set-aside` if ETH in it may be set aside for jobs.

**ETH in this wallet is set aside for jobs as soon as `start` sees it**, as in the bundle. How much to send, and what the
reserve is for: `docs/clearinghouse-setup.md`.

## Connecting an instance to it

With both running, and `ENGINE_URL=http://127.0.0.1:8090` in the instance's `.env`:

```sh
node packages/network/bin/livepeer-network.mjs admin-key |
  ./livepeer connect-engine --admin-token-stdin --engine-url http://127.0.0.1:8090 --grant-usd 50
```

The engine gives its first admin key once. `connect-engine` keeps it in `.env`. It ends by naming the Docker bundle's next
step: here, restart the instance instead.

## Taking ETH back

There is no command for it here yet (`./livepeer clearinghouse withdraw` is the bundle's). By hand, write `off` in
`secrets/set-aside` first, or what comes back is set aside again. Then run `livepeer-chain ticketbroker unlock --submit`, and
`livepeer-chain ticketbroker withdraw --submit` about two days later, each with `--keystore-file`,
`--keystore-password-file` and `--rpc-url-file` naming the files in `secrets/`. `livepeer-chain` is in
`packages/network/out/`.

## How it works

- **Four programs, and one small one of ours** that sets ETH aside. They are separate processes, started in order. If one
  stops, the rest are stopped, because half of them can't pay for a job.
- **Only the signer and that small program are told where the wallet is.** Each program is given its own settings and none of
  ours. They all run as you, though, so this is less separation than the bundle's containers give: a program on your
  machine that can read your files can read the wallet. Keep only a small balance in it.
- **Nothing answers other machines.** Everything listens on 127.0.0.1. Only the engine's port is fixed (`--port`), and the
  others are whichever are free.
- **The settings are the bundle's own** (`deploy/config`), with paths and ports given on top, and the versions are the
  pins in `release.config.json`.
- **Everything it keeps is in one folder,** `~/.livepeer/network` unless `--dir` says otherwise: the wallet and keys in
  `secrets/`, each program's records, and `logs/`.

If the command is killed outright, its programs can be left running. The next `start` finds them and says so.

## Before this can be given to anyone

**The clearinghouse has no licence.** Its repository publishes none at our pin or since, so what `build` makes stays on the
machine that made it, and this package's check on GitHub keeps no copy. The Mac app made for trying has it inside, which the
owner agreed to on 1 January 2027: the clearinghouse is the organisation's own. The engine and `livepeer/node` are MIT.

After that: ready-made builds for each kind of machine, signed for macOS. `build` makes them for the machine it runs on. What it
makes has the engine's own Python inside and can be moved to another folder.

## Checking it

`pnpm --filter @livepeer/network test` starts the real programs once they are built, on an empty wallet made for the test,
and runs no job. `.github/workflows/network.yml` does that on Linux and macOS. No paid job has been run through it.
