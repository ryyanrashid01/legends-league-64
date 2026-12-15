import { connection } from "next/server";
import { SeasonView } from "@/components/season-view";
import { getSeasons } from "@/lib/queries";
import type { Metadata } from "next";

async function latestSeason() {
  const seasons = await getSeasons();
  return seasons.find((s) => s.format === "classical") ?? seasons[0] ?? null;
}

export async function generateMetadata(): Promise<Metadata> {
  const latest = await latestSeason();
  if (!latest) return { title: "Legends League 64" };
  const format =
    latest.format[0].toUpperCase() + latest.format.slice(1);
  return { title: `${format} ${latest.year} · Legends League 64` };
}

/**
 * The newest season that actually has a table, rendered in place. See
 * SeasonView for why this does not redirect.
 */
export const instant = false;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ opponent?: string }>;
}) {
  await connection();
  const { opponent } = await searchParams;
  const latest = await latestSeason();

  return (
    <SeasonView
      format={latest?.format ?? "classical"}
      year={latest?.year ?? new Date().getUTCFullYear()}
      opponent={opponent === "league" ? "league" : "all"}
    />
  );
}
