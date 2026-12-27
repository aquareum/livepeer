"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";

import { cn } from "../lib/cn";
import { filterOptions, type SelectGroup } from "../lib/filter-options";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export interface SelectProps<T extends string> {
  /** For the `htmlFor` of the field's label. */
  id: string;
  groups: ReadonlyArray<SelectGroup<T>>;
  value: T;
  onValueChange: (value: T) => void;
  /** Names the list and its search, such as "Find a model". */
  searchLabel: string;
  className?: string;
}

/** A list this long gets a search. In a shorter one it is only in the way. */
const SEARCH_FROM = 10;
/** How long a pause starts a new word, when typing in a list without a search. */
const TYPING_MS = 700;

function OptionText({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      {icon}
      <span className="truncate">{label}</span>
    </span>
  );
}

const SELECT_FIELD =
  "group flex h-11 w-full items-center gap-2 rounded-field border border-hairline bg-muted px-3 text-left text-body outline-none transition-colors duration-150 hover:border-input focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-input";

/** Turns over while what it belongs to is open. */
function Arrow({ className }: { className: string }) {
  return <ChevronDown aria-hidden className={cn("shrink-0 transition-transform duration-200 ease-out-expo group-data-[state=open]:rotate-180", className)} />;
}

/** The small button a list is narrowed with: what it narrows by, and once something is chosen, that, filled in. Goes in a `PopoverTrigger`. */
export function FilterButton({ name, chosen, className, ...button }: { name: string; /** What is chosen, in a word or two. Null when nothing is. */ chosen: string | null } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "name" | "children"> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      {...button}
      className={cn(
        "group inline-flex h-9 shrink-0 select-none items-center gap-1 rounded-full border border-hairline pl-3 pr-2 text-[13px] font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground md:h-8",
        chosen !== null && "border-transparent bg-active text-foreground",
        className,
      )}
    >
      <span className="max-w-44 truncate">{chosen ?? name}</span>
      <Arrow className="size-3.5" />
    </button>
  );
}

/** What a button that opens a list says of itself, and the arrow keys that open it. */
const opensList = (listId: string, open: boolean, onOpen: () => void) =>
  ({
    role: "combobox",
    "aria-haspopup": "listbox",
    "aria-expanded": open,
    "aria-controls": open ? listId : undefined,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      onOpen();
    },
  }) as const;

function SelectField({ listId, open, onOpen, icon, label, className, ...button }: { listId: string; open: boolean; onOpen: () => void; icon?: ReactNode; label: string } & ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      {...button}
      {...opensList(listId, open, onOpen)}
      className={cn(SELECT_FIELD, className)}
    >
      <OptionText icon={icon} label={label} />
      <Arrow className="size-4 text-muted-foreground" />
    </button>
  );
}

/** What holds the list. The list puts focus where it is wanted as it opens. */
function SelectPopover({ searchLabel, className, children }: { searchLabel: string; className?: string; children: ReactNode }) {
  return (
    <PopoverContent sideOffset={6} aria-label={searchLabel} onOpenAutoFocus={(event) => event.preventDefault()} className={cn("flex max-h-[min(420px,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) flex-col overflow-hidden p-0", className)}>
      {children}
    </PopoverContent>
  );
}

/** A field that picks one of a grouped list, with a search once the list is long. Arrow keys move, Enter picks, and Escape leaves it as it was. */
export function Select<T extends string>({ id, groups, value, onValueChange, searchLabel, className }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const chosen = groups.flatMap(({ options }) => options).find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SelectField id={id} listId={listId} open={open} onOpen={() => setOpen(true)} icon={chosen?.icon} label={chosen?.label ?? value} className={className} />
      </PopoverTrigger>
      <SelectPopover searchLabel={searchLabel}>
        <SelectList
          listId={listId}
          groups={groups}
          chosen={[value]}
          searchLabel={searchLabel}
          onPick={(next) => {
            setOpen(false);
            if (next !== value) onValueChange(next);
          }}
          onClose={() => setOpen(false)}
        />
      </SelectPopover>
    </Popover>
  );
}

export interface MultiSelectProps<T extends string> extends Omit<SelectProps<T>, "value" | "onValueChange"> {
  values: ReadonlyArray<T>;
  onValuesChange: (values: T[]) => void;
  /** What the list is narrowed by, as the button says it with nothing chosen: "Person". */
  name: string;
  /** Several of them, after their number: "people" in "2 people". */
  many: string;
  /** What none chosen means, such as "Everyone". It is the first in the list, and choosing it takes the others off. */
  all: string;
}

const ALL = "";

/** A small button that narrows a list by any number of things. What it opens stays open while they are picked, and none is all of them. */
export function MultiSelect<T extends string>({ id, groups, values, onValuesChange, name, many, all, searchLabel, className }: MultiSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const chosen = groups.flatMap(({ options }) => options).filter((option) => values.includes(option.value));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <FilterButton id={id} name={name} chosen={chosen.length > 1 ? `${chosen.length} ${many}` : (chosen[0]?.label ?? null)} aria-label={`${searchLabel}: ${chosen.map(({ label }) => label).join(", ") || all}`} {...opensList(listId, open, () => setOpen(true))} className={className} />
      </PopoverTrigger>
      <SelectPopover searchLabel={searchLabel} className="w-64">
        <SelectList<T | typeof ALL>
          listId={listId}
          groups={[{ options: [{ value: ALL, label: all }] }, ...groups]}
          chosen={chosen.length > 0 ? values : [ALL]}
          many
          searchLabel={searchLabel}
          onPick={(next) => onValuesChange(next === ALL ? [] : values.includes(next) ? values.filter((value) => value !== next) : [...values, next])}
          onClose={() => setOpen(false)}
        />
      </SelectPopover>
    </Popover>
  );
}

interface SelectListProps<T extends string> {
  listId: string;
  groups: ReadonlyArray<SelectGroup<T>>;
  chosen: ReadonlyArray<T>;
  /** Whether more than one can be. */
  many?: boolean;
  searchLabel: string;
  onPick: (value: T) => void;
  onClose: () => void;
}

/** What opens. Mounted afresh each time, so the last search is never still there. */
function SelectList<T extends string>({ listId, groups, chosen, many = false, searchLabel, onPick, onClose }: SelectListProps<T>) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<T | undefined>(chosen[0]);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const searchable = groups.reduce((count, { options }) => count + options.length, 0) >= SEARCH_FROM;
  const shown = useMemo(() => filterOptions(groups, query), [groups, query]);
  const options = shown.flatMap((group) => group.options);
  const at = options.findIndex((option) => option.value === active);
  const optionId = (option: T) => `${listId}-${option}`;
  const activeId = at >= 0 && active !== undefined ? optionId(active) : undefined;

  useEffect(() => {
    // On a touch screen the keyboard would cover the list, so it waits for a tap on the search.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    (touch ? listRef.current : (searchRef.current ?? listRef.current))?.focus({ preventScroll: true });
    listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "center" });
  }, []);

  const moveTo = (index: number) => {
    const option = options[Math.max(0, Math.min(index, options.length - 1))];
    if (!option) return;
    setActive(option.value);
    document.getElementById(optionId(option.value))?.scrollIntoView({ block: "nearest" });
  };

  const search = (text: string) => {
    setQuery(text);
    setActive(text.trim() ? filterOptions(groups, text)[0]?.options[0]?.value : chosen[0]);
    listRef.current?.scrollTo({ top: 0 });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Enter while a word is still being composed accepts the word.
    if (event.nativeEvent.isComposing) return;
    const inSearch = event.target === searchRef.current;
    const pick = () => at >= 0 && active !== undefined && onPick(active);
    const actions: Record<string, () => void> = {
      ArrowDown: () => moveTo(at + 1),
      ArrowUp: () => moveTo(at < 0 ? options.length - 1 : at - 1),
      Enter: pick,
      Tab: onClose,
      // In the search these move the caret and type a space.
      ...(inSearch ? {} : { Home: () => moveTo(0), End: () => moveTo(options.length - 1), " ": pick }),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    } else if (!inSearch && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (searchRef.current) {
        searchRef.current.focus();
        search(query + event.key);
        return;
      }
      const text = (event.timeStamp - typed.current.at < TYPING_MS ? typed.current.text : "") + event.key.toLowerCase();
      typed.current = { text, at: event.timeStamp };
      const index = options.findIndex(({ label }) => label.toLowerCase().startsWith(text));
      if (index >= 0) moveTo(index);
    }
  };

  return (
    <div onKeyDown={onKeyDown} className="flex min-h-0 flex-col">
      {searchable ? (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-hairline px-4">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          {/* 16px on a phone, since iOS zooms the page into anything smaller. */}
          <input
            ref={searchRef}
            type="text"
            role="combobox"
            aria-label={searchLabel}
            aria-expanded
            aria-autocomplete="list"
            aria-controls={listId}
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder={searchLabel}
            value={query}
            onChange={(event) => search(event.target.value)}
            className="h-11 min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-subtle-foreground md:text-body"
          />
        </div>
      ) : null}
      <div ref={listRef} id={listId} role="listbox" aria-multiselectable={many || undefined} aria-label={searchLabel} aria-activedescendant={activeId} tabIndex={-1} className={cn("min-h-0 overflow-y-auto overscroll-contain p-1.5 outline-none", options.length === 0 && "hidden")}>
        {shown.map((group, index) => (
          <div key={group.label ?? index} role="group" {...(group.label ? { "aria-labelledby": `${listId}-group-${index}` } : {})} className="not-first:mt-1.5">
            {group.label ? <div id={`${listId}-group-${index}`} className="px-2.5 pb-1 pt-1.5 text-caption font-medium text-subtle-foreground">{group.label}</div> : null}
            {group.options.map((option) => (
              <div
                key={option.value}
                id={optionId(option.value)}
                role="option"
                aria-selected={chosen.includes(option.value)}
                onPointerMove={() => setActive(option.value)}
                onClick={() => onPick(option.value)}
                className={cn("flex min-h-10 cursor-default select-none items-center gap-2.5 rounded-field px-2.5 py-1.5 text-body", option.value === active && "bg-hover")}
              >
                <OptionText icon={option.icon} label={option.label} />
                {chosen.includes(option.value) ? <Check aria-hidden className="size-4 shrink-0" /> : null}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p role="status" className={options.length === 0 ? "break-words px-4 py-6 text-center text-body text-muted-foreground" : "sr-only"}>
        {options.length === 0 ? `Nothing matches “${query.trim()}”.` : ""}
      </p>
    </div>
  );
}
