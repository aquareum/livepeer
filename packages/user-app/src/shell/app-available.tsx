"use client";

import { createContext, useContext, type ReactNode } from "react";

const AppAvailableContext = createContext(true);

/**
 * Whether the instance has the user app: chat, Create, characters and the library. Without it the same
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

const GatewayChosenContext = createContext(false);

/** Whether people choose the gateway they use, which gives Settings a tab for it (`docs/any-gateway.md`). */
export function GatewayChosenProvider({ chosen, children }: { chosen: boolean; children: ReactNode }) {
  return <GatewayChosenContext.Provider value={chosen}>{children}</GatewayChosenContext.Provider>;
}

export function useGatewayChosen(): boolean {
  return useContext(GatewayChosenContext);
}
