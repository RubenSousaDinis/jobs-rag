// Root layout: fonts, tokens, and the frame every screen shares (skip link, header, footer). PR 7.
//
// Fonts are self-hosted by next/font at build time (handoff 2): the browser asks no third party for
// anything. PR 7's header is the wordmark alone and its footer the disclaimer alone: a link ships in
// the PR that ships its target (handoff 1). PR 10d adds the header's "Match my CV", shown only when a
// match can run (match-page.ts, matchLinksShown). PR 12b adds the footer's links before the
// disclaimer (design 12 handoff 3.1); both lists are in site-links.ts. PR 12c adds the links to /eval.
// PR 7h: theme-color; the manifest and icons are files beside this one, which Next links by itself.
// PR 13a: robots follow SITE_INDEXABLE (site-indexing.ts); results pages override them, always closed.

import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { FootNav, SiteNav, Wordmark } from "@/components/site-nav";
import { matchLinksShown } from "@/lib/ui/server/match-page";
import { SITE } from "@/lib/ui/site-facts";
import { siteRobots } from "@/lib/ui/site-indexing";
import { footerLinks, headerLinks } from "@/lib/ui/site-links";
import { THEME_COLOR } from "@/lib/ui/theme-color";
import "./tokens.css";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-schibsted" });
const serif = Newsreader({ subsets: ["latin"], display: "swap", axes: ["opsz"], variable: "--font-newsreader" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap", variable: "--font-plex-mono" });

// A function, not a constant, so the flag is read when the page renders (at build for static pages)
// and not once when the module loads.
export function generateMetadata(): Metadata {
  return {
    title: "jobs-rag: search open jobs in plain words",
    description: "Search open jobs in plain words, then see why each result ranked where it did.",
    robots: siteRobots(process.env),
  };
}

// PR 7h: the browser's bar, or the installed window's title bar, takes the page's own background.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const header = headerLinks(matchLinksShown(process.env));
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="frame top">
          <Wordmark />
          {header.length > 0 ? <SiteNav links={header} /> : null}
        </header>
        {children}
        <footer className="frame">
          <div className="foot">
            <FootNav links={footerLinks(SITE.repoUrl)} />
            <p>Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
