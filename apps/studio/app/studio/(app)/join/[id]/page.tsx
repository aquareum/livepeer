import type { Metadata } from "next";

import { Join } from "@/components/join";
import { accounts } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Join a workspace" };

export default async function JoinPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Join invitation={(await reading(accounts())).invitations.find((entry) => entry.id === id) ?? null} />;
}
