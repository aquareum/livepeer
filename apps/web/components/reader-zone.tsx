"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { sayZone } from "@/lib/zone-cookie";

/** Tells the server which time zone this browser is in, and has the page counted again where that isn't what it went by. */
export function ReaderZone({ counted }: { counted: string | undefined }) {
  const router = useRouter();
  useEffect(() => {
    if (sayZone(document, Intl.DateTimeFormat().resolvedOptions().timeZone, counted)) router.refresh();
  }, [counted, router]);
  return null;
}
