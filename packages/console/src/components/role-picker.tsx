"use client";

import { OPERATOR_ROLE_COPY, type OperatorRole } from "@livepeer/api-client";
import { Badge, cn } from "@livepeer/ui";
import { Check } from "lucide-react";
import { useId } from "react";

/** What someone invited may do: run the instance in a role, or only use it. */
export type Place = OperatorRole | "none";
/** Each in a line, to be read against the others. The whole of what a member may do is on their own page. */
export const PLACES: Record<Place, { name: string; line: string }> = {
  none: { name: "None", line: "Uses the instance, and sees only what's theirs." },
  owner: { name: OPERATOR_ROLE_COPY.owner.name, line: OPERATOR_ROLE_COPY.owner.can },
  member: { name: OPERATOR_ROLE_COPY.member.name, line: "Runs the day to day: people, top-ups, jobs and reports." },
  viewer: { name: OPERATOR_ROLE_COPY.viewer.name, line: OPERATOR_ROLE_COPY.viewer.can },
};

/** Every role with what it can do, so they can be compared before one is chosen. */
export function RolePicker<T extends Place>({ value, current, options, onChange }: { value: T; /** The role they have now, when it is being changed. */ current?: T; options: readonly T[]; onChange: (role: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Role" className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
      {options.map((place) => (
        <label key={place} className="relative flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-hover has-[:focus-visible]:bg-hover">
          <input type="radio" name={name} value={place} checked={place === value} onChange={() => onChange(place)} className="sr-only" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[13px] font-medium leading-[18px]">{PLACES[place].name}{place === current ? <Badge>Current</Badge> : null}</span>
            <span className="mt-0.5 block text-[12px] leading-4 text-muted-foreground">{PLACES[place].line}</span>
          </span>
          <Check aria-hidden className={cn("size-4 shrink-0 transition-opacity duration-150", place === value ? "opacity-100" : "opacity-0")} />
        </label>
      ))}
    </div>
  );
}
