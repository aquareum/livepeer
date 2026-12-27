import { ConfirmingChanges } from "@livepeer/console";
import { DevicesSettings, SettingsLayout, SignInMethods, type SignInChanged } from "@livepeer/user-app";
import { redirect } from "next/navigation";

import { revokeBrowserAction, revokeDeviceAction, revokeOtherBrowsersAction } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { signInChangeable, signInMethodsOf } from "@/lib/auth/sign-in-methods";
import { browserSessions } from "@/lib/browser-sessions";
import { devices } from "@/lib/devices";
import { instance } from "@/lib/instance";
import { askToSetUpPasskeyAction, askToTryPasskeyAction, removePasskeyAction, setUpPasskeyAction, tryPasskeyAction } from "@/lib/operator/actions";
import { passkeyAddress, passkeys } from "@/lib/passkeys";

type Search = Record<string, string | string[] | undefined>;
const KINDS: readonly SignInChanged["kind"][] = ["add_passkey", "remove_passkey", "change_password"];
const ENDS: readonly SignInChanged["end"][] = ["done", "cancelled", "failed", "other"];

/** How a trip to change how someone signs in ended, from the address it came back to. It only chooses words. */
function changedIn({ change, end }: Search): SignInChanged | null {
  const kind = KINDS.find((entry) => entry === change);
  const ended = ENDS.find((entry) => entry === end);
  return kind && ended ? { kind, end: ended } : null;
}

/** How the account is signed in to, what its operator confirms changes with, and where it is signed in. `at` is the page's own address in its shell. */
export async function SecurityPage({ at, search }: { at: "/settings/security" | "/console/account/security"; search: Search }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  // With the app on phones switched off nobody has a phone signed in, and the page lists browsers only.
  const phones = (await instance()).surfaces.mobile === true;
  // Only the console asks for a confirmation, so only someone who runs the instance has devices for it.
  const confirms = at === "/console/account/security" && session.role === "operator";
  const [methods, changeable, browsers, signedInDevices, own] = await Promise.all([
    signInMethodsOf(session.userId),
    signInChangeable(),
    browserSessions().list(session.userId, session.id),
    phones ? devices().list(session.userId, null) : [],
    confirms ? passkeyAddress().then(({ rpId }) => passkeys().list(session.userId, rpId)) : null,
  ]);
  return (
    <SettingsLayout current="/settings/security">
      <div className="flex flex-col gap-10">
        <SignInMethods {...methods} changeAt={changeable ? `/auth/start?next=${encodeURIComponent(at)}` : null} changed={changedIn(search)} />
        {own ? (
          <ConfirmingChanges
            passkeys={own}
            setUp={{ ask: askToSetUpPasskeyAction, answer: setUpPasskeyAction }}
            attempt={{ ask: askToTryPasskeyAction, answer: tryPasskeyAction }}
            remove={removePasskeyAction}
            signInFirst={`/auth/start?fresh=1&next=${encodeURIComponent(`${at}?set-up=1`)}`}
            resumed={search["set-up"] === "1"}
          />
        ) : null}
        <div>
          <DevicesSettings browsers={browsers} revokeBrowser={revokeBrowserAction} revokeOtherBrowsers={revokeOtherBrowsersAction} devices={signedInDevices} revoke={revokeDeviceAction} />
        </div>
      </div>
    </SettingsLayout>
  );
}
