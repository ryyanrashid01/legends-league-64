"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string> {
  key: K;
  direction: SortDirection;
}

/**
 * Click-to-sort over a list already in memory.
 *
 * Both tables are a few dozen rows, so sorting happens in the browser rather
 * than through the server. The default sort is passed in and shown with an
 * arrow, because a table whose order nobody can explain reads as broken — the
 * performance table ranks on the lower bound of the interval, not on the
 * headline rating, and that is invisible until the arrow says so.
 */
export function useSort<T, K extends string>(
  rows: readonly T[],
  accessors: Record<K, (row: T) => number | string | null>,
  initial: SortState<K>,
) {
  const [sort, setSort] = useState<SortState<K>>(initial);

  const sorted = useMemo(() => {
    const get = accessors[sort.key];
    const factor = sort.direction === "asc" ? 1 : -1;

    return [...rows].sort((a, b) => {
      const left = get(a);
      const right = get(b);

      // Missing values always sit at the bottom, whichever way the column runs.
      if (left === null && right === null) return 0;
      if (left === null) return 1;
      if (right === null) return -1;

      if (typeof left === "string" || typeof right === "string") {
        return String(left).localeCompare(String(right)) * factor;
      }
      return (left - right) * factor;
    });
  }, [rows, sort, accessors]);

  /** Clicking a new column starts on the order that column is usually read in. */
  const toggle = (key: K, preferred: SortDirection = "desc") =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: preferred },
    );

  return { sorted, sort, toggle };
}

export function SortArrow({
  active,
  direction,
}: {
  active: boolean;
  direction: SortDirection;
}) {
  if (!active) {
    return (
      <ChevronsUpDown className="size-3 opacity-0 transition-opacity group-hover/th:opacity-50" />
    );
  }
  return direction === "asc" ? (
    <ArrowUp className="size-3 text-key" />
  ) : (
    <ArrowDown className="size-3 text-key" />
  );
}
