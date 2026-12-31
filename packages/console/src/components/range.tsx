import type { MoneyRange } from "@livepeer/api-client";
import type { ComponentType, ReactNode } from "react";

import { LinkSwitch } from "./link-switch";

export const RANGES: ReadonlyArray<{ value: MoneyRange; label: string }> = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

export const rangeOf = (asked: string | string[] | undefined): MoneyRange | undefined => RANGES.find(({ value }) => value === asked)?.value;

type RangeLink = ComponentType<{ href: string; className?: string; children: ReactNode; scroll?: boolean; "aria-current"?: "page" | undefined }>;

/** How far back to look. Links, so what is on screen can be kept and shared. */
export function RangeSwitch({ value, hrefOf, ...how }: { value: MoneyRange; hrefOf: (range: MoneyRange) => string; } & ({ Link: RangeLink } | { onChoose: (range: MoneyRange) => void; waiting: boolean })) {
  return <LinkSwitch name="Time range" value={value} options={RANGES.map(({ value: range, label }) => ({ value: range, label, href: hrefOf(range) }))} {...how} />;
}
