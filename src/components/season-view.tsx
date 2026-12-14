import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { LeagueTable } from "@/components/league-table";
import { PerformanceTable } from "@/components/performance-table";
import { TableTabs } from "@/components/table-tabs";
import {
  getLeagueTable,
  getPerformanceTable,
  getSeasonParams,
  getSeasons,
  type Format,
} from "@/lib/queries";

/**
 * One season's two tables, and as little else as possible. Shared by `/` and
 * `/[format]/[year]` so the home page renders the newest season outright
 * instead of redirecting to it.
 */
export async function SeasonView({
  format,
  year,
}: {
  format: Format;
  year: number;
}) {
  const [league, performance, seasons, params] = await Promise.all([
    getLeagueTable(year, format),
    getPerformanceTable(year, format),
    getSeasons(),
    getSeasonParams(year, format),
  ]);
  const minGames = params?.performanceMinGames ?? 15;

  const years = [
    ...new Set(seasons.filter((s) => s.format === format).map((s) => s.year)),
  ].sort((a, b) => b - a);

  const ranked = performance.filter((r) => r.qualified).length;

  return (
    <>
      <SiteHeader format={format} year={year} years={years} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-7">
        <TableTabs
          tabs={[
            {
              id: "league",
              label: "Legends League",
              meta: String(league.length),
              metaHint: `${league.length} players have reached ${params?.entryThreshold ?? 2700} at some point this season.`,
              explain: "/method#league",
              explainLabel: "How the Legends League is scored",
              table: <LeagueTable rows={league} />,
            },
            {
              id: "performance",
              label: "Performance",
              meta: `${ranked}/${performance.length}`,
              metaHint: `${ranked} of ${performance.length} players have the ${minGames} games needed for a rank. The rest are still measured and shown.`,
              explain: "/method#performance",
              explainLabel: "How performance ratings are fitted and ranked",
              table: <PerformanceTable rows={performance} minGames={minGames} />,
            },
          ]}
        />
      </main>

      <SiteFooter />
    </>
  );
}
