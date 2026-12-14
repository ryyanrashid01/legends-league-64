import { getCoverage } from "@/lib/queries";
import { Mark } from "./mark";

export async function SiteFooter() {
  const coverage = await getCoverage();

  return (
    <footer className="mt-20 border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Mark className="mt-0.5 text-base" />
          <p className="max-w-md leading-relaxed">
            Games via{" "}
            <a
              href="https://lichess.org/broadcast"
              className="text-foreground underline underline-offset-2 hover:text-key"
            >
              Lichess Broadcasts
            </a>{" "}
            (CC-BY-SA-4.0). Ratings from{" "}
            <a
              href="https://ratings.fide.com"
              className="text-foreground underline underline-offset-2 hover:text-key"
            >
              FIDE
            </a>
            . Lichess is a nonprofit run on donations — if you use this, support
            them.
          </p>
        </div>

        <dl className="num grid grid-cols-3 gap-x-6 gap-y-1 text-[11px] sm:text-right">
          <div>
            <dt className="label text-[9px]">Games</dt>
            <dd>{coverage.games.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="label text-[9px]">Players</dt>
            <dd>{coverage.players.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="label text-[9px]">Last game</dt>
            <dd>{coverage.lastGame ?? "—"}</dd>
          </div>
        </dl>
      </div>
    </footer>
  );
}
