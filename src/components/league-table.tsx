import Link from "next/link";
import { FormGuide } from "./form-guide";
import { Flag } from "./flag";
import { Movement } from "./movement";
import type { LeagueRow } from "@/lib/queries";

function signed(n: number): string {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
}

export function LeagueTable({ rows }: { rows: LeagueRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="border border-border p-6 text-sm text-muted-foreground">
        No games recorded for this season yet.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="marked-table w-full border-collapse text-sm">
        <caption className="sr-only">
          Legends League standings. Points are 2700 plus the sum of k × (score −
          expected) over every scoring game, where the expectation comes from the
          player&rsquo;s own real rating.
        </caption>
        <thead>
          <tr className="border-y border-border">
            <th scope="col" className="label py-2.5 pr-2 text-left font-normal">
              #
            </th>
            <th scope="col" className="label py-2.5 text-left font-normal">
              Player
            </th>
            <th scope="col" className="label py-2.5 text-right font-normal">
              Points
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              Net
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              GP
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal sm:table-cell">
              W–D–L
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal md:table-cell">
              /Game
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-left font-normal lg:table-cell">
              Form
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal lg:table-cell">
              Since
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const net = row.points - 2700;
            return (
              <tr
                key={row.playerId}
                className={`row-mark border-b border-border/60 ${
                  row.status === "dormant" ? "dimmed" : ""
                }`}
              >
                <td className="num py-2.5 pr-2 text-xs text-muted-foreground">
                  <span className={`flex items-center gap-1.5 ${row.rank <= 3 && row.status === "active" ? "rank-lead" : ""}`}>
                    {row.rank}
                    <Movement rank={row.rank} previousRank={row.previousRank} />
                  </span>
                </td>
                <td className="py-2.5">
                  <Link
                    href={`/player/${row.fideId}`}
                    className="group flex items-baseline gap-2"
                  >
                    {row.title && (
                      <span className="num text-[10px] text-key">{row.title}</span>
                    )}
                    <span className="font-medium group-hover:text-key">
                      {row.name}
                    </span>
                    <Flag code={row.federation} />
                    {row.status === "dormant" && (
                      <span
                        className="label text-[9px]"
                        title="Dropped below 2700 during the season. Keeps every point earned."
                      >
                        dormant
                      </span>
                    )}
                  </Link>
                </td>
                <td className="num py-2.5 text-right font-semibold">
                  {row.points.toFixed(1)}
                </td>
                <td
                  className="num py-2.5 pl-4 text-right text-xs"
                  style={{ color: net >= 0 ? "var(--win)" : "var(--loss)" }}
                >
                  {signed(net)}
                </td>
                <td className="num py-2.5 pl-4 text-right text-xs text-muted-foreground">
                  {row.games}
                </td>
                <td className="num hidden py-2.5 pl-4 text-right text-xs text-muted-foreground sm:table-cell">
                  {row.wins}–{row.draws}–{row.losses}
                </td>
                <td className="num hidden py-2.5 pl-4 text-right text-xs text-muted-foreground md:table-cell">
                  {signed(row.pointsPerGame)}
                </td>
                <td className="hidden py-2.5 pl-4 lg:table-cell">
                  <FormGuide form={row.form} />
                </td>
                <td className="num hidden py-2.5 pl-4 text-right text-[10px] text-faint lg:table-cell">
                  {row.joinedOn}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
