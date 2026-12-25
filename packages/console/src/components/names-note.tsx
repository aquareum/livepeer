"use client";

import { Button, Sheet } from "@livepeer/ui";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";

import { useOperatorRole } from "../shell/role";
import { GapNote } from "./parts";

/** Where the people's names and emails came from, and if they couldn't be read, why. */
export type PeopleNames = "provider" | "sign-in" | "not_allowed" | "unavailable" | "none";

/** Where people sign in, for an owner who has to change something there. */
export interface SignInConsole {
  /** The realm people sign in to, and this instance's client in it. */
  realm: string;
  clientId: string;
  /** Keycloak's own console, at that realm's clients. */
  url: string;
}

/**
 * Said when sign-in won't let the instance read people. It needs someone to act, so it is a line of its own with
 * the way to fix it, for an owner. Anyone else is told who can.
 */
function NamesRefused({ signIn }: { signIn: SignInConsole | null }) {
  const owner = useOperatorRole() === "owner";
  const [open, setOpen] = useState(false);
  return (
    <>
      <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-hairline bg-card px-4 py-2.5 text-[13px] leading-[18px]">
        <TriangleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
        <p className="min-w-0 flex-1 basis-[28ch]">
          Names and emails aren’t showing, because Keycloak hasn’t let this instance read them.{owner ? "" : " An owner can fix this."}
        </p>
        {owner ? <Button size="sm" variant="outline" onClick={() => setOpen(true)}>How to fix</Button> : null}
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Let this instance read names and emails" description={`Three changes in Keycloak’s console${signIn ? `, in the ${signIn.realm} realm` : ""}. Open Clients, then ${signIn ? signIn.clientId : "this instance’s client"}.`}>
        <ol className="mt-4 flex list-decimal flex-col gap-3 pl-5 text-[13px] leading-[19px] marker:text-subtle-foreground">
          <li><span className="font-medium">Settings.</span> Under Capability config, tick Service account roles, and save. A tab of that name appears.</li>
          <li><span className="font-medium">Service account roles.</span> Assign role, choose Client roles, search for <span className="font-mono text-[12px]">view-users</span>, tick it and assign.</li>
          <li><span className="font-medium">Client scopes.</span> Add client scope, tick <span className="font-mono text-[12px]">kc-admin-api</span>, and add it as Optional.</li>
        </ol>
        <p className="mt-4 text-[13px] leading-[19px] text-muted-foreground">Then reload this page. The instance can read people after that and change nothing.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
          {signIn ? (
            <Button asChild variant="primary">
              <a href={signIn.url} target="_blank" rel="noreferrer">Open Keycloak</a>
            </Button>
          ) : null}
        </div>
      </Sheet>
    </>
  );
}

/** Why a list of people has ids where their names should be, above that list. Nothing when it has their names. */
export function NamesNote({ names, signIn }: { names: PeopleNames; signIn: SignInConsole | null }) {
  if (names === "not_allowed") return <NamesRefused signIn={signIn} />;
  if (names === "unavailable") return <GapNote>Names and emails come from sign-in, and Keycloak didn’t answer just now, so people are listed by id.</GapNote>;
  return null;
}
