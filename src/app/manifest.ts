// The web app manifest, served at /manifest.webmanifest: what a phone or computer needs to install
// the site with its own name, icon and window. PR 7h, #75.
//
// There is no service worker on purpose: search and match need the server, and a cache could keep an
// old version, or a search, after a deploy (#75). The icons come from scripts/render-icons.ts.

import type { MetadataRoute } from "next";
import { THEME_COLOR } from "@/lib/ui/theme-color";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // The installed app's identity. Without it the browser uses start_url, so changing that later
    // would make a second app out of the same site.
    id: "/",
    name: "jobs-rag",
    short_name: "jobs-rag",
    description: "Search open jobs in plain words, then see why each result ranked where it did.",
    start_url: "/",
    display: "standalone",
    // A manifest holds one colour, not one per theme. Once a page is open, the layout's theme-color
    // tags take over, and those do follow the theme.
    background_color: THEME_COLOR.light,
    theme_color: THEME_COLOR.light,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // Separate from the 512 above: this one fills the square, because the phone cuts its own shape.
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
