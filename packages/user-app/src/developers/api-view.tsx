"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Where the API view is in the app, for customers, and in the admin, for the people who run the instance. */
export type ApiViewBase = "/developers" | "/admin/api";

const ApiViewContext = createContext<ApiViewBase>("/developers");

/** Says which of the two a page is in, so its links stay there. */
export function ApiViewProvider({ base, children }: { base: ApiViewBase; children: ReactNode }) {
  return <ApiViewContext.Provider value={base}>{children}</ApiViewContext.Provider>;
}

export function useApiViewBase(): ApiViewBase {
  return useContext(ApiViewContext);
}
