"use client";

import { createContext, useContext, type ReactNode } from "react";

/** The address Keys and Models and services are under: the API view in the app, or the admin, where each is a page. */
export type ApiViewBase = "/developers" | "/admin";

const ApiViewContext = createContext<ApiViewBase>("/developers");

/** Says which of the two a page is in, so its links stay there. */
export function ApiViewProvider({ base, children }: { base: ApiViewBase; children: ReactNode }) {
  return <ApiViewContext.Provider value={base}>{children}</ApiViewContext.Provider>;
}

export function useApiViewBase(): ApiViewBase {
  return useContext(ApiViewContext);
}
