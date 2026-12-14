"use client";

import Link from "next/link";
import { useSort } from "./sortable";
import { ColumnHead } from "./column-head";
import { Flag } from "./flag";
import { StatusMark } from "./status-mark";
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
      className="relative block h-3 w-full bg-muted/60"
      role="img"
      aria-label={`Estimate ${Math.round(rating)}, interval ${Math.round(lower)} to ${Math.round(upper)}`}
    >
      <span
        // --faint, not --board-dark: the board tones sit two percent apart
        // from the track in dark mode, which made the bar invisible against it.
        className="absolute top-1/2 h-[4px] -translate-y-1/2 bg-faint"
        style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%` }}
      />
      <span
        className="absolute top-0 h-full w-[2px] bg-key"
        style={{ left: `${Math.min(Math.max(pct(rating), 0), 100)}%` }}
      />
    </span>
  );
}

const ACCESSORS = {
  rank: (r: PerformanceRow) => r.rank,
  name: (r: PerformanceRow) => r.name,
  rating: (r: PerformanceRow) => r.rating,
  lower: (r: PerformanceRow) => r.ratingLower,
  games: (r: PerformanceRow) => r.games,
  opponents: (r: PerformanceRow) => r.opponentAverage,
} as const;

type Key = keyof typeof ACCESSORS;

export function PerformanceTable({
  rows,
  minGames,
  format,
  year,
}: {
  rows: PerformanceRow[];
  minGames: number;
  /** Carried into each player link so the profile opens on this season. */
  format: string;
  year: number;
}) {
  // Ranked on the lower bound, not the headline rating — that is the whole
  // point of the table, and the arrow in the header is what makes it visible.
  const { sorted, sort, toggle } = useSort<PerformanceRow, Key>(rows, ACCESSORS, {
    key: "lower",
    direction: "desc",
  });

  const head = (
    key: Key,
    label: string,
    options: { hint?: string; align?: "left" | "right"; className?: string; preferred?: "asc" | "desc" } = {},
  ) => (
    <ColumnHead
      sortKey={key}
      activeKey={sort.key}
      direction={sort.direction}
      onSort={(k, p) => toggle(k as Key, p)}
      hint={options.hint}
      align={options.align}
      className={options.className}
      preferred={options.preferred}
    >
      {label}
    </ColumnHead>
  );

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
            {head("rank", "#", { className: "pr-2", preferred: "asc" })}
            {head("name", "Player", { preferred: "asc" })}
            {head("rating", "Perf", {
              align: "right",
              className: "pl-4",
              hint: "The rating this player's results imply, fitted against every opponent individually and shrunk toward their own rating. Note the table does NOT rank on this.",
            })}
            {head("lower", "Lower", {
              align: "right",
              className: "hidden pl-4 sm:table-cell",
              hint: "The bottom of the 95% interval, and what the table ranks on by default. A short hot streak has a wide interval, so it sorts below a long strong season even with a higher Perf.",
            })}
            <ColumnHead
              className="hidden w-48 pl-4 md:table-cell"
              hint="How certain the estimate is: a wide bar means few games. The tick is the estimate itself."
            >
              95% interval
            </ColumnHead>
            {head("games", "GP", {
              align: "right",
              className: "pl-4",
              hint: `Games played this season. Below ${minGames}, a player is still measured and shown but not given a rank.`,
            })}
            {head("opponents", "Opp avg", {
              align: "right",
              className: "hidden pl-4 lg:table-cell",
              hint: "Mean rating of the opponents faced.",
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={row.playerId}
              className="row-mark border-b border-border/60"
            >
              <td className="num py-2.5 pr-2 text-xs text-muted-foreground">
                {row.rank ?? "—"}
              </td>
              <td className="py-2.5">
                <Link
                  href={`/player/${row.fideId}?year=${year}&format=${format}`}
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
                    <StatusMark
                      status="provisional"
                      detail={`${minGames} games are needed for a rank.`}
                    />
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
