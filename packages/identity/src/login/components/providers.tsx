import { AppleMark, DiscordMark, GoogleMark } from "@livepeer/ui";
import type { ComponentType, SVGProps } from "react";

const MARKS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = { google: GoogleMark, apple: AppleMark, discord: DiscordMark };

/** How a provider is named to a person: Keycloak's display name, or its alias with a capital. */
export function providerName(provider: { alias: string; displayName?: string }): string {
  return provider.displayName?.trim() || provider.alias.charAt(0).toUpperCase() + provider.alias.slice(1);
}

/** One button for each identity provider the realm has switched on, with the provider's own mark where we have it. */
export function Providers({ providers, label }: { providers: { alias: string; displayName: string; loginUrl: string }[]; label: (name: string) => string }) {
  return (
    <div className="flex flex-col gap-2">
      {providers.map((provider) => {
        const Mark = MARKS[provider.alias];
        return (
          <a
            key={provider.alias}
            id={`social-${provider.alias}`}
            href={provider.loginUrl}
            className="flex h-12 items-center justify-center gap-2.5 rounded-full border border-hairline text-lead font-medium text-foreground transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.97]"
          >
            {Mark ? <Mark className="size-[18px]" /> : null}
            {label(providerName(provider))}
          </a>
        );
      })}
    </div>
  );
}

export function Divider({ children }: { children: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-caption text-subtle-foreground">
      <span className="h-px flex-1 bg-hairline" />
      {children}
      <span className="h-px flex-1 bg-hairline" />
    </div>
  );
}
