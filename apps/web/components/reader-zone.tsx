"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { ZONE_COOKIE } from "@/lib/zone-cookie";

/** Tells the server which time zone this browser is in, and has the page counted again where that isn't what it went by. */
export function ReaderZone({ counted }: { counted: string | undefined }) {
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here || here === counted) return;
    document.cookie = `${ZONE_COOKIE}=${encodeURIComponent(here)};path=/;max-age=31536000;samesite=lax`;
    router.refresh();
  }, [counted, router]);
  return null;
}
