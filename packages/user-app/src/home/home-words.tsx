import type { ReactNode } from "react";

/** The middle of Home: what the place is for, over what someone asks with. */
export function HomeWords({ children }: { children: ReactNode }) {
  return (
    <section className="relative mx-auto flex w-full max-w-[800px] flex-1 flex-col items-center justify-center px-4 pb-[14vh] pt-10 md:px-6">
      <h1 className="text-balance text-center text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-foreground md:text-display">
        Direct anything.
      </h1>
      <p className="mt-3 max-w-[460px] text-balance text-center text-lead text-muted-foreground">
        Describe a scene and watch it play out. Then edit it, restyle it, or take it live.
      </p>
      {children}
    </section>
  );
}
