"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { SIGN_LIT } from "../lib/sign-lit";
import { THEME_COOKIE } from "../lib/theme-cookie";

export type ThemePreference = "system" | "light" | "dark";
type Resolved = "light" | "dark";

const STORAGE_KEY = "theme";
const COOKIE = `${THEME_COOKIE}=`;
const COOKIE_REST = ";path=/;max-age=31536000;samesite=lax";

/**
 * Inlined first in <body>, so the stored preference resolves before anything is painted. Dark is the default. It also
 * says whether the badge has already been switched on in this visit, so that it only flickers the first time.
 */
export const THEME_INIT_SCRIPT = `(function(){var t='dark';try{var s=localStorage.getItem('${STORAGE_KEY}');if(s==='light'||s==='dark')t=s;else if(s==='system')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';}catch(e){}document.documentElement.dataset.theme=t;try{document.cookie='${COOKIE}'+t+'${COOKIE_REST}';if(sessionStorage.getItem('${SIGN_LIT}'))document.documentElement.dataset.signLit='';}catch(e){}})();`;

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: Resolved;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolve(preference: ThemePreference): Resolved {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Null until what was stored has been read. Until then the page keeps the theme THEME_INIT_SCRIPT gave it.
  const [preference, setPreferenceState] = useState<ThemePreference | null>(null);
  const [resolved, setResolved] = useState<Resolved>("dark");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Storage unavailable: stay on the default.
    }
    setPreferenceState(stored === "light" || stored === "system" ? stored : "dark");
  }, []);

  useEffect(() => {
    if (preference === null) return;
    const apply = () => {
      const next = resolve(preference);
      document.documentElement.dataset.theme = next;
      try {
        document.cookie = `${COOKIE}${next}${COOKIE_REST}`;
      } catch {
        // Without the cookie a sign-in page elsewhere uses its default.
      }
      setResolved(next);
    };
    apply();
    if (preference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Non-persistent is fine.
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ preference: preference ?? "dark", resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
