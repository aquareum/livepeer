"use client";

import { createContext, useContext, type ReactNode } from "react";

/** The address Keys and Models are under: Studio's own pages, the instance's where there is no Studio, or the admin. */
export type ApiViewBase = "/studio/api" | "/developers" | "/console";

const ApiViewContext = createContext<ApiViewBase>("/developers");

/** Says which of them a page is in, so its links stay there. */
export function ApiViewProvider({ base, children }: { base: ApiViewBase; children: ReactNode }) {
  return <ApiViewContext.Provider value={base}>{children}</ApiViewContext.Provider>;
}

export function useApiViewBase(): ApiViewBase {
  return useContext(ApiViewContext);
}
