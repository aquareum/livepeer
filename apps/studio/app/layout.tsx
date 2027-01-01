import "@fontsource-variable/inter";
import "./globals.css";

import { OutdatedPage, THEME_INIT_SCRIPT, ThemeProvider, tabIcons } from "@livepeer/ui";
import { GeistMono } from "geist/font/mono";
import { GeistPixelSquare } from "geist/font/pixel/square";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { instance } from "@/lib/api";
import { STUDIO_BRAND } from "@/lib/brand";
import { InBrowser } from "@/components/in-browser";
import { anyGateway, desktopWindow } from "@/lib/env";

export async function generateMetadata(): Promise<Metadata> {
  // Asked for with each page, since what Studio serves isn't known when it is built.
  await connection();
  const symbol = anyGateway() ? STUDIO_BRAND.symbol : await instance().then(({ logo }) => logo.symbol, () => null);
  return { title: { default: "Studio", template: "%s · Studio" }, description: "Generate, edit, understand and interact with video.", icons: tabIcons(symbol) };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
    { media: "(prefers-color-scheme: light)", color: "#f4f4f5" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  const desktop = desktopWindow();
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning {...(desktop ? { "data-window": desktop } : {})} className={`${GeistMono.variable} ${GeistPixelSquare.variable}`}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>
          {/* The top of a Mac window with no title bar: what it is moved by, beside its three buttons. */}
          {desktop === "mac" ? <div aria-hidden className="window-strip" /> : null}
          {children}
          {desktop ? <InBrowser /> : null}
          <OutdatedPage />
        </ThemeProvider>
      </body>
    </html>
  );
}
