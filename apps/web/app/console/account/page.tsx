import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your account" };

/** A person's own account in the console's shell, so opening it from there doesn't leave the console. The pages are the ones at `/studio/settings`. */
export { default } from "@/app/(app)/studio/settings/page";
