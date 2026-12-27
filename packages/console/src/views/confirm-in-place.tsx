"use client";

import { Button, Sheet } from "@livepeer/ui";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON, type RegistrationResponseJSON } from "@simplewebauthn/browser";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { answeredOffer, deviceCheck, dismissed, keepNotNow, keepSetUp, setUpName } from "../components/this-device";
import { useSettingUp } from "../components/use-setting-up";
import type { PasskeyRow } from "./confirming-changes";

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
  /** Null when it wasn't kept. */
  answer: (answer: RegistrationResponseJSON) => Promise<PasskeyRow | null>;
}

export const Mark = ({ icon: Icon }: { icon: LucideIcon }) => <Icon className="size-7" strokeWidth={1.6} />;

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
      if (await answer(said)) {
        if (said.authenticatorAttachment === "platform") keepSetUp(said.id);
        return confirmed();
      }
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

/** The offer to confirm on the page next time, made once a change confirmed at the sign-in page has been made. */
export function SetUpPasskey({ ready, ask, answer, done }: SettingUp & { ready: boolean; done: (message: string) => void }) {
  const [options, setOptions] = useState<PublicKeyCredentialCreationOptionsJSON | null>(null);
  const begun = useRef(false);
  const { busy, problem, begin } = useSettingUp(answer);

  useEffect(() => {
    if (!ready || begun.current || answeredOffer() || !browserSupportsWebAuthn()) return;
    begun.current = true;
    void platformAuthenticatorIsAvailable()
      .then((available) => (available ? ask() : null))
      .then(setOptions, () => undefined);
  }, [ready, ask]);

  if (!options) return null;
  const check = deviceCheck();
  const notNow = () => {
    keepNotNow();
    setOptions(null);
  };
  const setUp = async () => {
    const ended = await begin(options);
    if (!ended) return;
    keepSetUp(ended.passkey?.id);
    setOptions(null);
    done(ended.passkey ? "All set. Next time you’ll confirm right here." : "This device was already set up.");
  };

  return (
    <Sheet open onOpenChange={(open) => !open && !busy && notNow()} mark={<Mark icon={check.icon} />} title={`Use ${setUpName(check)} next time?`} description="You’ll confirm right here, without leaving the page. Set it up once on this device.">
      {problem ? <p role="alert" className="mb-3 text-caption text-destructive">{problem}</p> : null}
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" disabled={busy} onClick={() => void setUp()}>{busy ? "Setting up…" : `Set up ${setUpName(check)}`}</Button>
        <Button variant="ghost" className="w-full" disabled={busy} onClick={notNow}>Not now</Button>
      </div>
    </Sheet>
  );
}
