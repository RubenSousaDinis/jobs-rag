// Root layout. PR 1: bare HTML shell; the real UI comes from the designer's mocks (PR 7).

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "jobs-rag",
  description: "Search open jobs in plain words. Work in progress.",
  // Not public yet (plan: PR 13 turns indexing on).
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
