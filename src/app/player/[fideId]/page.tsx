import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag } from "@/components/flag";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PlayerSeasons } from "@/components/player-seasons";
import {
  getLeagueTable,
  getPlayer,
  getPlayerLedger,
  getPlayerSeasons,
  type Format,
} from "@/lib/queries";

function signed(n: number): string {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}`;
}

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
  searchParams: Promise<{ year?: string; format?: string }>;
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
          <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted-foreground">
            Every scoring game, with the expectation it was measured against. The
            league total is the sum of this column and nothing else — any figure
            on the site traces back to one row here.
          </p>

          {ledger.length === 0 ? (
            <p className="mt-5 border border-border p-6 text-sm text-muted-foreground">
              No scoring games in this season.{" "}
              <Link href="/" className="underline underline-offset-2">
                Back to the table
              </Link>
              .
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-y border-border">
                    <th scope="col" className="label py-2.5 text-left font-normal">
                      Date
                    </th>
                    <th scope="col" className="label py-2.5 text-left font-normal">
                      Opponent
                    </th>
                    <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal sm:table-cell">
                      Rating
                    </th>
                    <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
                      Score
                    </th>
                    <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
                      Expected
                    </th>
                    <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
                      Points
                    </th>
                    <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal md:table-cell">
                      Running
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr
                      key={entry.gameId}
                      className="border-b border-border/60 hover:bg-muted/60"
                    >
                      <td className="num py-2 text-[11px] text-muted-foreground">
                        {entry.playedOn}
                      </td>
                      <td className="py-2">
                        {entry.opponentFideId ? (
                          <Link
                            // Clicking an opponent keeps you in the same season.
                            href={`/player/${entry.opponentFideId}?year=${year}&format=${format}`}
                            className="hover:text-key"
                          >
                            {entry.opponentName}
                          </Link>
                        ) : (
                          (entry.opponentName ?? "—")
                        )}
                        {entry.event && (
                          <span className="ml-2 text-[10px] text-faint">
                            {entry.event}
                          </span>
                        )}
                      </td>
                      <td className="num hidden py-2 pl-4 text-right text-xs text-muted-foreground sm:table-cell">
                        {entry.opponentRating}
                      </td>
                      <td
                        className="num py-2 pl-4 text-right text-xs"
                        style={{
                          color:
                            entry.score === 1
                              ? "var(--win)"
                              : entry.score === 0
                                ? "var(--loss)"
                                : "var(--draw)",
                        }}
                      >
                        {entry.score === 0.5 ? "½" : entry.score}
                      </td>
                      <td className="num py-2 pl-4 text-right text-xs text-muted-foreground">
                        {entry.expected.toFixed(2)}
                      </td>
                      <td
                        className="num py-2 pl-4 text-right text-xs"
                        style={{
                          color:
                            entry.points >= 0 ? "var(--win)" : "var(--loss)",
                        }}
                      >
                        {signed(entry.points)}
                      </td>
                      <td className="num hidden py-2 pl-4 text-right text-xs md:table-cell">
                        {(2700 + entry.runningTotal).toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
