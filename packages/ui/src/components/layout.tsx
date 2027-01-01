import { Info } from "lucide-react";
import type { ComponentType, CSSProperties, InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from "react";

import { cn } from "../lib/cn";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/**
 * The top of a page. From a tablet up it is a slim bar across the panel that stays while the page scrolls: the title on
 * the left, level with the sidebar's logo, and what can be done on the right. On a phone the logo has a row of its own,
 * so the title is large and scrolls away with the page.
 */
export function PageBar({ title, before, beside, actions, className, titleClassName = "max-md:page-title" }: {
  /** Left out where the page says its own name lower down. */
  title?: string;
  /** Ahead of the title, such as the way back. */
  before?: ReactNode;
  /** Just after the title, such as a mark that says more. */
  beside?: ReactNode;
  /** One marked `data-wide` takes a row of its own on a phone. */
  actions?: ReactNode;
  className?: string;
  /** The title's size on a phone. */
  titleClassName?: string;
}) {
  return (
    <header className={cn("flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 md:sticky md:top-0 md:z-20 md:h-(--page-bar) md:flex-nowrap md:border-b md:border-hairline md:bg-panel", className)}>
      <div className="flex min-w-0 items-center gap-2">
        {before}
        {title ? <h1 className={cn("text-foreground md:bar-title md:truncate", titleClassName)}>{title}</h1> : null}
        {beside}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2 max-md:has-data-wide:w-full max-md:[&>[data-wide]]:flex-1">{actions}</div> : null}
    </header>
  );
}

/**
 * What a page is for, behind a mark beside its title: a sentence under the bar would be cut off from the title it
 * explains. Pressed, not hovered, so it opens on touch. On a phone the sentence is under the title, and only what the
 * page adds with `more` is behind the mark.
 */
export function AboutPage({ title, description, more }: { title: string; description?: string | undefined; more?: ReactNode }) {
  if (!description && !more) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn("group shrink-0 rounded-full p-1 outline-none focus-visible:ring-1 focus-visible:ring-ring", !more && "max-md:hidden")} aria-label={`About ${title}`}>
          <Info aria-hidden className="size-3.5 text-subtle-foreground transition-colors group-hover:text-foreground group-data-[state=open]:text-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex max-w-[320px] flex-col gap-2 px-3 py-2 text-[12px] leading-[17px]">
        {description ? <p className={cn(more && "max-md:hidden")}>{description}</p> : null}
        {more ? <div>{more}</div> : null}
      </PopoverContent>
    </Popover>
  );
}

/** A page inside the content panel: its bar, then optional tabs, then content. */
export function Page({ title, description, actions, tabs, children, width = "default" }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
  width?: "default" | "wide";
}) {
  const max = width === "wide" ? "max-w-[1680px]" : "max-w-[1040px]";
  return (
    <>
      <PageBar title={title} beside={<AboutPage title={title} description={description} />} actions={actions} className="max-md:pt-6 md:px-6" />
      <div className={cn("w-full px-4 pb-16 md:px-6 md:pt-6", description ? "pt-2" : "pt-6", max)}>
        {description ? <p className="mb-6 max-w-[60ch] text-body text-muted-foreground md:hidden">{description}</p> : null}
        {tabs ? <div className="mb-6">{tabs}</div> : null}
        {children}
      </div>
    </>
  );
}

/** A set-in card: hairline edge, one step above the panel. */
export function Card({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={cn("rounded-card border border-hairline bg-card", className)} style={style}>
      {children}
    </div>
  );
}

/** A titled group of rows inside a card, for settings and detail lists. */
/** A titled group of settings. Rows sit in a card; a lone action passes `card={false}` so it isn't boxed twice. */
export function Section({ title, description, card = true, children }: { title: string; description?: string; card?: boolean; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-1 text-body font-semibold text-foreground">{title}</h2>
      {description ? <p className="mb-3 max-w-[64ch] text-caption text-muted-foreground">{description}</p> : <div className="mb-3" />}
      {card ? <Card className="divide-y divide-hairline">{children}</Card> : children}
    </section>
  );
}

export function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <div className="text-body font-medium text-foreground">{label}</div>
        {hint ? <div className="mt-0.5 text-caption text-muted-foreground">{hint}</div> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-input px-6 py-16 text-center">
      <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <h2 className="text-lead font-semibold text-foreground">{title}</h2>
      <p className="mt-1.5 max-w-[380px] text-body text-muted-foreground">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

const FIELD = "block w-full rounded-field border border-hairline bg-muted px-3.5 text-body text-foreground outline-none transition-colors duration-200 placeholder:text-subtle-foreground focus:border-input";

export function Input({ className, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn(FIELD, "h-10", className)} {...props} />;
}

export function Textarea({ className, ref, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={cn(FIELD, "resize-none py-2.5", className)} {...props} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-caption font-medium text-foreground">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-caption text-subtle-foreground">{hint}</span> : null}
    </label>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "live" | "caution" | "warn"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium",
        tone === "neutral" && "bg-secondary text-muted-foreground",
        tone === "live" && "bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] text-brand",
        tone === "caution" && "bg-[color-mix(in_srgb,var(--caution)_14%,transparent)] text-caution",
        tone === "warn" && "bg-[color-mix(in_oklch,var(--destructive)_14%,transparent)] text-destructive",
        className,
      )}
    >
      {children}
    </span>
  );
}
