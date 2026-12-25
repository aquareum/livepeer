import type { Metadata } from "next";
import type { ReactNode } from "react";

import { APP_NAME } from "@/lib/env";

import "./globals.css";

export const metadata: Metadata = { title: APP_NAME, description: "Describe a place and get a picture of it." };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
