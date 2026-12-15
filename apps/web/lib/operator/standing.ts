import "server-only";

import type { Scope } from "@livepeer/operator-console";
import type { OperatorRole } from "@livepeer/api-client";
import { redirect } from "next/navigation";

import { getSession } from "../auth/session";
import type { Session } from "../auth/types";
import { operatorRoleOf } from "./client";

/** Who is looking at an admin page everyone may open, and what they may do there. Null for someone who only uses the instance. */
export async function adminViewer(): Promise<{ session: Session; role: OperatorRole | null }> {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/admin");
  return { session, role: await operatorRoleOf(session) };
}

/** Whose a page shows. Someone who doesn't run the instance sees their own, whatever the address asks for. */
export const scopeFor = (asked: Scope | null, role: OperatorRole | null): Scope => (role === null ? "mine" : (asked ?? "everyone"));
