"use client";

import { Button, EmptyState } from "@livepeer/ui";
import { CloudOff } from "lucide-react";

import { accountHref, useAccountBase } from "./account-base";

/** A settings page whose data couldn't be read: says so, and offers the page again in place of controls that might be wrong. */
export function SettingsUnavailable({ title, body, href }: { title: string; body: string; href: string }) {
  const base = useAccountBase();
  return (
    <EmptyState
      icon={CloudOff}
      title={title}
      body={body}
      action={
        <Button asChild>
          <a href={accountHref(href, base)}>Try again</a>
        </Button>
      }
    />
  );
}
