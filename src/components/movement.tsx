import { Minus, TrendingDown, TrendingUp } from "lucide-react";

/** Rank movement since the last recompute. */
export function Movement({
  rank,
  previousRank,
}: {
  rank: number;
  previousRank: number | null;
}) {
  if (previousRank == null || previousRank === rank) {
    return (
      <span className="text-faint" title="No change">
        <Minus className="size-3" aria-label="No change" />
      </span>
    );
  }
  const up = previousRank > rank;
  const Icon = up ? TrendingUp : TrendingDown;
  const places = Math.abs(previousRank - rank);
  return (
    <span style={{ color: up ? "var(--win)" : "var(--loss)" }}>
      <Icon
        className="size-3"
        aria-label={`${up ? "Up" : "Down"} ${places} place${places === 1 ? "" : "s"}`}
      />
    </span>
  );
}
