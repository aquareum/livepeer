# Setting up a clearinghouse of your own

A clearinghouse pays the GPU operators for each job. `./livepeer clearinghouse` sets one up beside the instance in the Compose
bundle, with the wallet it pays from. The console's page at `/console/funding/clearinghouse` shows the command and follows it.

## What the command does

`packages/cli/lib/clearinghouse-setup.mjs`, in this order. Each step finds out first whether it is already done, so stopping
and running it again carries on.

1. Makes the credentials `setup --network` makes, and builds the pinned signer's image.
2. Asks which wallet pays. A new one is made on the server, offline, by livepeer/node's own `livepeer-chain`. Its file and
   password are shown once to be saved, and the password has to be pasted back before the address is shown. Or it takes the
   file and password of one you have, and checks they open. The password is never shown as it is typed.
3. Works out the ETH to send, waits for it, and sets it aside in Livepeer's TicketBroker contract.
4. Runs `setup --network`, `connect-engine --grant-usd <limit>` and `setup --network`.

Run again later, it sets aside ETH you have added, and fills the reserve first if that is short.
`./livepeer clearinghouse withdraw` takes everything back. The network holds it for two rounds, about two days, and the signer
refuses to pay meanwhile. Run it once to ask and once to finish.

## How much ETH

- **For jobs:** the limit, at Chainlink's price for ETH.
- **Reserve:** 0.05 ETH. An orchestrator can claim a hundredth of it and sizes its tickets to fit, so that has to cover the
  dearest single job the signer pays for: `MaxBatchEV` in `deploy/config/signer.toml`, 0.0003 ETH. 0.03 ETH is too little and
  0.035 ETH is enough (R12 in `docs/engine-requests.md`). It is paid from only once the deposit runs out.
- **Fees:** 0.0005 ETH stays in the wallet.

A deposit within a tenth of what was asked for is enough, since exchanges take a fee from what is sent.

**If `MaxBatchEV` goes up, the reserve has to as well**: `RESERVE_WEI` in `packages/cli/lib/clearinghouse.mjs` and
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

## How the page follows it

The command posts to `/api/setup/clearinghouse` at each step and every ten seconds, signed with `SESSION_SECRET`. The app keeps the
last report in `instance_settings`. It holds amounts and the wallet's public address, never a key. With nothing heard for a minute
the page says setup isn't running (four minutes while the network starts, since the app restarts then). The page only shows
what it is told: a report that is lost stops nothing. Once payments run it says so and stays there until Done is pressed, which
loads Funding afresh, since the app has restarted on the network.

The page is served only in the bundle (`LIVEPEER_BUNDLE=1`, which Compose sets), on an instance that doesn't sell, to whoever may
manage grants. An instance on the test sign-in is asked to run `./livepeer setup --identity` first, because the test sign-in
stops once it is on the network and would lock its owner out half way.

## The RPC

Arbitrum's public one, unless `--rpc-url` names another. It promises no uptime and limits how often it is asked, so an instance
in steady use should have its own. An RPC address often has a key in it, so no message repeats it.

## What has been tried

On 26 December 2026, with the pinned signer's own `livepeer-chain` against a local copy of Arbitrum One and pretend ETH: a new
wallet and one of your own, wrong passwords, too little ETH and then the rest, setting aside, asking for it back, finishing
after two rounds, and adding ETH again. The runs with a new wallet were repeated with v1.0.14 and the 0.05 ETH reserve. The console's page followed a whole run, through the app's restart, to Funding.
The wallet tool ran in Docker under the rules above. The engine, Batteries and the start of the network were stand-ins. Not
tried: the real images started together, real ETH, or a paid job.
