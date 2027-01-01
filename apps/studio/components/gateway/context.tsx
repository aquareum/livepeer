"use client";

import { createContext, useContext } from "react";

import type { Peeked } from "@/lib/gateway/actions";

import type { Trouble } from "./trouble";

/** The gateway being switched to, once it has answered. */
export type Ahead = Exclude<Peeked, { problem: true }>;

export interface OnGateway {
  name: string;
  /** Its colour, for the sky. */
  color: string | null;
  trouble: Trouble;
  /** Something it was asked failed: is it still there? */
  suspect: () => void;
  /** Another has answered and is being switched to, so the corner changes with it. Null puts this one back. */
  setAhead: (ahead: Ahead | null) => void;
}

const GatewayContext = createContext<OnGateway | null>(null);
export const GatewayProvider = GatewayContext.Provider;

/** Null in a Studio that has one instance. */
export const useGateway = (): OnGateway | null => useContext(GatewayContext);
