"use client";

import { answered, Button, Day, EASE_OUT_EXPO, Line, LineList, Sheet } from "@livepeer/ui";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";

import { checkedOn, deviceCheck, dismissed, keepSetUp, setUpName, usePasskeyHere, type DeviceCheck } from "../components/this-device";
import { useSettingUp } from "../components/use-setting-up";
import { Mark, type SettingUp } from "./confirm-in-place";

/** A passkey someone confirms changes with. */
export interface PasskeyRow {
  id: string;
  /** The browser it was set up in: "Safari on iPhone". */
  name: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ConfirmingChangesProps {
  /** The signed-in operator's own, and nobody else's. */
  passkeys: PasskeyRow[];
  setUp: SettingUp;
  /** Tries one out. Nothing is confirmed or changed by it. */
  attempt: {
    ask: () => Promise<PublicKeyCredentialRequestOptionsJSON | null>;
    /** The passkey that answered. Null when it didn't hold. */
    answer: (answer: AuthenticationResponseJSON) => Promise<PasskeyRow | null>;
  };
  /** Answers with those left. */
  remove: (id: string) => Promise<PasskeyRow[]>;
  /** Where to sign in before setting one up, which needs a sign-in from just now. It comes back here with the set-up open. */
  signInFirst: string;
  /** Back from there: the set-up is open. */
  resumed: boolean;
}

/** The devices the signed-in operator confirms a sensitive change with. This one is always first, whether to set up or to try. */
export function ConfirmingChanges({ passkeys: initial, setUp, attempt, remove, signInFirst, resumed }: ConfirmingChangesProps) {
  const [rows, setRows] = useState(initial);
  const [fresh, setFresh] = useState<{ id: string; words: string } | null>(null);
  const [check, setCheck] = useState<DeviceCheck | null>(null);
  const [options, setOptions] = useState<PublicKeyCredentialCreationOptionsJSON | null>(null);
  const [offering, setOffering] = useState(false);
  const [trying, setTrying] = useState(false);
  const [removing, setRemoving] = useState<PasskeyRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setting = useSettingUp(setUp.answer);
  const hereId = usePasskeyHere();
  const here = rows.find(({ id }) => id === hereId) ?? null;
  const missing = here === null;

  useEffect(() => {
    if (!browserSupportsWebAuthn()) return;
    void platformAuthenticatorIsAvailable().then((available) => available && setCheck(deviceCheck()), () => undefined);
  }, []);
  // Asked for ahead of the press: Safari shows its prompt only straight after one. Null when the sign-in is too old.
  const { ask } = setUp;
  const able = check !== null;
  useEffect(() => {
    if (!able || !missing) return;
    let current = true;
    ask().then(
      (found) => {
        if (!current) return;
        setOptions(found);
        if (found && resumed) setOffering(true);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [able, missing, ask, resumed]);
  // Said once: the page read again is a page like any other.
  useEffect(() => {
    if (!resumed) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("set-up");
    window.history.replaceState(window.history.state, "", url);
  }, [resumed]);

  const begin = async () => {
    if (!options) return window.location.assign(signInFirst);
    const ended = await setting.begin(options);
    if (!ended) return;
    const { passkey } = ended;
    setOffering(false);
    // One shared from another device: trying it says which it is.
    if (!passkey) return setTrying(true);
    setRows((had) => [passkey, ...had]);
    setFresh({ id: passkey.id, words: "Ready to use" });
    keepSetUp(passkey.id);
  };
  const tried = useCallback((passkey: PasskeyRow) => {
    setRows((had) => had.map((row) => (row.id === passkey.id ? passkey : row)));
    setFresh({ id: passkey.id, words: "Works. Used just now" });
  }, []);
  const takeAway = async () => {
    if (!removing) return;
    setBusy(true);
    setError(null);
    try {
      setRows(await answered(remove(removing.id)));
    } catch {
      setError("That didn’t go through. Nothing was removed.");
    }
    setBusy(false);
    setRemoving(null);
  };

  const line = (row: PasskeyRow) => {
    const { title, icon } = checkedOn(row.name);
    const mine = row === here;
    // With one device there is nothing to tell it from.
    const told = mine && rows.length > 1;
    return (
      <Line key={mine ? "here" : row.id} icon={icon} title={title} fresh={fresh?.id === row.id} detail={fresh?.id === row.id ? fresh.words : <>{told ? "This device · " : ""}{row.last_used_at ? <>{told ? "used" : "Last used"} <Day at={row.last_used_at} /></> : <>{told ? "set" : "Set"} up <Day at={row.created_at} /></>}</>}>
        {mine ? <Button size="sm" onClick={() => setTrying(true)}>Try it</Button> : null}
        <Button size="sm" variant="ghost" onClick={() => setRemoving(row)}>Remove</Button>
      </Line>
    );
  };
  const offer = here === null && check !== null;

  return (
    <section aria-labelledby="security-confirming">
      <div className="mb-3">
        <h2 id="security-confirming" className="text-body font-semibold">Confirming changes</h2>
        <p className="mt-0.5 text-pretty text-caption text-muted-foreground">What the console asks for before a change to money, keys, settings or the team.</p>
      </div>
      {error ? <p role="alert" className="mb-2 text-caption text-destructive">{error}</p> : null}
      {setting.problem && !offering ? <p role="alert" className="mb-2 text-caption text-destructive">{setting.problem}</p> : null}
      {offer || rows.length > 0 ? (
        <LineList label="Devices you confirm changes with">
          {here ? line(here) : offer ? (
            <Line key="here" icon={check.icon} title={check.name === "your passkey" ? "This device" : check.name} detail="Confirm without signing in again">
              <Button size="sm" disabled={setting.busy} onClick={() => void begin()}>{setting.busy ? "Setting up…" : "Set up"}</Button>
            </Line>
          ) : null}
          {rows.filter((row) => row !== here).map(line)}
        </LineList>
      ) : (
        <p className="rounded-card border border-dashed border-input px-6 py-6 text-center text-body text-muted-foreground">You confirm by signing in again. To do it on the page, open this on a device with Face ID, Touch ID or Windows Hello.</p>
      )}

      {check && offering ? (
        <Sheet open onOpenChange={(open) => !open && !setting.busy && setOffering(false)} mark={<Mark icon={check.icon} />} title={`Set up ${setUpName(check)}`} description="You’re signed in, so this is the last step. You’ll only do it once on this device.">
          {setting.problem ? <p role="alert" className="mb-3 text-caption text-destructive">{setting.problem}</p> : null}
          <Button variant="primary" className="w-full" disabled={setting.busy} onClick={() => void begin()}>{setting.busy ? "Setting up…" : `Set up ${setUpName(check)}`}</Button>
        </Sheet>
      ) : null}
      {check ? <TryIt open={trying} check={check} {...attempt} worked={tried} close={() => setTrying(false)} /> : null}
      <Sheet open={removing !== null} onOpenChange={(open) => !open && !busy && setRemoving(null)} title={`Remove ${removing ? checkedOn(removing.name).title : ""}?`} description="It stops confirming changes at once. On that device you’ll sign in again instead, until you set it up again.">
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy} onClick={() => setRemoving(null)}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void takeAway()}>{busy ? "Removing…" : "Remove"}</Button>
        </div>
      </Sheet>
    </section>
  );
}

/** The dialog a sensitive change opens, with nothing waiting behind it. */
function TryIt({ open, check, ask, answer, worked, close }: ConfirmingChangesProps["attempt"] & { open: boolean; check: DeviceCheck; worked: (passkey: PasskeyRow) => void; close: () => void }) {
  const [options, setOptions] = useState<PublicKeyCredentialRequestOptionsJSON | null>(null);
  const [state, setState] = useState<"ready" | "asking" | "works">("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) {
      setState("ready");
      setProblem(null);
      setOptions(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let current = true;
    ask().then(
      (found) => {
        if (!current) return;
        setOptions(found);
        if (!found) setProblem("There’s nothing to try here any more. Read the page again.");
      },
      () => current && setProblem("That didn’t load. Close this and try again."),
    );
    return () => {
      current = false;
    };
  }, [open, ask, round]);

  const attempt = async () => {
    if (!options) return;
    setState("asking");
    setProblem(null);
    try {
      const said = await startAuthentication({ optionsJSON: options });
      const passkey = await answer(said);
      if (passkey) {
        if (said.authenticatorAttachment === "platform") keepSetUp(passkey.id);
        setState("works");
        return worked(passkey);
      }
      setProblem("That didn’t work. Try again.");
      // An answer is taken once, so the next try needs a new question.
      setOptions(null);
      setRound((value) => value + 1);
    } catch (cause) {
      setProblem(dismissed(cause) ? "Not confirmed. Try again when you’re ready." : "That didn’t work on this device.");
    }
    setState("ready");
  };

  const works = state === "works";
  return (
    <Sheet open={open} onOpenChange={(next) => !next && state !== "asking" && close()} mark={<Turns icon={check.icon} done={works} />} title={works ? "That’s all it takes" : "Confirm it’s you"} description={works ? "A sensitive change will ask like this, right where you are." : "This is what a sensitive change asks. Nothing will be changed."}>
      {problem ? <p role="alert" className="mb-3 text-caption text-destructive">{problem}</p> : null}
      <Button variant={works ? "secondary" : "primary"} className="w-full" disabled={state === "asking" || (!works && !options)} onClick={() => (works ? close() : void attempt())}>{works ? "Done" : state === "asking" ? "Confirming…" : `Confirm with ${check.name}`}</Button>
    </Sheet>
  );
}

/** The device's own mark, which turns into a tick once it has worked. */
function Turns({ icon, done }: { icon: DeviceCheck["icon"]; done: boolean }) {
  return (
    <span className="relative block size-7">
      <AnimatePresence initial={false}>
        {done ? (
          <motion.svg key="done" viewBox="0 0 28 28" fill="none" className="absolute inset-0 size-7 text-brand" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}>
            <circle cx="14" cy="14" r="12" fill="currentColor" fillOpacity="0.16" />
            <motion.path d="M8.5 14.5l3.7 3.7 7.3-7.9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.42, delay: 0.1, ease: EASE_OUT_EXPO }} />
          </motion.svg>
        ) : (
          <motion.span key="mark" className="absolute inset-0" exit={{ scale: 0.8, opacity: 0, transition: { duration: 0.15 } }}><Mark icon={icon} /></motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
