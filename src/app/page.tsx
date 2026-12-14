import { connection } from "next/server";
import { SeasonView } from "@/components/season-view";
import { getSeasons } from "@/lib/queries";

/**
 * The newest season that actually has a table, rendered in place. See
 * SeasonView for why this does not redirect.
 */
export const instant = false;

export default async function Home() {
  await connection();
  const seasons = await getSeasons();
  const latest =
    seasons.find((s) => s.format === "classical") ?? seasons[0] ?? null;

  return (
    <SeasonView
      format={latest?.format ?? "classical"}
      year={latest?.year ?? new Date().getUTCFullYear()}
    />
  );
}
