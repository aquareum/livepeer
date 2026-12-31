import { PageBar } from "@livepeer/ui";

/** A view on its way: its title, and rows at the height they will have, so nothing moves when they arrive. */
export function ConsoleLoading({ title, rows = 10 }: { title: string; rows?: number }) {
  return (
    <div role="status" aria-label={`${title} is loading`}>
      <PageBar title={title} titleClassName="max-md:console-title" className="max-md:pt-5 md:px-6" />
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-1.5 md:px-6 md:pt-5">
        <div aria-hidden className="mb-5 h-5 w-[min(420px,70%)] animate-pulse rounded-[4px] bg-foreground/[0.06] md:hidden" />
        <div aria-hidden className="divide-y divide-hairline rounded-card border border-hairline bg-card">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="flex h-10 items-center justify-between gap-6 px-4">
              <span className="h-3 w-32 animate-pulse rounded-[3px] bg-foreground/[0.08]" />
              <span className="h-3 w-20 animate-pulse rounded-[3px] bg-foreground/[0.06]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
