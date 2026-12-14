"use client";

import { SortArrow, type SortDirection } from "./sortable";

/**
 * A column heading that can explain itself and can be sorted by.
 *
 * The explanations used to sit in a paragraph above the table; a short note on
 * the column it describes is both closer to the question and less to read.
 * The dotted underline is what signals a tooltip exists — one nobody knows
 * about is not documentation.
 */
export function ColumnHead({
  children,
  hint,
  align = "left",
  className = "",
  sortKey,
  activeKey,
  direction,
  onSort,
  preferred = "desc",
}: {
  children: React.ReactNode;
  hint?: string;
  align?: "left" | "right";
  className?: string;
  /** Omit to make the column unsortable. */
  sortKey?: string;
  activeKey?: string;
  direction?: SortDirection;
  onSort?: (key: string, preferred: SortDirection) => void;
  /** Which way this column runs when first clicked. */
  preferred?: SortDirection;
}) {
  const label = hint ? (
    <span className="underline decoration-dotted decoration-from-font underline-offset-4">
      {children}
    </span>
  ) : (
    children
  );

  const base = `label py-2.5 font-normal ${align === "right" ? "text-right" : "text-left"} ${className}`;

  if (!sortKey || !onSort) {
    return (
      <th scope="col" className={base}>
        {hint ? (
          <span title={hint} className="cursor-help">
            {label}
          </span>
        ) : (
          label
        )}
      </th>
    );
  }

  const active = activeKey === sortKey;

  return (
    <th
      scope="col"
      className={base}
      aria-sort={
        active
          ? direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button
        type="button"
        title={hint}
        onClick={() => onSort(sortKey, preferred)}
        className={`group/th inline-flex items-center gap-1 transition-colors hover:text-foreground ${
          align === "right" ? "flex-row-reverse" : ""
        } ${active ? "text-foreground" : ""}`}
      >
        {label}
        <SortArrow active={active} direction={direction ?? "desc"} />
      </button>
    </th>
  );
}
