import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { LeagueTable } from "@/components/league-table";
import { PerformanceTable } from "@/components/performance-table";
import { TableTabs } from "@/components/table-tabs";
import { OpponentToggle, type Opponent } from "@/components/opponent-toggle";
import {
  getEliteTable,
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
  opponent = "all",
}: {
  format: Format;
  year: number;
  /** Which opponents the league counts. See OpponentToggle. */
  opponent?: Opponent;
}) {
  const [allOpponents, elite, performance, seasons, params] = await Promise.all([
    getLeagueTable(year, format),
    getEliteTable(year, format),
    getPerformanceTable(year, format),
    getSeasons(),
    getSeasonParams(year, format),
  ]);
  const league = opponent === "league" ? elite : allOpponents;
  const minGames = params?.performanceMinGames ?? 15;
  const titleMinGames = opponent === "league" ? 8 : (params?.titleMinGames ?? 15);
  const inRace = league.filter(
    (r) => r.titleEligible && r.status === "active",
  ).length;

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
              meta: `${inRace}/${league.length}`,
              metaHint: `${league.length} players have reached ${params?.entryThreshold ?? 2700} this season; ${inRace} have the ${titleMinGames} games needed to be in the running for the title. The rest are still listed with every point they earned.`,
              explain: "/method#league",
              explainLabel: "How the Legends League is scored",
              table: (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <OpponentToggle opponent={opponent} />
                    {opponent === "league" && (
                      <p className="max-w-md text-[11px] leading-relaxed text-muted-foreground">
                        Counting only games between two members, from the games
                        we hold rather than the rating lists. Coverage is
                        strongest here — two 2700s meeting is almost always
                        relayed.
                      </p>
                    )}
                  </div>
                  <LeagueTable
                    rows={league}
                    titleMinGames={titleMinGames}
                    format={format}
                    year={year}
                    showMomentum={opponent !== "league"}
                  />
                </>
              ),
            },
            {
              id: "performance",
              label: "Performance",
              meta: `${ranked}/${performance.length}`,
              metaHint: `${ranked} of ${performance.length} players have the ${minGames} games needed for a rank. The rest are still measured and shown.`,
              explain: "/method#performance",
              explainLabel: "How performance ratings are fitted and ranked",
              table: (
                <PerformanceTable
                  rows={performance}
                  minGames={minGames}
                  format={format}
                  year={year}
                />
              ),
            },
          ]}
        />
      </main>

      <SiteFooter />
    </>
  );
}
