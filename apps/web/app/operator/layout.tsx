import { NewPhoneNotice, SignInAgainNotice } from "@livepeer/operator-console";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { Console, ConsoleLink } from "@/components/console";
import { DevRoleSwitch } from "@/components/dev-role-switch";
import { CHANGE_HOURS, mayChange, signInAgainPath } from "@/lib/auth/fresh";
import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { brandOf, instance } from "@/lib/instance";
import { operatorDevices } from "@/lib/operator-devices";
import { dismissNewPhonesAction } from "@/lib/operator/actions";
import { operatorRoleOf } from "@/lib/operator/client";
import { firstOwnerOpen } from "@/lib/operators/first-owner";
import { SETUP_PATH } from "@/lib/operators/links";
import { developerConsole } from "@/lib/surfaces";

export const metadata: Metadata = { title: { default: "Operator console", template: "%s · Operator console" } };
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
  // A viewer changes nothing, so is never asked. Anyone else is told before they try.
  const signInAgain = role !== "viewer" && !mayChange(session) ? signInAgainPath((await headers()).get("x-pathname") || "/operator") : null;
  return (
    <>
      <Console brand={brandOf(config)} appAvailable={surfaces.app} developersAvailable={developerConsole(surfaces)} marks={marks} role={role} account={{ name: session.name, email: session.email }}>
        {signInAgain ? <SignInAgainNotice href={signInAgain} hours={CHANGE_HOURS} /> : null}
        <NewPhoneNotice phones={announced} dismiss={dismissNewPhonesAction.bind(null, announced.map((phone) => phone.id))} Link={ConsoleLink} />
        {children}
      </Console>
      {isDev ? <DevRoleSwitch role={session.role} /> : null}
    </>
  );
}
