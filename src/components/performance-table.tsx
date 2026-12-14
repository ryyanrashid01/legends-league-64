import Link from "next/link";
import { Flag } from "./flag";
import type { PerformanceRow } from "@/lib/queries";

/**
 * The interval is the point of this table, so it is drawn rather than written:
 * a bar from the lower to the upper bound with a tick at the estimate. Ten
 * dazzling games make a wide bar, sixty solid ones a narrow one, and the table
 * sorts on the bar's left edge — which is why a short hot streak sits below a
 * long strong season without any threshold doing the work.
 */
function Interval({
  lower,
  upper,
  rating,
  min,
  max,
}: {
  lower: number;
  upper: number;
  rating: number;
  min: number;
  max: number;
}) {
  const span = max - min || 1;
  const pct = (v: number) => ((v - min) / span) * 100;
  const left = Math.max(0, pct(lower));
  const right = Math.min(100, pct(upper));

  return (
    <span
      className="relative block h-3 w-full bg-muted"
      role="img"
      aria-label={`Estimate ${Math.round(rating)}, interval ${Math.round(lower)} to ${Math.round(upper)}`}
    >
      <span
        className="absolute top-1/2 h-[3px] -translate-y-1/2 bg-board-dark"
        style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%` }}
      />
      <span
        className="absolute top-0 h-full w-[2px] bg-key"
        style={{ left: `${Math.min(Math.max(pct(rating), 0), 100)}%` }}
      />
    </span>
  );
}

export function PerformanceTable({ rows }: { rows: PerformanceRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="border border-border p-6 text-sm text-muted-foreground">
        No performance ratings for this season yet.
      </p>
    );
  }

  const qualified = rows.filter((r) => r.qualified);
  const scale = qualified.length > 0 ? qualified : rows;
  const min = Math.min(...scale.map((r) => r.ratingLower));
  const max = Math.max(...scale.map((r) => r.ratingUpper));

  return (
    <div className="overflow-x-auto">
      <table className="marked-table w-full border-collapse text-sm">
        <caption className="sr-only">
          Performance ratings, fitted by maximum likelihood with a shrinkage
          prior and ranked on the lower bound of the 95% interval.
        </caption>
        <thead>
          <tr className="border-y border-border">
            <th scope="col" className="label py-2.5 pr-2 text-left font-normal">
              #
            </th>
            <th scope="col" className="label py-2.5 text-left font-normal">
              Player
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              Perf
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal sm:table-cell">
              Lower
            </th>
            <th scope="col" className="label hidden w-48 py-2.5 pl-4 text-left font-normal md:table-cell">
              95% interval
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              GP
            </th>
            <th scope="col" className="label hidden py-2.5 pl-4 text-right font-normal lg:table-cell">
              Opp avg
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.playerId}
              className={`row-mark border-b border-border/60 ${
                row.qualified ? "" : "dimmed"
              }`}
            >
              <td className="num py-2.5 pr-2 text-xs text-muted-foreground">
                {row.rank ?? "—"}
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
                  {!row.qualified && (
                    <span
                      className="label text-[9px]"
                      title="Below the minimum games for a rank. Still measured, still shown."
                    >
                      unranked
                    </span>
                  )}
                </Link>
              </td>
              <td className="num py-2.5 pl-4 text-right font-semibold">
                {Math.round(row.rating)}
              </td>
              <td className="num hidden py-2.5 pl-4 text-right text-xs text-muted-foreground sm:table-cell">
                {Math.round(row.ratingLower)}
              </td>
              <td className="hidden py-2.5 pl-4 md:table-cell">
                <Interval
                  lower={row.ratingLower}
                  upper={row.ratingUpper}
                  rating={row.rating}
                  min={min}
                  max={max}
                />
              </td>
              <td className="num py-2.5 pl-4 text-right text-xs text-muted-foreground">
                {row.games}
              </td>
              <td className="num hidden py-2.5 pl-4 text-right text-xs text-muted-foreground lg:table-cell">
                {Math.round(row.opponentAverage)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
