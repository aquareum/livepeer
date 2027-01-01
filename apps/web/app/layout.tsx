import "@fontsource-variable/inter";
import "./globals.css";

import { hasOwnBrand } from "@livepeer/config";
import { HouseBrandProvider, OutdatedPage, THEME_INIT_SCRIPT, ThemeProvider, tabIcons } from "@livepeer/ui";
import { GeistMono } from "geist/font/mono";
import { GeistPixelSquare } from "geist/font/pixel/square";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Preview } from "@/components/preview";
import { desktopWindow } from "@/lib/env";
import { instance } from "@/lib/instance";

export async function generateMetadata(): Promise<Metadata> {
  const { name, logo } = await instance();
  return {
    title: { default: name, template: `%s · ${name}` },
    description: "Generate, edit, understand and interact with video on an open network.",
    icons: tabIcons(logo?.symbol),
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
    { media: "(prefers-color-scheme: light)", color: "#f4f4f5" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const house = !hasOwnBrand(await instance());
  const desktop = desktopWindow();
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning {...(desktop ? { "data-window": desktop } : {})} className={`${GeistMono.variable} ${GeistPixelSquare.variable}`}>
      {/* No <head> of our own: when its content arrives late, React loses its place in the page and draws it all again (#240). */}
      <body data-house={house || undefined} className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>
          {desktop === "mac" ? <div aria-hidden className="window-strip" /> : null}
          <HouseBrandProvider value={house}>{children}</HouseBrandProvider>
          <OutdatedPage />
          <Preview />
        </ThemeProvider>
      </body>
    </html>
  );
}
