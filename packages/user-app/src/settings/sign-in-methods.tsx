"use client";

import { signInMethodLabel } from "@livepeer/api-client/sign-in-methods";
import type { HeldSignInMethod, HeldSignInMethods } from "@livepeer/api-client/types";
import { AppleMark, Button, Day, DiscordMark, GoogleMark, Line, LineList } from "@livepeer/ui";
import { KeyRound, LockKeyhole, Plus, UserRound } from "lucide-react";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";

type Kind = "add_passkey" | "remove_passkey" | "change_password";
/** How a trip to the provider's pages ended, for the one page it comes back to. */
export type SignInChanged = { kind: Kind; end: "done" | "cancelled" | "failed" | "other" };

export interface SignInMethodsProps extends HeldSignInMethods {
  /** Where each change is made: the provider's own page, which comes back here. Null where it has none this app can open. */
  changeAt: string | null;
  changed: SignInChanged | null;
}

const MARKS: Readonly<Record<string, ComponentType<{ className?: string }>>> = { google: GoogleMark, apple: AppleMark, discord: DiscordMark };
const iconOf = ({ kind, provider }: HeldSignInMethod) => (kind === "passkey" ? KeyRound : kind === "password" ? LockKeyhole : (MARKS[provider ?? ""] ?? UserRound));

const SAID: Record<Exclude<SignInChanged["end"], "done">, string> = {
  cancelled: "Nothing was changed.",
  failed: "That didn’t go through, so nothing was changed. Try again.",
  other: "Someone else’s account answered there, so nothing about yours was changed.",
};

/** Every way the person can sign in, and the way to add or remove one. The provider keeps them, so each change is made on its own pages. */
export function SignInMethods({ readable, methods, changeAt, changed }: SignInMethodsProps) {
  const [leaving, setLeaving] = useState<string | null>(null);

  // What happened is said once: reading the page again is a page like any other.
  useEffect(() => {
    if (!changed) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("change");
    url.searchParams.delete("end");
    window.history.replaceState(window.history.state, "", url);
  }, [changed]);
  // Back from the provider's page without finishing restores this one as it was left.
  useEffect(() => {
    const back = () => setLeaving(null);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const to = (kind: Kind, words: ReactNode, look: "secondary" | "ghost", id?: string) => {
    if (!changeAt) return null;
    const key = `${kind}${id ?? ""}`;
    return (
      <Button asChild size="sm" variant={look}>
        <a href={`${changeAt}&change=${kind}${id ? `&id=${encodeURIComponent(id)}` : ""}`} aria-disabled={leaving !== null} onClick={(event) => (leaving ? event.preventDefault() : setLeaving(key))}>{leaving === key ? "Opening…" : words}</a>
      </Button>
    );
  };
  const done = changed?.end === "done" ? changed.kind : null;
  const newest = methods.find(({ kind }) => kind === "passkey");
  const hasPasskey = newest !== undefined;
  if (!readable && !changeAt) return null;

  return (
    <section aria-labelledby="security-sign-in">
      <div className="mb-3 flex min-h-8 items-center justify-between gap-4">
        <h2 id="security-sign-in" className="text-body font-semibold">How you sign in</h2>
        {to("add_passkey", <><Plus />Add a passkey</>, "secondary")}
      </div>
      {readable ? (
        <LineList label="How you sign in">
          {methods.map((method) => {
            const fresh = (done === "add_passkey" && method === newest) || (done === "change_password" && method.kind === "password");
            return (
              <Line key={method.id ?? method.provider} icon={iconOf(method)} title={signInMethodLabel(method)} fresh={fresh} detail={<Detail method={method} fresh={fresh} />}>
                {/* The only way in can't be taken away from here: its person would be locked out. */}
                {method.kind === "passkey" && method.id && methods.length > 1 ? to("remove_passkey", "Remove", "ghost", method.id) : method.kind === "password" ? to("change_password", "Change", "ghost") : null}
              </Line>
            );
          })}
        </LineList>
      ) : (
        <p className="rounded-card border border-dashed border-input px-6 py-6 text-center text-body text-muted-foreground">How you sign in can’t be shown right now.</p>
      )}
      {changed && changed.end !== "done" ? (
        <p role={changed.end === "cancelled" ? "status" : "alert"} className={changed.end === "cancelled" ? "mt-2 text-caption text-muted-foreground" : "mt-2 text-caption text-destructive"}>{SAID[changed.end]}</p>
      ) : done === "remove_passkey" ? (
        <p role="status" className="mt-2 text-caption text-muted-foreground">Passkey removed. You can delete it from your device’s passwords too.</p>
      ) : readable && !hasPasskey && changeAt ? (
        <p className="mt-2 text-caption text-subtle-foreground">A passkey signs you in with your face, fingerprint or screen lock, with nothing to type.</p>
      ) : null}
    </section>
  );
}

function Detail({ method, fresh }: { method: HeldSignInMethod; fresh: boolean }) {
  const { kind, name, added_at: at } = method;
  if (fresh) return kind === "password" ? "Changed just now" : name ? `${name} · added just now` : "Added just now";
  if (kind === "password") return at ? <>Last changed <Day at={at} /></> : "Set";
  if (kind === "provider") return name ?? "Connected";
  return <>{name ? `${name} · ` : ""}{at ? <>{name ? "added" : "Added"} <Day at={at} /></> : null}</>;
}
