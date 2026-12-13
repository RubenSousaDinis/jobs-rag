// Root layout: fonts, tokens, and the frame every screen shares (skip link, header, footer). PR 7.
//
// Fonts are self-hosted by next/font at build time (handoff 2): the browser asks no third party for
// anything. PR 7's header is the wordmark alone and its footer the disclaimer alone: a link ships in
// the PR that ships its target (handoff 1). PR 10d adds the header's "Match my CV", shown only when a
// match can run (match-page.ts, matchLinksShown).

import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { SiteNav, Wordmark } from "@/components/site-nav";
import { matchLinksShown } from "@/lib/ui/server/match-page";
import "./tokens.css";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-schibsted" });
const serif = Newsreader({ subsets: ["latin"], display: "swap", axes: ["opsz"], variable: "--font-newsreader" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap", variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "jobs-rag: search open jobs in plain words",
  description: "Search open jobs in plain words, then see why each result ranked where it did.",
  // Not public yet (plan: PR 13 turns indexing on).
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="frame top">
          <Wordmark />
          {matchLinksShown(process.env) ? <SiteNav /> : null}
        </header>
        {children}
        <footer className="frame">
          <div className="foot">
            <p>Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
