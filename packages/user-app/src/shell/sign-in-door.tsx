"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** Why someone who isn't signed in is being asked to be: they sent something, or they want to come in. */
export type SignInReason = "send" | "enter";

export interface SignInDoor {
  /** Null while nobody is being asked. */
  asking: SignInReason | null;
  /** Whether the page on screen asks in a place of its own. Elsewhere the way in is a link. */
  here: boolean;
  ask: (reason: SignInReason) => void;
  close: () => void;
  /** For the page that asks. It answers with how to say it has gone. */
  present: () => () => void;
}

const DoorContext = createContext<SignInDoor | null>(null);

/** Around the shell, so the account's corner can open what the page holds, and the rest can step back while it is open. */
export function SignInDoorProvider({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<SignInReason | null>(null);
  const [here, setHere] = useState(false);
  const close = useCallback(() => setAsking(null), []);
  const present = useCallback(() => {
    setHere(true);
    return () => {
      setHere(false);
      setAsking(null);
    };
  }, []);
  const door = useMemo(() => ({ asking, here, ask: setAsking, close, present }), [asking, here, close, present]);
  return <DoorContext.Provider value={door}>{children}</DoorContext.Provider>;
}

/** Null in a shell that sends people to sign in on a page of its own. */
export const useSignInDoor = (): SignInDoor | null => useContext(DoorContext);

/** Tells the shell this page asks for a sign-in itself, while it is on screen. */
export function usePresentsDoor(presents: boolean): void {
  const present = useContext(DoorContext)?.present;
  useEffect(() => (presents ? present?.() : undefined), [presents, present]);
}
