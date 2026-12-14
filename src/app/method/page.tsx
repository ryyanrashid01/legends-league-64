import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Method — Legends League 64",
  description: "How the two tables are built, and what each one measures.",
};

/** The footer reports live coverage figures, so this route blocks on its query. */
export const instant = false;

/**
 * Every explanation on the site lives here, so the results pages can be
 * nothing but results. Linked from the info icon beside each section heading.
 */
export default function MethodPage() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-12">
        <h1 className="display text-4xl">Method</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Two tables, measuring two different things. Keeping them different is
          the point: if both answered what level a player played at, one would
          be redundant.
        </p>

        <section id="league" className="mt-12 scroll-mt-20">
          <h2 className="display text-2xl">Legends League</h2>
          <p className="label mt-1">Points above your own bar</p>

          <div className="mt-4 space-y-4 text-sm leading-relaxed">
            <p>
              Every member&rsquo;s score opens at 2700 and moves by{" "}
              <span className="num">k × (score − expected)</span> per game. The
              expectation comes from the member&rsquo;s{" "}
              <strong>real FIDE rating</strong> against the opponent&rsquo;s
              real rating — never from their league score.
            </p>
            <p>
              That is what the table means. Holding each player to their own
              rating gives every member the same bar: zero. A 2830 facing a 2700
              must score 0.67 to stand still; a 2700 must score 0.50. So it
              answers <em>who most exceeded what they were supposed to do</em>,
              which is the only reading under which resetting everyone to 2700
              means anything.
            </p>
            <p>
              Feeding the league score back into the expectation would produce a
              self-contained Elo that converges on the level a player actually
              played at — a good measurement, but the same one the performance
              table already makes.
            </p>
          </div>

          <dl className="mt-6 space-y-3 border-l border-border pl-4 text-sm">
            <div>
              <dt className="label">It does not damp</dt>
              <dd className="mt-0.5 text-muted-foreground">
                A lead does not decay on its own, so the season is a race rather
                than a convergence.
              </dd>
            </div>
            <div>
              <dt className="label">K is cosmetic</dt>
              <dd className="mt-0.5 text-muted-foreground">
                It scales every total by the same constant, so it cannot reorder
                the table. FIDE&rsquo;s values are used for fidelity.
              </dd>
            </div>
            <div>
              <dt className="label">No minimum games</dt>
              <dd className="mt-0.5 text-muted-foreground">
                A counting stat, so a short sample yields a small total — five
                flawless games cannot reach the top. Rate statistics need
                thresholds; this does not.
              </dd>
            </div>
            <div>
              <dt className="label">Dormant</dt>
              <dd className="mt-0.5 text-muted-foreground">
                A member who drops below 2700 stays in, keeps every point and is
                shown de-emphasised, so they do not compete for attention with
                the players still above the line.
              </dd>
            </div>
          </dl>

          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            It is <strong className="text-foreground">Legends Points</strong>,
            not a rating. 2700 is a scoreboard origin, not a strength estimate.
          </p>
        </section>

        <section id="performance" className="mt-14 scroll-mt-20">
          <h2 className="display text-2xl">Performance</h2>
          <p className="label mt-1">What level they actually played at</p>

          <div className="mt-4 space-y-4 text-sm leading-relaxed">
            <p>
              The textbook formula — average opponent rating plus a bonus read
              off the score percentage — is unusable live. It is undefined on a
              clean sweep, and unstable near the edges, which is exactly where
              short samples live.
            </p>
            <p>
              So the rating is <strong>fitted</strong>: find the rating at which
              the sum of expected scores against this exact set of opponents
              equals the score actually made. Each game contributes its own
              expectation rather than being flattened into an average. A few
              imaginary drawn games against the player&rsquo;s own rating are
              added as a prior, which keeps a sweep finite and pulls short
              samples toward their established level.
            </p>
            <p>
              The fit yields a standard error, and that solves what the league
              cannot. Ten dazzling games make a wide interval, sixty solid ones
              a narrow one. The table ranks on the{" "}
              <strong>lower bound</strong> — the left edge of the bar — so a
              short hot streak sorts below a long strong season on its own, with
              no threshold doing the work.
            </p>
            <p className="text-muted-foreground">
              A minimum-games gate sits on top of that anyway, because readers
              need a clean answer to who is ranked. Unqualified players are
              still measured and still shown, in the same register as a dormant
              member.
            </p>
          </div>
        </section>

        <section id="data" className="mt-14 scroll-mt-20">
          <h2 className="display text-2xl">Data</h2>
          <p className="label mt-1">Where the games come from</p>

          <div className="mt-4 space-y-4 text-sm leading-relaxed">
            <p>
              Games come from{" "}
              <a
                href="https://lichess.org/broadcast"
                className="underline underline-offset-2 hover:text-key"
              >
                Lichess Broadcasts
              </a>
              , which relay over-the-board tournaments live from the venue&rsquo;s
              electronic boards. History is loaded from the Lichess tournament
              dataset; everything since comes from their API, one request at a
              time. Nothing is scraped.
            </p>
            <p>
              Ratings come from the monthly FIDE lists. A game&rsquo;s own Elo
              tags are the players&rsquo; ratings at the time it was played,
              which is what the expectation needs, so those are used first.
            </p>
            <p className="text-muted-foreground">
              Coverage is strongest for elite classical chess and thinner for
              opens and rapid or blitz side events. Chess960 and Fischer Random
              events are detected and excluded — they are not in FIDE&rsquo;s
              three rating pools.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
