// `/eval`: how the search is measured, rendered from the saved rows (design 12 handoff 1, 6.2). PR 12c.
//
// Static: eval/results.json, the gold file and eval/tried.ts are read at build time, and nothing
// else. No database and no request, so it builds with neither. The rows arrive as a static import of
// the JSON, so the route has no file read of its own for them: invalid JSON fails the bundle and a
// malformed row fails the prerender (parseResultRows throws). A broken file must not publish a page
// that looks fine (handoff 7).
// No robots of its own: it follows the layout's, open when SITE_INDEXABLE=1 (PR 13a).

import type { Metadata } from "next";
import { EvalPage } from "@/components/eval-page";
import { currentGolds } from "@/lib/ui/server/eval-golds";
import { SITE } from "@/lib/ui/site-facts";
import savedRows from "../../../eval/results.json";
import { parseResultRows } from "../../../eval/results";
import { K } from "../../../eval/score";
import { TRIED } from "../../../eval/tried";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "How the search is measured · jobs-rag",
  description: `Every saved run of the search eval: recall@${K}, hit@${K} and MRR, each question’s ranks, and what was tried and dropped.`,
};

export default function Eval() {
  return <EvalPage rows={parseResultRows(savedRows)} tried={TRIED} golds={currentGolds()} repoUrl={SITE.repoUrl} />;
}
