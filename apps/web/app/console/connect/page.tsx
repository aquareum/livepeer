import { ConsolePage } from "@livepeer/console";
import type { Metadata } from "next";

import { CONNECT_LINE, ConnectView } from "@/components/connect-view";

export const metadata: Metadata = { title: "Connect" };

/** The same page as the app's, for a team that has no app. */
export default function Page() {
  return <ConsolePage title="Connect" description={CONNECT_LINE}><div className="max-w-[1040px]"><ConnectView /></div></ConsolePage>;
}
