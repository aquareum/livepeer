import { EthMark } from "@livepeer/console";
import { Button } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BUY_ETH_PATH, ethSeller, purchaseOf } from "@/lib/buy-eth";
import { inTestMode } from "@/lib/buy-eth/moonpay";

import { BuyEthFrame } from "./frame";

// The address says which wallet, so the next site is told only which site this is.
export const metadata: Metadata = { title: "Buy ETH", robots: { index: false }, referrer: "strict-origin" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Where an owner of any instance buys ETH for their own wallet by card. Says what is bought and where it goes, then leads to the seller. */
export default async function BuyEthPage({ searchParams }: Props) {
  const seller = ethSeller();
  if (!seller) notFound();
  const asked = await searchParams;
  const purchase = purchaseOf({ get: (name) => asked[name] }, seller);
  const mark = <EthMark className="size-full" />;
  if (!purchase) {
    return (
      <BuyEthFrame mark={mark} title="Start from your console" note={null}>
        <p className="mt-2 text-balance text-body text-muted-foreground">This page needs to know which wallet the ETH is for. Open Funding in your own console and press Add ETH.</p>
      </BuyEthFrame>
    );
  }
  const { usd, address } = purchase;
  const pretend = seller.kind === "pretend";
  const amount = `$${usd.toLocaleString("en-US")}`;
  return (
    <BuyEthFrame mark={mark} title={`Buy ${amount} of ETH`} note={pretend ? "Pretend payment" : inTestMode(seller.keys) ? "Test mode" : null}>
      <p className="mt-1 text-balance text-body text-muted-foreground">{pretend ? "No card is charged and no ETH is sent." : "On Arbitrum One, the network Livepeer uses."}</p>
      <div className="mt-5 rounded-2xl border border-hairline bg-muted px-4 py-3">
        <p className="text-caption text-muted-foreground">Goes straight to your wallet</p>
        {address ? <code className="mt-1 block font-mono text-[13px] leading-5"><span className="inline-block">{address.slice(0, 21)}</span><span className="inline-block">{address.slice(21)}</span></code> : <p className="mt-1 text-body">The sample wallet</p>}
      </div>
      <form action={`${BUY_ETH_PATH}/pay`} method="post" className="mt-5">
        <input type="hidden" name="usd" value={usd} />
        {address ? <input type="hidden" name="address" value={address} /> : null}
        <Button type="submit" size="lg" variant="primary" className="w-full">{pretend ? "Pretend to pay" : <>Continue to MoonPay<ArrowUpRight /></>}</Button>
      </form>
      <p className="mt-4 text-balance text-[13px] leading-5 text-muted-foreground"><span className="font-medium text-foreground">In New York?</span> MoonPay can&rsquo;t sell ETH there. Go back and send ETH you already have.</p>
      <p className="mt-2 text-balance text-[13px] leading-5 text-muted-foreground">{pretend ? "With real payments, MoonPay shows its fee before you pay." : "MoonPay shows its fee before you pay. Only pay if you came here from your own console."}</p>
    </BuyEthFrame>
  );
}
