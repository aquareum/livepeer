# Buying ETH by card

An owner who runs their own clearinghouse pays the network from a wallet of ETH. They can send ETH they have, or buy it by
card. This is about the second. Customers paying an owner is something else: `docs/card-payments.md`.

## How it works

1. In **Set up payments** or **Add ETH**, the owner chooses an amount and presses **Pay by card**. It is offered only where the
   instance knows of a page that sells ETH.
2. That page, `/buy-eth`, opens in a new tab with the amount and the wallet's address. It says what is bought, where it goes and
   that MoonPay can't sell in New York.
3. **Continue to MoonPay** leads to MoonPay, for ETH on Arbitrum One sent to that address. MoonPay takes the card, shows its
   fee, asks who the buyer is, and sends the ETH straight to the wallet. We never hold money or ETH.
4. The console is watching the wallet as it does for ETH someone sends (`docs/clearinghouse-setup.md`), so it moves on by itself.
   Nothing MoonPay says is believed about whether the ETH came.

## One page for every instance

MoonPay sells only through a business it has approved. So that no owner has to apply, one instance has the keys and the page,
and the others lead to it. It is part of the web app and not a service of its own: it needs no database, and a second thing to
run would be one more to keep up.

| Variable | On | For |
|---|---|---|
| `ETH_CARD_URL` | Every instance that offers it | The page's https address, ending in `/buy-eth` |
| `MOONPAY_PUBLISHABLE_KEY`, `MOONPAY_SECRET_KEY` | The one instance with the page | MoonPay's keys. That instance uses its own page |

With none of them set, which is how it is today, nothing changes: the button says Continue and there is no `/buy-eth`. The
seller is named only on `/buy-eth`, so another can take MoonPay's place without every instance being updated.

The link is signed with the secret key over the whole query, so the address in it can't be changed on the way. It also carries
a keyed hash of the buyer's IP address, which MoonPay requires, so the link is made when they press and works only for them.
That address is the last one in `X-Forwarded-For`. MoonPay's rules: [signing](https://dev.moonpay.com/widget/on-ramp/customization/url-signing),
[parameters](https://dev.moonpay.com/widget/on-ramp/customization/parameters).

## Trying it

- **Pretend payments.** With `MOCK_ONLY=1` the instance has the page itself. Pretend to pay fills the sample wallet by the amount
  chosen; no card is charged and no ETH is sent. MoonPay's keys are ignored there.
- **MoonPay's test keys** (`pk_test_`, `sk_test_`) lead to MoonPay's sandbox, and the page says Test mode.

## Before real ones

- A business for MoonPay to approve, then its keys, with the owner's yes.
- MoonPay's sandbox hasn't been opened yet: the links follow its documentation and are checked only by our own tests.
- Whether the host in front of the page puts the buyer's own address last in `X-Forwarded-For`. If it doesn't, MoonPay refuses
  every link.
- The least that can be bought is $20 (`LEAST_CARD_USD`). When less than that is missing, $20 is bought.
- MoonPay takes its margin from the price, so a little less ETH comes than the dollars would buy. Setup accepts up to a tenth
  less, and Add ETH counts what came.
- Buyers in New York need another seller.
