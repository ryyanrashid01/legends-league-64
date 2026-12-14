"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

interface Tab {
  id: string;
  label: string;
  /** Short figure shown beside the label, e.g. "26" members. */
  meta?: string;
  /** What that figure means, on hover. */
  metaHint?: string;
  explain: string;
  explainLabel: string;
  table: ReactNode;
}

/**
 * The two tables share the top of the page rather than stacking.
 *
 * Both are rendered on the server and handed in as children, so switching is
 * instant and costs no second query — the cheaper-looking alternative, a URL
 * parameter, would re-run both queries on every click.
 */
export function TableTabs({ tabs }: { tabs: Tab[] }) {
  // The open tab lives in the URL rather than in component state, so a link to
  // the performance table is a link to the performance table. State would make
  // it unshareable and invisible to anything that renders the page.
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get("view") ?? tabs[0]?.id;
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  if (!current) return null;

  const hrefFor = (id: string) => {
    const next = new URLSearchParams(params.toString());
    if (id === tabs[0].id) next.delete("view");
    else next.set("view", id);
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border">
        <div role="tablist" aria-label="Table" className="flex items-end">
          {tabs.map((tab) => {
            const selected = tab.id === current.id;
            return (
              <Link
                key={tab.id}
                href={hrefFor(tab.id)}
                scroll={false}
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                className={`display -mb-px flex items-baseline gap-2 border-b-2 px-1 pb-2.5 pr-5 text-2xl transition-colors ${
                  selected
                    ? "border-key text-foreground"
                    : "border-transparent text-faint hover:text-muted-foreground"
                }`}
              >
                {tab.label}
                {tab.meta && (
                  <span
                    className="num text-xs font-normal text-muted-foreground"
                    title={tab.metaHint}
                  >
                    {tab.meta}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <Link
          href={current.explain}
          aria-label={current.explainLabel}
          title={current.explainLabel}
          className="mb-3 flex items-center gap-1.5 text-faint transition-colors hover:text-key"
        >
          <Info className="size-3.5" />
          <span className="label">Method</span>
        </Link>
      </div>

      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={tab.id !== current.id}
          className="mt-4"
        >
          {tab.table}
        </div>
      ))}
    </section>
  );
}
