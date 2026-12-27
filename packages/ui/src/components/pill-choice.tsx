"use client";

import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { cn } from "../lib/cn";
import { LAYOUT_SPRING } from "../lib/motion";

export interface PillChoiceProps<T extends string | number> {
  /** What is being chosen, for a screen reader. */
  legend: string;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}

/** A few answers side by side, on a surface: the raised one is chosen, and it slides to the next. */
export function PillChoice<T extends string | number>({ legend, options, value, onValueChange, className }: PillChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} className={cn("grid rounded-full border border-hairline bg-muted p-1", className)}>
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={cn("relative flex h-10 cursor-pointer select-none items-center justify-center rounded-full text-[14px] font-medium transition-colors duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", option.value === value ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
          <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onValueChange(option.value)} className="sr-only" />
          {option.value === value ? <motion.span layoutId={`${name}-thumb`} transition={LAYOUT_SPRING} className="absolute inset-0 rounded-full border border-hairline bg-card shadow-(--surface-lifted-depth)" /> : null}
          <span className="relative">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
