import { EthMark } from "@livepeer/console";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ethSeller } from "@/lib/buy-eth";

import { BuyEthFrame } from "../frame";

export const metadata: Metadata = { title: "Buy ETH", robots: { index: false } };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ transactionStatus?: string | string[] }> };

/** Where the seller sends a buyer afterwards. Only the console knows when the ETH has arrived, so this says to go back there. */
export default async function BoughtEthPage({ searchParams }: Props) {
  const seller = ethSeller();
  if (!seller) notFound();
  const failed = (await searchParams).transactionStatus === "failed";
  return (
    <BuyEthFrame mark={<EthMark className="size-full" />} title={failed ? "That payment didn’t go through" : "Your ETH is on its way"} note={seller.kind === "pretend" ? "Pretend payment" : null}>
      <p className="mt-2 text-balance text-body text-muted-foreground">{failed ? "Close this tab to try again from your console." : "Close this tab and go back to your console. It shows your ETH when it arrives."}</p>
    </BuyEthFrame>
  );
}
