"use client";

import { AppProviders, type AppProvidersProps, type LinkProps } from "@livepeer/user-app";
import NextLink from "next/link";

function Link({ href, ...props }: LinkProps) {
  return <NextLink href={href} {...props} />;
}

/** What the app's own screens need around them where they are shown inside the admin. */
export function AppScreens(props: Omit<AppProvidersProps, "Link">) {
  return <AppProviders {...props} Link={Link} />;
}
