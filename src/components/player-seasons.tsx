import Link from "next/link";
import type { PlayerSeason } from "@/lib/queries";

/**
 * Which seasons and formats this player has a table row in.
 *
 * The page used to assume classical and the newest year, which silently hid
 * everything else a player had done — a blitz specialist's page looked empty.
 */
export function PlayerSeasons({
  fideId,
  seasons,
  activeYear,
  activeFormat,
}: {
  fideId: string;
  seasons: PlayerSeason[];
  activeYear: number;
  activeFormat: string;
}) {
  if (seasons.length === 0) return null;

  const years = [...new Set(seasons.map((s) => s.year))].sort((a, b) => b - a);

  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
      {years.map((year) => (
        <div key={year} className="flex items-center">
          <span className="label pr-2">{year}</span>
          {seasons
            .filter((s) => s.year === year)
            .map((season) => {
              const selected =
                season.year === activeYear && season.format === activeFormat;
              return (
                <Link
                  key={season.format}
                  href={`/player/${fideId}?year=${season.year}&format=${season.format}`}
                  aria-current={selected ? "page" : undefined}
                  title={`${season.format} ${season.year}: #${season.rank}, ${season.games} games`}
                  className={`label mr-1 border px-2 py-1 transition-colors ${
                    selected
                      ? "border-key bg-key text-key-foreground"
                      : "border-border text-muted-foreground hover:border-key hover:text-key"
                  }`}
                >
                  {season.format.slice(0, 3)}
                  <span className="num ml-1.5 normal-case">#{season.rank}</span>
                </Link>
              );
            })}
        </div>
      ))}
    </div>
  );
}
