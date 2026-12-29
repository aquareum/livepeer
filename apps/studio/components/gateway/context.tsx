"use client";

import { createContext, useContext } from "react";

import type { Trouble } from "./trouble";

export interface OnGateway {
  name: string;
  /** Its colour, for the sky. */
  color: string | null;
  trouble: Trouble;
  /** Something it was asked failed: is it still there? */
  suspect: () => void;
}

const GatewayContext = createContext<OnGateway | null>(null);
export const GatewayProvider = GatewayContext.Provider;

/** Null in a Studio that has one instance. */
export const useGateway = (): OnGateway | null => useContext(GatewayContext);
