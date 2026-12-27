"use client";

import { WebAuthnError, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type RegistrationResponseJSON } from "@simplewebauthn/browser";
import { useState } from "react";

import { dismissed } from "./this-device";

/** Sets up a passkey in this browser, and says why when it wasn't. `begin` answers null then, and with no passkey when one was here already. */
export function useSettingUp<P>(answer: (answer: RegistrationResponseJSON) => Promise<P | null>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const begin = async (options: PublicKeyCredentialCreationOptionsJSON): Promise<{ passkey: P | null } | null> => {
    setBusy(true);
    setProblem(null);
    try {
      const passkey = await answer(await startRegistration({ optionsJSON: options }));
      if (passkey) return { passkey };
      setProblem("That wasn’t set up. Try again in a moment.");
    } catch (cause) {
      // One made on another device and shared with this one works here too.
      if (cause instanceof WebAuthnError && cause.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return { passkey: null };
      setProblem(dismissed(cause) ? "Not set up yet. Try again when you’re ready." : "That didn’t work on this device.");
    } finally {
      setBusy(false);
    }
    return null;
  };

  return { busy, problem, begin };
}
