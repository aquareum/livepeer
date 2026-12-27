"use client";

import { Button, Sheet } from "@livepeer/ui";
import { WebAuthnError, browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON, type RegistrationResponseJSON } from "@simplewebauthn/browser";
import { Fingerprint, KeyRound, ScanFace, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Asks this browser's operator to confirm the change on screen, and checks what their device answers. */
export interface Confirming {
  /** Null when they have no passkey here any more. */
  ask: (asked: number) => Promise<PublicKeyCredentialRequestOptionsJSON | null>;
  answer: (answer: AuthenticationResponseJSON) => Promise<boolean>;
}

/** Sets up a passkey in this browser. */
export interface SettingUp {
  /** Null when it can't be set up now: their sign-in is more than a few minutes old. */
  ask: () => Promise<PublicKeyCredentialCreationOptionsJSON | null>;
  answer: (answer: RegistrationResponseJSON) => Promise<boolean>;
}

/** What this device calls checking who is holding it. A page can't ask, so it is told from the kind of device. */
function deviceCheck(): { name: string; icon: LucideIcon } {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone/.test(userAgent)) return { name: "Face ID", icon: ScanFace };
  // An iPad says it is a Mac, and has one or the other.
  if (/Macintosh/.test(userAgent) && !maxTouchPoints) return { name: "Touch ID", icon: Fingerprint };
  if (/Windows/.test(userAgent)) return { name: "Windows Hello", icon: ScanFace };
  return { name: "your passkey", icon: KeyRound };
}

const Mark = ({ icon: Icon }: { icon: LucideIcon }) => <Icon className="size-7" strokeWidth={1.6} />;

/** The person closed their device's own prompt, or it gave up waiting. Nothing went wrong. */
const dismissed = (cause: unknown) => cause instanceof Error && (cause.name === "NotAllowedError" || cause.name === "AbortError");

/** The dialog a sensitive change waits in until its operator confirms it is them. */
export function ConfirmInPlace({ change, ask, answer, confirmed, decline }: Confirming & { change: { asked: number; elsewhere: string; doing: string; again: { title: string; body: string } | null }; confirmed: () => void; decline: () => void }) {
  const { asked, elsewhere, doing, again } = change;
  const [options, setOptions] = useState<PublicKeyCredentialRequestOptionsJSON | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const { name, icon } = deviceCheck();

  // Asked for ahead of the press: Safari shows its prompt only straight after one.
  useEffect(() => {
    let current = true;
    ask(asked).then(
      (found) => {
        if (!current) return;
        setOptions(found);
        if (!found) setProblem("There’s no passkey to confirm with here. Confirm another way.");
      },
      () => current && setProblem("That didn’t load. Confirm another way, or close this and try again."),
    );
    return () => {
      current = false;
    };
  }, [ask, asked, round]);

  const confirm = async () => {
    if (!options) return;
    setBusy(true);
    setProblem(null);
    try {
      const said = await startAuthentication({ optionsJSON: options });
      if (await answer(said)) return confirmed();
      setProblem("That didn’t confirm it was you. Try again, or confirm another way.");
      // An answer is taken once, so the next try needs a new question.
      setOptions(null);
      setRound((value) => value + 1);
    } catch (cause) {
      setProblem(dismissed(cause) ? "Not confirmed yet. Try again, or confirm another way." : "That didn’t work on this device. Confirm another way.");
    }
    setBusy(false);
  };

  return (
    <Sheet open onOpenChange={(open) => !open && !busy && decline()} mark={<Mark icon={icon} />} title="Confirm it’s you" description={again ? `${again.title} ${again.body}` : `${doing} needs a quick check that it’s you.`}>
      {problem ? <p role="alert" className="mb-3 text-caption text-destructive">{problem}</p> : null}
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" disabled={busy || !options} onClick={() => void confirm()}>{busy ? "Confirming…" : `Confirm with ${name}`}</Button>
        <Button variant="ghost" className="w-full" disabled={busy} onClick={() => window.location.assign(elsewhere)}>Confirm another way</Button>
      </div>
    </Sheet>
  );
}

const OFFER = "livepeer-passkey-offer";
/** How long "Not now" is kept. */
const NOT_NOW_MS = 7 * 86_400_000;

/** Whether this browser has a passkey here already, or was told "Not now" within the week. */
function answered(): boolean {
  try {
    const kept = window.localStorage.getItem(OFFER);
    return kept === "set" || (kept !== null && Date.now() - Number(kept) < NOT_NOW_MS);
  } catch {
    return false;
  }
}
function keep(answer: string) {
  try {
    window.localStorage.setItem(OFFER, answer);
  } catch {
    // A browser that keeps nothing is offered it again.
  }
}

/** The offer to confirm on the page next time, made once a change confirmed at the sign-in page has been made. */
export function SetUpPasskey({ ready, ask, answer, done }: SettingUp & { ready: boolean; done: (message: string) => void }) {
  const [options, setOptions] = useState<PublicKeyCredentialCreationOptionsJSON | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const begun = useRef(false);

  useEffect(() => {
    if (!ready || begun.current || answered() || !browserSupportsWebAuthn()) return;
    begun.current = true;
    void platformAuthenticatorIsAvailable()
      .then((available) => (available ? ask() : null))
      .then(setOptions, () => undefined);
  }, [ready, ask]);

  if (!options) return null;
  const { name, icon } = deviceCheck();
  const set = name === "your passkey" ? "a passkey" : name;
  const finish = (message: string) => {
    keep("set");
    setOptions(null);
    done(message);
  };
  const setUp = async () => {
    setBusy(true);
    setProblem(null);
    try {
      if (await answer(await startRegistration({ optionsJSON: options }))) return finish("All set. Next time you’ll confirm right here.");
      setProblem("That wasn’t set up. You’ll be offered it again next time.");
    } catch (cause) {
      // One made on another device and shared with this one works here too.
      if (cause instanceof WebAuthnError && cause.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return finish("This device was already set up.");
      setProblem(dismissed(cause) || (cause instanceof WebAuthnError && dismissed(cause.cause)) ? "Not set up yet. Try again, or leave it for now." : "That didn’t work on this device.");
    }
    setBusy(false);
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (open || busy) return;
        keep(String(Date.now()));
        setOptions(null);
      }}
      mark={<Mark icon={icon} />}
      title={`Use ${set} next time?`}
      description="You’ll confirm right here, without leaving the page. Set it up once on this device."
    >
      {problem ? <p role="alert" className="mb-3 text-caption text-destructive">{problem}</p> : null}
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" disabled={busy} onClick={() => void setUp()}>{busy ? "Setting up…" : `Set up ${set}`}</Button>
        <Button
          variant="ghost"
          className="w-full"
          disabled={busy}
          onClick={() => {
            keep(String(Date.now()));
            setOptions(null);
          }}
        >
          Not now
        </Button>
      </div>
    </Sheet>
  );
}
