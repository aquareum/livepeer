"use client";

import { ApiPageLoading } from "@livepeer/user-app";
import { usePathname } from "next/navigation";

/** The outline of whichever API page is being opened. */
export function ApiLoading() {
  const page = usePathname().split("/")[3];
  return <ApiPageLoading current={page === "playground" ? "/playground" : page === "models" ? "/models" : ""} />;
}
