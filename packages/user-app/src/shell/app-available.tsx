"use client";

import { createContext, useContext, type ReactNode } from "react";

const AppAvailableContext = createContext(true);

/**
 * Whether the instance has the user app: chat, the studio, characters and the library. Without it the same
 * shell holds the developer console and the account's settings and nothing else, so pages that mention the
 * app say something else there (`docs/developer-only-instance.md`).
 */
export function AppAvailableProvider({ available, children }: { available: boolean; children: ReactNode }) {
  return <AppAvailableContext.Provider value={available}>{children}</AppAvailableContext.Provider>;
}

export function useAppAvailable(): boolean {
  return useContext(AppAvailableContext);
}

const PhonesAvailableContext = createContext(true);

/** Whether the instance serves the app on phones. Without it nobody has a phone signed in, so Settings has no Devices tab. */
export function PhonesAvailableProvider({ available, children }: { available: boolean; children: ReactNode }) {
  return <PhonesAvailableContext.Provider value={available}>{children}</PhonesAvailableContext.Provider>;
}

export function usePhonesAvailable(): boolean {
  return useContext(PhonesAvailableContext);
}
