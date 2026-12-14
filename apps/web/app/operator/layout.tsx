import { NewPhoneNotice, PausedChange } from "@livepeer/operator-console";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { Console, ConsoleLink } from "@/components/console";
import { DevRoleSwitch } from "@/components/dev-role-switch";
import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { brandOf, instance } from "@/lib/instance";
import { operatorDevices } from "@/lib/operator-devices";
import { dismissNewPhonesAction, dropPausedChangeAction, finishPausedChangeAction } from "@/lib/operator/actions";
import { pendingChange } from "@/lib/operator/change";
import { operatorRoleOf } from "@/lib/operator/client";
import { firstOwnerOpen } from "@/lib/operators/first-owner";
import { SETUP_PATH } from "@/lib/operators/links";
import { developerConsole } from "@/lib/surfaces";

/** "Acme admin": the admin is named after the instance it runs. */
export async function generateMetadata(): Promise<Metadata> {
  const title = `${(await instance()).name} admin`;
  return { title: { absolute: title, template: `%s · ${title}` } };
}
export const dynamic = "force-dynamic";

export default async function OperatorLayout({ children }: { children: ReactNode }) {
  const config = await instance();
  const { surfaces } = config;
  if (!surfaces.console) notFound();
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/operator");
  // Hidden from users: to anyone who isn't an operator the console doesn't exist.
  const role = await operatorRoleOf(session);
  if (!role) {
    // Unless nobody runs the instance yet, and whoever is signed in may become its owner.
    if (await firstOwnerOpen()) redirect(SETUP_PATH);
    notFound();
  }
  // New phones are announced to each operator until they close the notice. After that System carries a dot
  // until they open it, where the phone is listed and tagged as new.
  const { announced, marked } = await operatorDevices().newPhones(session.userId);
  const marks: Record<string, string> = {};
  if (marked.length > 0) marks["/operator/system"] = marked.length === 1 ? "an operator phone was added in the last two days" : `${marked.length} operator phones were added in the last two days`;
  // Nothing here says how old the sign-in is. A change asked for with one too old is kept while its operator
  // confirms, and finished here when they return (`lib/operator/change.ts`).
  const pending = await pendingChange(session.id);
  return (
    <>
      <Console brand={brandOf(config)} appAvailable={surfaces.app} developersAvailable={developerConsole(surfaces)} marks={marks} role={role} account={{ name: session.name, email: session.email }}>
        <PausedChange pending={pending} finish={finishPausedChangeAction} drop={dropPausedChangeAction}>
          <NewPhoneNotice phones={announced} dismiss={dismissNewPhonesAction.bind(null, announced.map((phone) => phone.id))} Link={ConsoleLink} />
          {children}
        </PausedChange>
      </Console>
      {isDev ? <DevRoleSwitch role={session.role} /> : null}
    </>
  );
}
