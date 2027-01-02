"use client";

import { useAccount } from "@livepeer/user-app";
import { useCallback } from "react";

/** Makes an action that spends say which workspace its page was drawn for, so a page left open can't spend from one its person has since moved to. */
export function useSpending() {
  const workspace = useAccount()?.id ?? null;
  return useCallback(<Input extends unknown[], Answer>(action: (workspace: string | null, ...input: Input) => Promise<Answer>) => (...input: Input) => action(workspace, ...input), [workspace]);
}
