"use client";

import { dollarWords } from "@livepeer/api-client/provider";
import { createContext, useContext, useMemo, type ReactNode } from "react";

import { useAccount } from "./account";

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

/** Money as the account in use has it, around what is about that account. In the company's workspace the instance pays, so it is in dollars there even where customers have credits. */
export function AccountMoneyProvider({ children }: { children: ReactNode }) {
  const shown = useContext(MoneyContext);
  const account = useAccount();
  return <MoneyProvider shown={account?.paid_by === "instance" && !shown.ownerPays ? { ...shown, ownerPays: true } : shown}>{children}</MoneyProvider>;
}

const whole = new Intl.NumberFormat("en-US");

/** An amount held in credits as the bare figure the instance shows: "42", or "$0.42". */
export const figureOf = (credits: number, { ownerPays, creditsPerUsd }: MoneyShown): string => (ownerPays ? dollarWords(credits / creditsPerUsd) : whole.format(credits));

/** What someone has left, never said as more than it is: to the cent below, or the whole credit. */
export const balanceOf = (credits: number, shown: MoneyShown): string => figureOf(shown.ownerPays ? Math.floor((credits / shown.creditsPerUsd) * 100 + 1e-9) * (shown.creditsPerUsd / 100) : Math.floor(credits), shown);

/** The same as `figureOf`, in a sentence: "42 credits", or "$0.42". */
export function amountOf(credits: number, shown: MoneyShown): string {
  return shown.ownerPays ? figureOf(credits, shown) : `${figureOf(credits, shown)} ${credits === 1 ? "credit" : "credits"}`;
}

export interface Money extends MoneyShown {
  figure: (credits: number) => string;
  amount: (credits: number) => string;
  balance: (credits: number) => string;
}

export function useMoney(): Money {
  const shown = useContext(MoneyContext);
  return useMemo(() => ({ ...shown, figure: (credits: number) => figureOf(credits, shown), amount: (credits: number) => amountOf(credits, shown), balance: (credits: number) => balanceOf(credits, shown) }), [shown]);
}
