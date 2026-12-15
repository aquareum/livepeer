import { cn } from "@livepeer/ui";
import type { ComponentType, ReactNode } from "react";

/** Whose a page shows. Only someone who runs the instance may ask for everyone's. */
export type Scope = "mine" | "everyone";

/** The search a page reads its scope from. Anything else is the page's own default. */
export const scopeFrom = (value: string | string[] | undefined): Scope | null => (value === "mine" || value === "everyone" ? value : null);

type SwitchLink = ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }>;

/** A choice of views, as links, so each can be kept and come back to. */
export function LinkSwitch<T extends string>({ name, value, options, Link }: { name: string; value: T; options: ReadonlyArray<{ value: T; label: string; href: string }>; Link: SwitchLink }) {
  return (
    <nav aria-label={name} className="inline-flex h-8 items-center rounded-full bg-secondary p-0.5">
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          aria-current={option.value === value ? "page" : undefined}
          className={cn("inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-colors", option.value === value ? "bg-panel text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

/** "Mine / Everyone". */
export function ScopeFilter({ scope, href, Link }: { scope: Scope; href: string; Link: SwitchLink }) {
  return (
    <LinkSwitch
      name="Whose"
      value={scope}
      options={[
        { value: "mine", label: "Mine", href: `${href}?whose=mine` },
        { value: "everyone", label: "Everyone", href: `${href}?whose=everyone` },
      ]}
      Link={Link}
    />
  );
}
