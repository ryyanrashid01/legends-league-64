import { connection } from "next/server";
import { notFound } from "next/navigation";
import { SeasonView } from "@/components/season-view";
import { isFormat } from "@/lib/queries";
import type { Metadata } from "next";

const TITLE = (format: string, year: string) =>
  `${format[0].toUpperCase()}${format.slice(1)} ${year} · Legends League 64`;

/** The tab should say which table is open, not just the site's name. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ format: string; year: string }>;
}): Promise<Metadata> {
  const { format, year } = await params;
  if (!isFormat(format)) return { title: "Legends League 64" };
  return {
    title: TITLE(format, year),
    description: `The ${format} Legends League and performance table for ${year}.`,
  };
}

/**
 * Every figure on this page comes from Postgres, so the route blocks on its
 * query rather than prerendering a shell. Streaming the tables into Suspense
 * boundaries would be better once there is a loading state worth showing.
 */
export const instant = false;

export default async function SeasonPage({
  params,
  searchParams,
}: {
  params: Promise<{ format: string; year: string }>;
  searchParams: Promise<{ opponent?: string }>;
}) {
  await connection();
  const { format, year: rawYear } = await params;
  if (!isFormat(format)) notFound();
  const year = Number.parseInt(rawYear, 10);
  if (!Number.isFinite(year)) notFound();

  const { opponent } = await searchParams;
  return (
    <SeasonView
      format={format}
      year={year}
      opponent={opponent === "league" ? "league" : "all"}
    />
  );
}
