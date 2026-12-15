"use client";

import Link from "next/link";
import { ColumnHead } from "./column-head";
import { Flag } from "./flag";
import { FormGuide } from "./form-guide";
import { Movement } from "./movement";
import { StatusMark } from "./status-mark";
import { useSort } from "./sortable";
import type { LeagueRow } from "@/lib/queries";

function signed(n: number): string {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
}

const ACCESSORS = {
  rank: (r: LeagueRow) => r.rank,
  name: (r: LeagueRow) => r.name,
  points: (r: LeagueRow) => r.points,
  games: (r: LeagueRow) => r.games,
  perGame: (r: LeagueRow) => r.pointsPerGame,
  recent: (r: LeagueRow) => r.recentChange,
  wins: (r: LeagueRow) => r.wins,
  since: (r: LeagueRow) => r.joinedOn,
} as const;

type Key = keyof typeof ACCESSORS;

export function LeagueTable({
  rows,
  titleMinGames,
  format,
  year,
  showMomentum = true,
}: {
  rows: LeagueRow[];
  titleMinGames: number;
  /**
   * Momentum comes from the rating lists, which have no notion of who the
   * opponent was — so it is meaningless in the members-only view and the
   * column is dropped rather than printed as a row of dashes.
   */
  showMomentum?: boolean;
  /** Carried into each player link so the profile opens on this season. */
  format: string;
  year: number;
}) {
  // Points descending is the table's own ranking; the arrow says so rather
  // than leaving the reader to infer it.
  const { sorted, sort, toggle } = useSort<LeagueRow, Key>(rows, ACCESSORS, {
    key: "points",
    direction: "desc",
  });

  if (rows.length === 0) {
    return (
      <p className="border border-border p-6 text-sm text-muted-foreground">
        No games recorded for this season yet.
      </p>
    );
  }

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

  return (
    <div className="overflow-x-auto">
      <table className="marked-table w-full border-collapse text-sm">
        <caption className="sr-only">
          Legends League standings, sorted by {sort.key}. Points are 2700 plus
          the sum of k × (score − expected) over every scoring game, where the
          expectation comes from the player&rsquo;s own real rating.
        </caption>
        <thead>
          <tr className="border-y border-border">
            {head("rank", "#", { className: "pr-2", preferred: "asc" })}
            {head("name", "Player", { preferred: "asc" })}
            {head("points", "Points", {
              align: "right",
              hint: "2700 plus every point earned this season.",
            })}
            {head("points", "Net", {
              align: "right",
              className: "pl-4",
              hint: "Points gained or lost against expectation, this season.",
            })}
            {head("games", "GP", {
              align: "right",
              className: "pl-4",
              hint: "Games played this season, from the day the player joined the league. Games before that do not count.",
            })}
            {head("wins", "W–D–L", {
              align: "right",
              className: "hidden pl-4 sm:table-cell",
              hint: "Wins, draws and losses in this season's scoring games. Sorts by wins.",
            })}
            {showMomentum &&
              head("recent", "Last mo.", {
                align: "right",
                className: "pl-4",
                hint: "Rating change over the most recent published FIDE period — recent momentum, separate from the season total. Complete for every player, because it comes from the rating lists rather than from the games we happen to hold.",
              })}
            {head("perGame", "/Game", {
              align: "right",
              className: "hidden pl-4 md:table-cell",
              hint: "Net points divided by games played — the rate behind the total.",
            })}
            <ColumnHead
              className="hidden pl-4 lg:table-cell"
              hint="The last five games of this season only, oldest on the left. It does not run past the season you are looking at."
            >
              Form
            </ColumnHead>
            {head("since", "Since", {
              align: "right",
              className: "hidden pl-4 lg:table-cell",
              preferred: "asc",
              hint: "The date this player joined the league — the first game in which they appear rated at or above the threshold.",
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const net = row.points - 2700;
            return (
              <tr key={row.playerId} className="row-mark border-b border-border/60">
                <td className="num py-2.5 pr-2 text-xs text-muted-foreground">
                  <span
                    className={`flex items-center gap-1.5 ${
                      row.rank <= 3 && row.titleEligible ? "rank-lead" : ""
                    }`}
                  >
                    {row.rank}
                    <Movement rank={row.rank} previousRank={row.previousRank} />
                  </span>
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
                    {!row.titleEligible && row.status !== "dormant" && (
                      <StatusMark
                        status="provisional"
                        detail={`${titleMinGames} games are needed for the title race.`}
                      />
                    )}
                    {row.status === "dormant" && <StatusMark status="dormant" />}
                  </Link>
                </td>
                <td className="num py-2.5 text-right font-semibold">
                  <span className="inline-flex items-baseline gap-1.5">
                    {row.points.toFixed(1)}
                    {row.liveGames > 0 && (
                      <span
                        className="label border border-key/40 px-1 py-px text-[8px] leading-none text-key"
                        title={`${signed(row.livePoints)} of this total comes from ${row.liveGames} game${row.liveGames === 1 ? "" : "s"} FIDE has not published a list for yet. The rest is settled.`}
                      >
                        prov.
                      </span>
                    )}
                  </span>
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
                {showMomentum && (
                <td
                  className="num py-2.5 pl-4 text-right text-xs"
                  style={{
                    color:
                      row.recentChange > 0
                        ? "var(--win)"
                        : row.recentChange < 0
                          ? "var(--loss)"
                          : "var(--faint)",
                  }}
                  title={
                    row.recentGames > 0
                      ? `${row.recentGames} rated game${row.recentGames === 1 ? "" : "s"} in the last published period`
                      : "No rated games in the last published period"
                  }
                >
                  {row.recentChange === 0 ? "—" : signed(row.recentChange)}
                </td>
                )}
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

      {/*
        A marker nobody can read is not a marker. The tooltip explains the
        detail; this says what the thing is at a glance.
      */}
      {rows.some((r) => r.liveGames > 0) && (
        <p className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="label border border-key/40 px-1 py-px text-[8px] leading-none text-key">
            prov.
          </span>
          Part of this total is provisional: it comes from games FIDE has not
          published a rating list for yet. Hover for the breakdown.
        </p>
      )}
    </div>
  );
}
