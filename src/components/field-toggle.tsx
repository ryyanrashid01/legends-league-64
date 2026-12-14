"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Which opponents the league counts.
 *
 *   all    every rated game, scored from the FIDE rating lists
 *   elite  only games between two members, scored from the ledger
 *
 * The second is a different question — who is beating the other 2700s rather
 * than who gained the most — and it has to come from games, because FIDE
 * publishes a change per period and not a breakdown by opponent.
 *
 * Lives in the URL for the same reason the tabs do: a view worth having is a
 * view worth linking to.
 */
export function FieldToggle({ field }: { field: "all" | "elite" }) {
  const pathname = usePathname();
  const params = useSearchParams();

  const hrefFor = (value: "all" | "elite") => {
    const next = new URLSearchParams(params.toString());
    if (value === "all") next.delete("field");
    else next.set("field", value);
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const options: { value: "all" | "elite"; label: string; hint: string }[] = [
    {
      value: "all",
      label: "All opponents",
      hint: "Every rated game of the season, from the FIDE rating lists. Complete.",
    },
    {
      value: "elite",
      label: "2700+ only",
      hint: "Only games between two league members, from the games we hold. Who is beating the rest of the field.",
    },
  ];

  return (
    <div role="group" aria-label="Which opponents to count" className="flex">
      {options.map((option) => {
        const selected = option.value === field;
        return (
          <Link
            key={option.value}
            href={hrefFor(option.value)}
            scroll={false}
            aria-current={selected ? "true" : undefined}
            title={option.hint}
            className={`label border px-2.5 py-1 transition-colors ${
              selected
                ? "border-key bg-key text-key-foreground"
                : "border-border text-muted-foreground hover:border-key hover:text-key"
            }`}
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}
