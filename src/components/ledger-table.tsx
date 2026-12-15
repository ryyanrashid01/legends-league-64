"use client";

import { CircleSlash } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LedgerEntry } from "@/lib/queries";
import type { Opponent } from "./opponent-toggle";

function signed(n: number): string {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}`;
}

/** Rows revealed at a time as the reader scrolls. */
const PAGE = 25;

/**
 * A player's scoring games, newest first.
 *
 * Every row is already on the page — the longest ledger in the database is 144
 * games and the average is 29, so paging it over the network would be
 * ceremony. What this does is reveal them as the reader scrolls, which keeps
 * the first paint light without ever asking someone to remember which page a
 * game was on.
 *
 * Newest first because the running total then reads downward from where the
 * player actually stands, rather than making you scroll to the bottom to find
 * out.
 *
 * Mount this with a key tied to the opponent filter. Switching filters should
 * start the reader at the top of the new list, and remounting is a cleaner way
 * to get that than resetting state from an effect.
 */
export function LedgerTable({
  rows,
  year,
  format,
  ratedGames,
  opponent = "all",
}: {
  rows: LedgerEntry[];
  year: number;
  format: string;
  /** Narrow the ledger to games against other league members. */
  opponent?: Opponent;
  /**
   * FIDE's own count of rated games this season. The ledger is built from
   * broadcast relays and will usually hold fewer, so the two are shown
   * together rather than letting the difference look like a fault.
   */
  ratedGames: number;
}) {
  const filtered =
    opponent === "league" ? rows.filter((r) => r.opponentIsMember) : rows;

  const [shown, setShown] = useState(Math.min(PAGE, filtered.length));
  const sentinel = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || shown >= filtered.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown((n) => Math.min(n + PAGE, filtered.length));
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shown, filtered.length]);


  if (filtered.length === 0) {
    return (
      <div className="mt-5 border border-border p-6 text-sm text-muted-foreground">
        {opponent === "league" ? (
          <p className="max-w-xl leading-relaxed">
            No games against other league members recorded in this season.
          </p>
        ) : ratedGames > 0 ? (
          <p className="max-w-xl leading-relaxed">
            FIDE counted{" "}
            <span className="num text-foreground">{ratedGames}</span> rated{" "}
            {ratedGames === 1 ? "game" : "games"} for this player in this
            season, and the standings include all of them. We hold a
            game-by-game record of none: those come from broadcast relays, and
            not every rated event is relayed. The points are right; the detail
            is missing.
          </p>
        ) : (
          <p>No rated games in this season.</p>
        )}
        <Link
          href="/"
          className="mt-3 inline-block underline underline-offset-2 hover:text-key"
        >
          Back to the table
        </Link>
      </div>
    );
  }

  const visible = filtered.slice(0, shown);

  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Every scoring game of the season, most recent first, with the
          expectation each was measured against.
        </caption>
        <thead>
          <tr className="border-y border-border">
            <th scope="col" className="label py-2.5 text-left font-normal">
              Date
            </th>
            <th scope="col" className="label py-2.5 text-left font-normal">
              Opponent
            </th>
            <th
              scope="col"
              className="label hidden py-2.5 pl-4 text-right font-normal sm:table-cell"
            >
              Rating
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              Score
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              Expected
            </th>
            <th scope="col" className="label py-2.5 pl-4 text-right font-normal">
              Points
            </th>
            <th
              scope="col"
              className="label hidden py-2.5 pl-4 text-right font-normal md:table-cell"
            >
              Running
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map((entry) => (
            <tr
              key={entry.gameId}
              className="border-b border-border/60 hover:bg-muted/60"
            >
              <td className="num py-2 text-[11px] text-muted-foreground">
                {entry.playedOn}
              </td>
              <td className="py-2">
                {entry.opponentFideId ? (
                  <Link
                    href={`/player/${entry.opponentFideId}?year=${year}&format=${format}`}
                    className="hover:text-key"
                  >
                    {entry.opponentName}
                  </Link>
                ) : (
                  (entry.opponentName ?? "—")
                )}
                {entry.event && (
                  <span className="ml-2 text-[10px] text-faint">
                    {entry.event}
                  </span>
                )}
              </td>
              <td className="num hidden py-2 pl-4 text-right text-xs text-muted-foreground sm:table-cell">
                {entry.opponentRating}
              </td>
              <td
                className="num py-2 pl-4 text-right text-xs"
                style={{
                  color:
                    entry.score === 1
                      ? "var(--win)"
                      : entry.score === 0
                        ? "var(--loss)"
                        : "var(--draw)",
                }}
              >
                {entry.score === 0.5 ? "½" : entry.score}
              </td>
              <td className="num py-2 pl-4 text-right text-xs text-muted-foreground">
                {entry.expected.toFixed(2)}
              </td>
              <td
                className="num py-2 pl-4 text-right text-xs"
                style={{
                  color: entry.unplayed
                    ? "var(--faint)"
                    : entry.points >= 0
                      ? "var(--win)"
                      : "var(--loss)",
                }}
                // The whole cell carries the note, not just the icon: a
                // twelve-pixel hover target is a note nobody finds.
                title={
                  entry.unplayed
                    ? "Forfeit — no moves were played. FIDE does not rate a game nobody turned up to, so it moves no points either way. The expectation is shown for context."
                    : undefined
                }
              >
                <span className="inline-flex items-center justify-end gap-1">
                  {entry.unplayed && (
                    <CircleSlash className="size-3 text-faint" aria-hidden="true" />
                  )}
                  {signed(entry.points)}
                  {entry.unplayed && <span className="sr-only">forfeit</span>}
                </span>
              </td>
              <td className="num hidden py-2 pl-4 text-right text-xs md:table-cell">
                {(2700 + entry.runningTotal).toFixed(1)}
              </td>
            </tr>
          ))}
          {shown < filtered.length && (
            <tr ref={sentinel}>
              <td colSpan={7} className="py-4 text-center">
                <span className="label text-[10px]">
                  loading {filtered.length - shown} more…
                </span>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <p className="mt-3 text-[11px] text-muted-foreground">
        Showing <span className="num">{visible.length}</span> of{" "}
        <span className="num">{filtered.length}</span>{" "}
        {opponent === "league"
          ? "games against other members"
          : "games we hold a record of"}
        .{" "}
        <span className="num">
          {signed(filtered.reduce((sum, r) => sum + r.points, 0))}
        </span>{" "}
        points across them.
        {opponent === "all" && ratedGames > rows.length && (
          <>
            {" "}
            FIDE counted{" "}
            <span className="num">{ratedGames}</span> rated games this season —
            the standings include all of them, but only relayed events have a
            game-by-game record.
          </>
        )}
      </p>
    </div>
  );
}
