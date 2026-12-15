// `/about`: what the site is, where its jobs come from, what it keeps of what a visitor types, and
// how an employer takes a board off it (design 12 handoff 1, 6.3). PR 12b.
//
// Static: no database, no request, no client code. Every fact comes from constants (site-facts.ts),
// so the build prerenders it. The crawler's User-Agent points here once it has a domain (spec 5.6),
// so the path is fixed. No robots of its own: it follows the layout's, open when SITE_INDEXABLE=1 (PR 13a).

import type { Metadata } from "next";
import { AboutPage } from "@/components/about-page";
import { CRAWLER_NAMES_ABOUT, SITE } from "@/lib/ui/site-facts";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "About, privacy and takedown · jobs-rag",
  description: "What jobs-rag is, where its jobs come from, what it keeps of what you type, and how an employer takes a board off it.",
};

export default function About() {
  return <AboutPage site={SITE} crawlerNamesAbout={CRAWLER_NAMES_ABOUT} />;
}
