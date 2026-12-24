// The body of /about (design 12 handoff 3.2, 3.12, 6.3, 8). PR 12b.
//
// A server component with no state: the facts come in as props, so a test renders the page with
// every optional slot null and every one set. A null slot is left out (handoff 6.3, "While a slot of
// SITE is null"); nothing here ever renders "to be confirmed" or an empty slot.

import { ABOUT_SECTIONS, ABOUT_LINKS, crawlerParagraph, KEPT_ROWS, RECEIVERS } from "@/lib/ui/about-words";
import { newIssueUrl, type SiteFacts } from "@/lib/ui/site-facts";
import { EVAL_PATH } from "@/lib/ui/site-links";
import type { ReactNode } from "react";
import { OutsideLink } from "./outside-link";

function Toc() {
  return (
    <nav className="index toc" aria-label="On this page">
      <ol>
        {ABOUT_SECTIONS.map(([id, title], i) => (
          <li key={id}>
            <a href={`#${id}`}>
              <span className="ix-n">{i + 1}</span>
              <span className="ix-t">{title}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Section({ n, children }: { n: number; children: ReactNode }) {
  const [id, title] = ABOUT_SECTIONS[n - 1]!;
  return (
    <section className="sec" id={id} aria-labelledby={`${id}-h`}>
      <h2 className="sec-h" id={`${id}-h`}>
        <span className="sec-n" aria-hidden="true">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Retention({ slot, provider }: { slot: SiteFacts["anthropicRetention"]; provider: "Anthropic" | "Voyage AI" }) {
  // Null: the dd is left out; what the provider receives is still said in the dd above.
  if (!slot) return null;
  return (
    <dd className="sm">
      {slot.words} <OutsideLink href={slot.href} words={ABOUT_LINKS.retentionLink(provider)} />
    </dd>
  );
}

export function AboutPage({ site, crawlerNamesAbout }: { site: SiteFacts; crawlerNamesAbout: boolean }) {
  const crawler = crawlerParagraph(crawlerNamesAbout);
  return (
    <main className="frame doc" id="main">
      <div className="split">
        <div>
          <h1 className="page-h">About jobs-rag</h1>
          <p className="lead">
            A search over the open jobs that companies publish on their public job boards. Ask in plain words, and see why each result ranked where it did.
          </p>
          <details className="toc-fold">
            <summary>
              On this page<i className="chev" aria-hidden="true"></i>
            </summary>
            <Toc />
          </details>
        </div>
        <div className="side">
          <Toc />
        </div>
      </div>

      <Section n={1}>
        <div className="prose">
          <p>
            You search the way you would ask a person: “remote backend roles in the EU over €100k”. A model reads the sentence into filters you can change,
            and the search then looks for the meaning of your words and for the words themselves.
          </p>
          <p>
            You can also paste your CV. A model reads it against the open jobs closest to it and says which fit, with each reason tied to a passage of the
            ad.
          </p>
          <p>
            Nothing here is meant to be taken on trust. Every search can show how it ran,{" "}
            <a href={EVAL_PATH}>the search is measured against a fixed list of questions</a>, and <a href="#code">the code is public</a>.
          </p>
          <p>
            It is free to use, within limits that keep its costs fixed.
            {site.runBy ? (
              <>
                {" "}
                It is run by <OutsideLink href={site.runBy.href} words={site.runBy.name} />.
              </>
            ) : null}
          </p>
        </div>
      </Section>

      <Section n={2}>
        <p className="sec-lead">
          Every job on this site comes from a public job board that an employer hosts on Ashby, a hiring platform. Once a day this site reads each board’s
          public list of open jobs.
        </p>
        <div className="points">
          <p>
            <b>What is shown.</b> The job’s title, company, location and pay as the employer published them, and short passages of the ad. Never the whole ad.
          </p>
          <p>
            <b>Where you apply.</b> On the employer’s own page, hosted on Ashby. Every result links there. This site has no application form.
          </p>
          <p>
            <b>How fresh it is.</b> Each board is read once a day. A job the employer closes or unlists is gone from here after the next daily read.
          </p>
          <p>
            <b>Whose words they are.</b> The ads belong to the employers who wrote them.
          </p>
        </div>
        <div className="notice" role="note">
          <strong>Not affiliated with or endorsed by Ashby.</strong>“Ashby” is the trademark of its owner. It is named here only to say where the job boards
          are hosted.
        </div>
      </Section>

      <Section n={3}>
        <p className="sec-lead">This site has no accounts, no analytics cookies and no third-party scripts. This is everything it keeps and does not keep.</p>
        <ul className="kept">
          {KEPT_ROWS.map((row) => (
            <li className="kept-row" key={row.what}>
              <h3 className="kept-what">{row.what}</h3>
              <span className={row.kept ? "verdict verdict-strong" : "verdict"}>{row.tag}</span>
              <p className="kept-why">{row.why}</p>
              <p className="kept-how machine">{row.how}</p>
            </li>
          ))}
        </ul>
        <h3 className="sub">Who else receives it</h3>
        <p className="sec-lead">Two companies run the models this site uses. The match page says this before you send a CV.</p>
        <dl className="sent">
          {RECEIVERS.map((r) => (
            <div key={r.name}>
              <dt>{r.name}</dt>
              <dd>{r.gets}</dd>
              {r.name === "Anthropic" ? <Retention slot={site.anthropicRetention} provider="Anthropic" /> : null}
              {r.name === "Voyage AI" ? <Retention slot={site.voyageRetention} provider="Voyage AI" /> : null}
            </div>
          ))}
        </dl>
        <div className="prose">
          <p>
            <b>A PDF is read on your device.</b> If you choose a PDF on the match page, your browser takes the text out of it and puts it in the box, where you
            can check it. The file itself is never sent, to this site or anyone else: only the text is, when you press Match my CV, as if you had pasted it.
          </p>
          <p>
            <b>What is removed first.</b> Before a CV leaves this site, e-mail addresses, phone numbers and links are removed from it. Not your name or street
            address: delete those yourself if you prefer.
          </p>
        </div>
      </Section>

      <Section n={4}>
        <p className="sec-lead">
          If you are an employer and do not want your job board on this site, open a GitHub issue that names the board. Its address on Ashby is
          enough.
        </p>
        <div className="contact">
          <b>Takedown requests</b>
          {/* Before the link: whoever follows it should already know the request can be read by anyone. */}
          <p>The issue is public: anyone can read it. You need a GitHub account to open one.</p>
          <OutsideLink className="link" href={newIssueUrl(site.repoUrl)} words={ABOUT_LINKS.newIssue} />
        </div>
        <div className="points">
          <p>
            <b>What happens then.</b> The board is blocked. It and its jobs are removed within one crawl, and the crawl runs once a day. A blocked board stays
            off this site.
          </p>
          <p>
            <b>To remove one job and keep the rest.</b> Close or unlist it on Ashby. It leaves this site at the next daily crawl, with nothing to ask.
          </p>
          <p>
            <b>{crawler.lead}</b> {crawler.text}
          </p>
        </div>
      </Section>

      <Section n={5}>
        <div className="prose">
          <p>The whole project is public: the code, the tests, every measurement, and a lesson for each step of building it.</p>
          <p>
            <OutsideLink className="link" href={site.repoUrl} words={ABOUT_LINKS.repo} />
          </p>
          <p className="sm muted">
            The code is under the MIT licence. The lessons and the synthetic job ads are under CC BY 4.0. Real job ads are not in the repository.
          </p>
        </div>
      </Section>
    </main>
  );
}
