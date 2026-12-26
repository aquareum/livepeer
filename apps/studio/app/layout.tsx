import "@fontsource-variable/inter";
import "./globals.css";

import { OutdatedPage, THEME_INIT_SCRIPT, ThemeProvider } from "@livepeer/ui";
import { GeistMono } from "geist/font/mono";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: { default: "Studio", template: "%s · Studio" }, description: "Generate, edit, understand and interact with video." };

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
    { media: "(prefers-color-scheme: light)", color: "#f4f4f5" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={GeistMono.variable}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>
          {children}
          <OutdatedPage />
        </ThemeProvider>
      </body>
    </html>
  );
}
