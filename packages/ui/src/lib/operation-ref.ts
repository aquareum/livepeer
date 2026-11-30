"use client";

import { useState } from "react";

export interface OperationRefs {
  /** The reference for one action, the same on every try until it is done. `what` says what would be done, such as the account and the amount. */
  of(what: string): string;
  /** The action went through, so the same one asked for again is a new one. */
  done(what: string): void;
}

/** A random reference. `crypto.randomUUID` is missing on an instance served over plain HTTP. */
function randomRef(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * References for actions that must happen once however often they are tried. A try that fails keeps its
 * reference, through closing a sheet or choosing another amount and coming back, because the failed try may
 * have gone through.
 */
export function createOperationRefs(): OperationRefs {
  const open = new Map<string, string>();
  return {
    of(what) {
      const ref = open.get(what) ?? randomRef();
      open.set(what, ref);
      return ref;
    },
    done(what) {
      open.delete(what);
    },
  };
}

/** `createOperationRefs`, kept for as long as the component is on the page. */
export function useOperationRefs(): OperationRefs {
  return useState(createOperationRefs)[0];
}
