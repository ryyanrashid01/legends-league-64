import { connection } from "next/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flag } from "@/components/flag";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { LedgerTable } from "@/components/ledger-table";
import { OpponentToggle, type Opponent } from "@/components/opponent-toggle";
import { PlayerSeasons } from "@/components/player-seasons";
import {
  getLeagueTable,
  getPlayer,
  getPlayerLedger,
  getPlayerSeasons,
  type Format,
} from "@/lib/queries";


/**
 * Every figure on this page comes from Postgres, so the route blocks on its
 * query rather than prerendering a shell. Streaming the tables into Suspense
 * boundaries would be better once there is a loading state worth showing.
 */
export const instant = false;

/** The tab should name the player being looked at. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ fideId: string }>;
}): Promise<Metadata> {
  const { fideId } = await params;
  const player = await getPlayer(fideId);
  return {
    title: player
      ? `${player.name} · Legends League 64`
      : "Player · Legends League 64",
  };
}

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ fideId: string }>;
  searchParams: Promise<{ year?: string; format?: string; opponent?: string }>;
}) {
  await connection();
  const { fideId } = await params;
  const query = await searchParams;

  const player = await getPlayer(fideId);
  if (!player) notFound();

  const seasons = await getPlayerSeasons(player.playerId);

  // Arriving from a table carries that table's season in the query, so the
  // profile opens on what you were just looking at. Landing here cold —
  // a shared link, a search — falls back to the newest classical season the
  // player has, because that is the one people mean by default.
  const latestClassical = seasons.find((s) => s.format === "classical");
  const fallback = latestClassical ?? seasons[0];

  const format = (query.format ?? fallback?.format ?? "classical") as Format;
  const requestedYear = query.year
    ? Number.parseInt(query.year, 10)
    : undefined;

  // If the season asked for does not exist for this player, keep the format
  // and show their most recent year in it rather than an empty ledger.
  const inFormat = seasons.filter((s) => s.format === format);
  const year =
    requestedYear && inFormat.some((s) => s.year === requestedYear)
      ? requestedYear
      : (inFormat[0]?.year ??
        fallback?.year ??
        new Date().getUTCFullYear());

  const opponent: Opponent = query.opponent === "league" ? "league" : "all";

  const [ledger, league] = await Promise.all([
    getPlayerLedger(player.playerId, year, format),
    getLeagueTable(year, format),
  ]);
  const standing = league.find((r) => r.playerId === player.playerId);

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5">
        <section className="border-b border-border py-10">
          <p className="label flex items-center gap-2">
            <Flag code={player.federation} />
            <span>
              FIDE {player.fideId}
              {player.birthYear ? ` · b. ${player.birthYear}` : ""}
            </span>
          </p>
          <h1 className="display mt-3 flex items-baseline gap-3 text-3xl md:text-5xl">
            {player.title && (
              <span className="num text-base text-key">{player.title}</span>
            )}
            {player.name}
          </h1>

          <div className="mt-6">
            <PlayerSeasons
              fideId={player.fideId}
              seasons={seasons}
              activeYear={year}
              activeFormat={format}
            />
          </div>

          <dl className="mt-7 grid grid-cols-3 gap-6 sm:grid-cols-6">
            {player.ratings.map((r) => (
              <div key={r.format}>
                <dt className="label">{r.format}</dt>
                <dd className="num mt-1 text-sm">{r.rating}</dd>
              </div>
            ))}
            {standing && (
              <>
                <div>
                  <dt className="label">League {year}</dt>
                  <dd className="num mt-1 text-sm">#{standing.rank}</dd>
                </div>
                <div>
                  <dt className="label">Points</dt>
                  <dd className="num mt-1 text-sm">
                    {standing.points.toFixed(1)}
                  </dd>
                </div>
                <div>
                  <dt className="label">Games</dt>
                  <dd className="num mt-1 text-sm">{standing.games}</dd>
                </div>
              </>
            )}
          </dl>
        </section>

        <section className="py-10">
          <h2 className="display text-xl">
            {year} ledger
            <span className="label ml-3">{format}</span>
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Every scoring game, and the expectation it was measured against.
          </p>

          <div className="mt-4">
            <OpponentToggle opponent={opponent} />
          </div>

          <LedgerTable
            key={opponent}
            opponent={opponent}
            rows={ledger}
            year={year}
            format={format}
            ratedGames={standing?.games ?? 0}
          />
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
