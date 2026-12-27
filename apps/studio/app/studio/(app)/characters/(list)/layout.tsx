import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { instance } from "@/lib/api";

/** Checked before the outline of the page is sent, after which an instance without characters couldn't answer with a 404. */
export default async function CharactersLayout({ children }: { children: ReactNode }) {
  if (!(await instance()).content.characters) notFound();
  return children;
}
