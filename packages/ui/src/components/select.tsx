"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "../lib/cn";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** Shown before the label, in the list and in the field once chosen. */
  icon?: ReactNode;
}

export interface SelectGroup<T extends string> {
  label: string;
  options: ReadonlyArray<SelectOption<T>>;
}

export interface SelectProps<T extends string> {
  /** For the `htmlFor` of the field's label. */
  id: string;
  groups: ReadonlyArray<SelectGroup<T>>;
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}

const SCROLL = "flex h-7 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4";

function OptionText({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {icon}
      <span className="truncate">{label}</span>
    </span>
  );
}

/** A field that picks one of a grouped list. Arrow keys move, typing finds by name, and Escape leaves it as it was. */
export function Select<T extends string>({ id, groups, value, onValueChange, className }: SelectProps<T>) {
  const chosen = groups.flatMap(({ options }) => options).find((option) => option.value === value);
  return (
    <SelectPrimitive.Root value={value} onValueChange={(next) => onValueChange(next as T)}>
      <SelectPrimitive.Trigger
        id={id}
        className={cn(
          "group flex h-11 w-full items-center gap-2 rounded-field border border-hairline bg-muted px-3 text-left text-body outline-none transition-colors duration-150 hover:border-input focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-input",
          className,
        )}
      >
        <span className="min-w-0 flex-1">
          {/* Given here, since the list isn't mounted until it opens and the field would arrive from the server empty. */}
          <SelectPrimitive.Value>{chosen ? <OptionText icon={chosen.icon} label={chosen.label} /> : null}</SelectPrimitive.Value>
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-expo group-data-[state=open]:rotate-180" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            "z-50 flex max-h-[min(420px,var(--radix-select-content-available-height))] w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin) flex-col overflow-hidden rounded-card border border-hairline bg-popover text-popover-foreground shadow-float",
            "data-[state=open]:animate-[pop-in_240ms_var(--ease-out-expo)] data-[state=closed]:animate-[pop-out_150ms_var(--ease-out-expo)]",
          )}
        >
          <SelectPrimitive.ScrollUpButton className={SCROLL}><ChevronUp /></SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="p-1.5">
            {groups.map(({ label, options }) => (
              <SelectPrimitive.Group key={label} className="not-first:mt-1.5">
                <SelectPrimitive.Label className="px-2.5 pb-1 pt-1.5 text-caption font-medium text-subtle-foreground">{label}</SelectPrimitive.Label>
                {options.map((option) => (
                  <SelectPrimitive.Item
                    key={option.value}
                    value={option.value}
                    textValue={option.label}
                    className="flex min-h-10 cursor-default select-none items-center gap-2.5 rounded-field px-2.5 py-1.5 text-body outline-none data-[highlighted]:bg-hover"
                  >
                    <span className="min-w-0 flex-1">
                      <SelectPrimitive.ItemText>
                        <OptionText icon={option.icon} label={option.label} />
                      </SelectPrimitive.ItemText>
                    </span>
                    <SelectPrimitive.ItemIndicator><Check className="size-4 shrink-0" /></SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                ))}
              </SelectPrimitive.Group>
            ))}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className={SCROLL}><ChevronDown /></SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
