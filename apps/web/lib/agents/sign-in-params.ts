import { personInvitationIn } from "@livepeer/api-client/person-invitations";

import type { SignInMethod } from "../auth/types";

/** What an app may add when it sends someone to sign in, so that it can ask how in a place of its own (`docs/any-gateway.md`). */

const APPROVE_PATH = "/connect/approve";
/** Methods that need nothing typed first. For the others the instance's own page, or its provider's, has to be seen. */
const STRAIGHT: readonly SignInMethod[] = ["google", "apple", "discord", "coinbase"];

/** The method whose button was pressed in the app, when it can be gone straight to. */
export const methodPressed = (params: URLSearchParams, offered: readonly SignInMethod[]): SignInMethod | null => STRAIGHT.find((method) => method === params.get("login_method") && offered.includes(method)) ?? null;

/** The link for new people a sign-in began from: its own page, or an app someone opened it in. */
export function invitationBeyond(next: string): string | null {
  const own = personInvitationIn(next);
  if (own) return own;
  const { pathname, searchParams } = new URL(next, "http://instance.invalid");
  return pathname === APPROVE_PATH ? searchParams.get("invitation") || null : null;
}
