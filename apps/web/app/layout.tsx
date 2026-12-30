import "@fontsource-variable/inter";
import "./globals.css";

import { OutdatedPage, THEME_INIT_SCRIPT, ThemeProvider, tabIcons } from "@livepeer/ui";
import { GeistMono } from "geist/font/mono";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Preview } from "@/components/preview";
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={GeistMono.variable}>
      {/* No <head> of our own: when its content arrives late, React loses its place in the page and draws it all again (#240). */}
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>
          {children}
          <OutdatedPage />
          <Preview />
        </ThemeProvider>
      </body>
    </html>
  );
}
