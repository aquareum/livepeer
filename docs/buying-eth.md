# Buying ETH in the console

An owner who runs their own clearinghouse pays the network from a wallet of ETH. They can send ETH they have, or buy it where
they are asked for it. This is about the second. Customers paying an owner is something else: `docs/card-payments.md`.

**Today it works on sample data only.** With `MOCK_ONLY=1` every step can be tried: no code is sent, nothing is charged and no
ETH moves. On any other instance nobody sells ETH yet, so nothing is offered and nothing changes.

## How it works

1. In **Set up payments** or **Add ETH**, the owner chooses an amount and sees what it costs: the ETH, what the seller takes,
   and what they pay.
2. **Buy with Apple Pay** asks for an email address and a US cell phone number, and the seller sends a code to each. Neither is
   kept by the instance.
3. They pay with Apple Pay, or Google Pay on Android. The ETH goes from the seller straight to the wallet. We never hold money or
   ETH.
4. The console watches the wallet as it does for ETH someone sends (`docs/clearinghouse-setup.md`), so it moves on by itself.
   Nothing the seller says is believed about whether the ETH came.

All of it stays on the page. The seller is behind one interface, `EthSeller` in `packages/api-client/src/operator/eth-seller.ts`,
and `ethSeller()` in `apps/web/lib/operator/eth-seller.ts` says which one an instance has. Its name is in the screens' words
in one component, `packages/console/src/components/buy-eth.tsx`, since a buyer has to agree to its terms.

## Why Coinbase

Its Headless Onramp sells ETH on Arbitrum One to someone with no Coinbase account, inside the page. Asked with a key on
30 December 2026, for quotes only:

- $1.22 on $50 and $2.44 on $100, with no least fee and nothing for the network. Its price for ETH was 3.1% above the market's,
  so what arrived was worth 5.3% less than was paid. The console shows the two as one amount.
- In New York it sells ETH only on Ethereum and Base. California, Texas and Washington have Arbitrum.
- USDC on Arbitrum had the same fee and no markup. Buying that and changing it to ETH would cost about 3%, and would need the
  program that has the wallet to be allowed to trade. It isn't today, on purpose.

MoonPay charges up to $4.50 on any small amount through a partner. Stripe doesn't sell ETH on Arbitrum.

## Limits

- `LEAST_BUY_USD` ($5) and `MOST_BUY_USD` ($450) in one go. Someone new to Coinbase may spend $500 a week and buy 15 times, until
  they [confirm who they are](https://docs.cdp.coinbase.com/onramp/headless-onramp/limits-upgrade).
- US cell phone numbers only.

## Before real payments

- A registered business for Coinbase to approve, then its key, with the owner's yes.
- **One shared seller.** No owner should have to apply, so one service would hold the key and every instance would ask it for
  quotes, codes and orders. It would be open to the internet and send texts, so it needs limits and an entry in
  `docs/threat-model.md` first.
- **Each web address.** Coinbase shows its button only on addresses on its list, each of which also serves a file from it.
  Whether that can be automatic for instances we don't run is a question for Coinbase, and decides how the button is shown.
- The button to pay is Coinbase's own, in a frame. It replaces ours on the last step. On a computer outside Safari it is a code to
  scan with an iPhone.
- What the seller answers may take minutes and can fail after paying. The console now only waits.
- [How it works](https://docs.cdp.coinbase.com/onramp/headless-onramp/overview) ·
  [the order](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/onramp/create-an-onramp-order), where `isQuote` asks only the price.
