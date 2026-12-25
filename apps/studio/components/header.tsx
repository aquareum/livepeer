import type { InstanceDescription } from "@livepeer/api-client/types";
import { BrandBadge, BrandWordmark, Button } from "@livepeer/ui";

import { instanceUrl } from "@/lib/env";

/** Studio's pages. The ones that haven't moved here are still the instance's own, and the same account opens them. */
const PAGES = [
  { label: "Chat", href: "/studio" },
  { label: "Create", href: "/studio/create" },
  { label: "Characters", href: "/studio/characters" },
] as const;

export function Header({ instance: { name, logo, content }, person }: { instance: InstanceDescription; person: string }) {
  const pages = PAGES.filter(({ label }) => label !== "Characters" || content.characters);
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-hairline px-4 py-2 md:px-6">
      <span className="flex h-11 items-center gap-2">
        <BrandWordmark brand={{ name, symbol: logo.symbol ?? undefined, wordmark: logo.wordmark ?? undefined, tint: logo.tint }} className="h-[15px] w-auto shrink-0" />
        <BrandBadge label="Studio" />
      </span>
      <nav aria-label="Studio" className="order-last -mx-3 flex w-full overflow-x-auto text-body text-muted-foreground md:order-none md:mx-0 md:w-auto">
        {pages.map(({ label, href }) => <a key={href} href={`${instanceUrl()}${href}`} className="flex h-11 items-center px-3 transition-colors hover:text-foreground">{label}</a>)}
        <a href="/library" aria-current="page" className="flex h-11 items-center px-3 font-medium text-foreground">Library</a>
      </nav>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        <span className="hidden truncate text-body text-muted-foreground sm:block">{person}</span>
        <form action="/sign-out" method="post"><Button type="submit" size="sm">Sign out</Button></form>
      </div>
    </header>
  );
}
