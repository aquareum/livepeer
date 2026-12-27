"use client";

import { Input } from "@livepeer/ui";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** How long after the last keystroke a search is sent. */
const SEARCH_AFTER_MS = 300;
/** The most of what is typed that is searched for. */
const SEARCH_MAX = 100;

/**
 * The list's search: it searches as it is typed, a moment after the typing stops, and at once on Enter. Without
 * `onSearch` it is a plain form that loads the page again with `?q=`, which works before any script has loaded.
 */
export function SearchField({ label, search, placeholder, searching, onSearch }: { label: string; search: string; placeholder: string; searching: boolean; onSearch?: ((query: string) => void) | undefined }) {
  const [value, setValue] = useState(search);
  const sent = useRef(search);
  const field = useRef<HTMLInputElement>(null);
  const send = (typed: string): void => {
    const query = typed.trim().slice(0, SEARCH_MAX);
    if (!onSearch || query === sent.current) return;
    sent.current = query;
    onSearch(query);
  };
  const sending = useRef(send);
  sending.current = send;
  useEffect(() => {
    const timer = setTimeout(() => sending.current(value), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [value]);
  // The page was reached another way, such as with Back: the field shows what the list was searched for.
  useEffect(() => {
    if (searching || search === sent.current) return;
    sent.current = search;
    setValue(search);
  }, [search, searching]);
  return (
    <form
      method="get"
      role="search"
      className="relative w-full max-w-md lg:max-w-[300px]"
      onSubmit={
        onSearch
          ? (event) => {
              event.preventDefault();
              send(value);
            }
          : undefined
      }
    >
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
      <Input ref={field} name="q" type="search" value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} aria-label={label} autoComplete="off" maxLength={SEARCH_MAX} className="h-9 px-9 text-[13px] [&::-webkit-search-cancel-button]:hidden" />
      {value ? (
        <button
          type="button"
          aria-label="Clear the search"
          className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-subtle-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => {
            setValue("");
            send("");
            field.current?.focus();
          }}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
}
