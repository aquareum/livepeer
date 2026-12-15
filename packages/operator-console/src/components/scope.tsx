import { cn } from "@livepeer/ui";
import type { ComponentType, ReactNode } from "react";

/** Whose a page shows. Only someone who runs the instance may ask for everyone's. */
export type Scope = "mine" | "everyone";

/** The search a page reads its scope from. Anything else is the page's own default. */
export const scopeFrom = (value: string | string[] | undefined): Scope | null => (value === "mine" || value === "everyone" ? value : null);

/** "Mine / Everyone", as links, so each can be kept and come back to. */
export function ScopeFilter({ scope, href, Link }: { scope: Scope; href: string; Link: ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }> }) {
  return (
    <nav aria-label="Whose" className="inline-flex h-8 items-center rounded-full bg-secondary p-0.5">
      {(["mine", "everyone"] as const).map((value) => (
        <Link
          key={value}
          href={`${href}?whose=${value}`}
          aria-current={scope === value ? "page" : undefined}
          className={cn("inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium transition-colors", scope === value ? "bg-panel text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {value === "mine" ? "Mine" : "Everyone"}
        </Link>
      ))}
    </nav>
  );
}
