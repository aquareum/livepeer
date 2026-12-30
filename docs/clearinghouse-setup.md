# Setting up a clearinghouse of your own

A clearinghouse pays the GPU operators for each job, from a wallet of ETH. A new instance installed by a person gets one of
its own, wallet included, so in the console they only choose an amount and send the ETH for it.

## What the install does

`./livepeer setup`, run in a terminal on a new instance (`packages/cli/lib/clearinghouse-setup.mjs`). Each step finds out first
whether it is already done, so stopping and running it again carries on.

1. Asks whether people will be charged, and for a domain. One that charges is set up the same way, and takes cards once
   its Stripe keys are there (`docs/card-payments.md`).
2. Makes the credentials `setup --network` makes, and builds the pinned signer's image.
3. Asks which wallet pays. A new one is made on the server, offline, by livepeer/node's own `livepeer-chain`. Its file and
   password are shown once to be saved, and the password has to be pasted back. Or it takes the file and password of one you
   have, and checks they open. The password is never shown as it is typed.
4. Starts the engine, the payment services and the bundle's own sign-in, and connects the instance with a limit of a cent,
   the least the engine will start one with. The signer starts with an empty wallet.
5. Prints the link that makes its first owner.

From then on every page shows the instance's own figures, starting at nought. With `--json`, `--mock-only` or no terminal,
setup makes no wallet and the instance runs on sample data, as agents, tests and demos want it. `./livepeer clearinghouse`
in a terminal moves such an instance to real jobs, by steps 2 to 5.

## What the console does

`/console/funding/clearinghouse` asks how much jobs may spend, and works out the ETH for it. That amount is kept, so it doesn't
move with the price while someone is sending it. The page then reads the wallet on Arbitrum One every few seconds: too little,
enough, set aside. Once it is set aside the app raises the engine's limit to the amount chosen
(`apps/web/lib/operator/clearinghouse.ts`). That happens at whichever visit to the console finds it so, so the page can be closed.

Where the instance knows a page that sells ETH, the amount can be paid by card instead (`docs/buying-eth.md`).

It is served only in the bundle (`LIVEPEER_BUNDLE=1`, which Compose sets), on an instance that doesn't sell, to whoever may
manage grants. On sample data it shows the command instead, and never an address.

## Setting ETH aside

A small program beside the signer (`wallet` in `deploy/compose.yaml`, `packages/cli/lib/set-aside.mjs`; on Railway, `docs/railway.md`, section 3) looks at the wallet
every 4 seconds and moves what arrives into Livepeer's TicketBroker contract, the reserve first. All of it is set aside but
0.0005 ETH for fees, so adding money later is only sending ETH. `docker compose logs wallet` says what it has done, and
`./livepeer doctor` says when it can't.

Whenever more is set aside, the engine's limit is raised by what arrived, once, and never past what the wallet has
(`countArrival`). It makes no difference who sent it or how much was asked for. **Add ETH** on Funding only gives the amount and
the address, and says when it has come (`chooseTopUp`). The app looks when someone who manages money opens Funding, and about
every five minutes otherwise. Two more cases raise the limit to all the wallet has: the first look at a wallet, and a limit
that runs out while there is still ETH, which happens because paying for jobs costs a little more or less than they were
counted at. So the way to cap what jobs spend is to keep less ETH in the wallet.

### Taking it back

**Take your ETH back** on Funding (Manage, on the Reserve line) stops jobs and takes back all that is set aside, reserve included.
The network has no way to give back a part. It holds the ETH for two rounds, about two days, and then the program takes it, so
nobody has to come back to finish. It comes to the instance's own wallet. To move it on, its owner opens that wallet with the file
and password they saved. **Start payments again** calls it off before then, and afterwards sets aside what is in the wallet, with
the same share of it in reserve as before.

The console never has the wallet. It keeps what was asked, and the program reads that at `/api/wallet` (`APP_URL`) as it looks: `on`,
`back`, or `again` with the share. While the app doesn't answer, the program goes on setting aside what arrives, unless ETH is on
its way back or nothing is set aside. Funding offers this only when the program has asked in the last five minutes.

`./livepeer clearinghouse withdraw` does the same on the server, without the console. It turns the program off, then takes everything back. The network holds it for two rounds, about two
days, and the signer refuses to pay meanwhile. Run it once to ask and once to finish. `./livepeer clearinghouse` says what
the wallet has, and turns it on again.

## How much ETH

- **For jobs:** the limit, at Chainlink's price for ETH.
- **Reserve:** 0.05 ETH. An orchestrator can claim a hundredth of it and sizes its tickets to fit, so that decides the
  dearest single job it can pay for, about $0.65 with 0.05 ETH. For 0.0003 ETH, 0.03 ETH is too little and 0.035 ETH is
  enough (R12 in `docs/engine-requests.md`), so allow about 120 times the job: some 0.09 ETH for $1.20, and 0.22 ETH for $3.
  A dearer job is refused before anything is paid. Funding says what the reserve covers right now, worked out the same way
  (`largestJobUsd`). The signer's own limit, `MaxBatchEV` in `deploy/config/signer.toml`, is
  0.01 ETH, more than any model costs. It is paid from only once the deposit runs out.
- **Fees:** 0.0005 ETH stays in the wallet.

A deposit within a tenth of what was asked for is enough, since exchanges take a fee from what is sent.

**To pay for dearer jobs on every new instance, raise the reserve**: `RESERVE_WEI` in `packages/cli/lib/clearinghouse.mjs` and
`CLEARINGHOUSE_RESERVE_ETH` in `packages/api-client/src/operator/clearinghouse.ts`, which a test keeps equal. It also relies on
orchestrators running livepeer/node v1.0.11 or later. An older one asks for tickets of a fixed size, which can be too large
for this reserve.

## The wallet

The signer signs payments with nobody there, so the key and its password are both on the server, in `deploy/secrets/`. Whoever gets
into the server can take what the wallet holds and has set aside, reserve included. So it should be a wallet used for nothing
else, with no more in it than is needed. A multisig or hardware wallet can send ETH to it and can't be it.

`livepeer-chain` makes no recovery words, so the file and password are the only copy. It also can't send ETH to an address,
so ETH leaves the wallet through an app that opens the file, such as MetaMask.

A file made by Foundry's `cast` is refused: the signer needs the `address` in it.

## The RPC

Arbitrum's public one, unless `--rpc-url` names another, for `setup` or `clearinghouse`. The console reads through it too. It promises no uptime and limits how often it is asked, so an instance
in steady use should have its own. An RPC address often has a key in it, so no message repeats it.

## What has been tried

On 26 December 2026, a whole install in Docker with the pinned engine, Clearinghouse Batteries, signer and discovery, Keycloak
and a local copy of Arbitrum One with pretend ETH: the wallet made and saved, everything started and connected, the owner's
link opened and an account made. In the console, an amount chosen and changed, too little ETH and then the rest, and Funding
with the limit raised by the engine. Then more ETH added, asked for back, taken back after two rounds and left alone, and
payments started again. An install stopped at the wallet and carried on, and an instance
moved from sample data to real jobs with a wallet of its owner's, after a wrong file and a wrong password.

On 27 December 2026, the real program and the app's own functions against a local copy of Arbitrum One with pretend ETH: asked for
back, called off, asked for again, taken back after two rounds, left alone while the app was down, and set aside again. Telling
the network took up to 12 seconds, and starting again about 5. Not tried with real ETH.

On 27 December 2026, the whole install again on a clean machine by the public instructions alone, with every image built by
Compose, up to the page that waits for ETH: on a new instance, and on one moved from sample data. The first run found that a
new wallet couldn't be made at all: the wallet's tool looks in the image's home folder, which only the image's own account may
open. It is given another home now.

Not tried there: a server with a domain, Windows, real ETH, or a paid job.
