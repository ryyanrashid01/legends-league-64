import { connection } from "next/server";
import { notFound } from "next/navigation";
import { SeasonView } from "@/components/season-view";
import { isFormat } from "@/lib/queries";

/**
 * Every figure on this page comes from Postgres, so the route blocks on its
 * query rather than prerendering a shell. Streaming the tables into Suspense
 * boundaries would be better once there is a loading state worth showing.
 */
export const instant = false;

export default async function SeasonPage({
  params,
}: {
  params: Promise<{ format: string; year: string }>;
}) {
  await connection();
  const { format, year: rawYear } = await params;
  if (!isFormat(format)) notFound();
  const year = Number.parseInt(rawYear, 10);
  if (!Number.isFinite(year)) notFound();

  return <SeasonView format={format} year={year} />;
}
