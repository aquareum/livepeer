"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

/** How an instance shows money: credits where people buy them, and dollars where its owner pays the network's price. */
export interface MoneyShown {
  /** True on an instance whose owner pays. Nobody buys anything there, and a person has a budget, not a plan. */
  ownerPays: boolean;
  creditsPerUsd: number;
  /** True where everyone who signs in has the admin, which is where a person's usage is then. */
  usageInAdmin: boolean;
}

const MoneyContext = createContext<MoneyShown>({ ownerPays: false, creditsPerUsd: 100, usageInAdmin: false });

export function MoneyProvider({ shown, children }: { shown: MoneyShown; children: ReactNode }) {
  return <MoneyContext.Provider value={shown}>{children}</MoneyContext.Provider>;
}

const whole = new Intl.NumberFormat("en-US");
// A third place is shown only where it says something: a picture can cost $0.024.
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** An amount held in credits as the bare figure the instance shows: "42", or "$0.42". */
export const figureOf = (credits: number, { ownerPays, creditsPerUsd }: MoneyShown): string => (ownerPays ? dollars.format(credits / creditsPerUsd) : whole.format(credits));

/** The same, in a sentence: "42 credits", or "$0.42". */
export function amountOf(credits: number, shown: MoneyShown): string {
  return shown.ownerPays ? figureOf(credits, shown) : `${figureOf(credits, shown)} ${credits === 1 ? "credit" : "credits"}`;
}

export interface Money extends MoneyShown {
  figure: (credits: number) => string;
  amount: (credits: number) => string;
}

export function useMoney(): Money {
  const shown = useContext(MoneyContext);
  return useMemo(() => ({ ...shown, figure: (credits: number) => figureOf(credits, shown), amount: (credits: number) => amountOf(credits, shown) }), [shown]);
}
