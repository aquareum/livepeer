import { ConsolePage } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { CONNECT_LINE, ConnectView } from "@/components/connect-view";

export const metadata: Metadata = { title: "Connect" };

/** The same page as the app's, for a team that has no app. */
export default function Page() {
  return <ConsolePage title="Connect" description={CONNECT_LINE}><div className="max-w-[760px]"><ConnectView /></div></ConsolePage>;
}
