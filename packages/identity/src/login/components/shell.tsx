import { FrameDots } from "@livepeer/ui";
import type { ReactNode } from "react";

import { appName } from "../app-name";
import { isHouse } from "../house";
import type { KcContext } from "../KcContext";
import { BrandMark } from "./brand-mark";

/**
 * What someone is signing in to: the app the instance sent them from, or the instance itself. That is the realm's
 * display name, which setup takes from the instance's own.
 */
export function instanceName(kcContext: KcContext): string {
  return appName() || kcContext.realm.displayName || kcContext.realm.name;
}

/**
 * The card every page sits in: the same one as the app's sign-in page (`apps/web/app/sign-in`), so going
 * from the app to here and back reads as one place. The mark, a title, an optional line under it, the
 * page, and a quieter strip along the bottom for the way out.
 */
export function Shell({ kcContext, title, lead, footer, children }: { kcContext: KcContext; title: ReactNode; lead?: ReactNode; footer?: ReactNode; children?: ReactNode }) {
  const { IDENTITY_SYMBOL_URL, IDENTITY_SYMBOL_TINT } = kcContext.properties;
  const house = isHouse(kcContext.realm, IDENTITY_SYMBOL_URL);
  return (
    <main data-house={house || undefined} className="relative flex min-h-dvh items-center justify-center px-4 py-10">
      {house ? <FrameDots strength={0.8} className="top-auto h-[38%] [mask-image:linear-gradient(transparent,black_70%)]" /> : null}
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-sheet border border-hairline bg-card">
        <div className="p-8">
          <BrandMark name={instanceName(kcContext)} src={IDENTITY_SYMBOL_URL} tint={IDENTITY_SYMBOL_TINT !== "false"} />
          <h1 id="kc-page-title" className="page-title mt-6 text-balance text-center">
            {title}
          </h1>
          {lead ? <div className="mt-3 text-pretty text-center text-body text-muted-foreground">{lead}</div> : null}
          {children}
        </div>
        {footer ? <div className="border-t border-hairline bg-muted px-8 py-5 text-center text-body text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2">{footer}</div> : null}
      </div>
    </main>
  );
}

/** Something Keycloak has to say about the last step. A problem reads as one; anything else is said quietly. */
export function Notice({ kind, children }: { kind: "error" | "warning" | "info" | "success"; children: ReactNode }) {
  const problem = kind === "error" || kind === "warning";
  return (
    <p role={problem ? "alert" : "status"} className={problem ? "mt-3 text-pretty text-center text-body text-destructive" : "mt-3 text-pretty text-center text-body text-muted-foreground"}>
      {children}
    </p>
  );
}
