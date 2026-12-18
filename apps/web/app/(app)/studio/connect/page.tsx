import { Page } from "@livepeer/ui";
import type { Metadata } from "next";

import { CONNECT_LINE, ConnectView } from "@/components/connect-view";

export const metadata: Metadata = { title: "Connect" };

export default function ConnectPage() {
  return <Page title="Connect" description={CONNECT_LINE}><ConnectView /></Page>;
}
