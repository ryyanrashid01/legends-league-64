import { Skeleton } from "@/components/ui/skeleton";
import { Mark } from "./mark";

/**
 * Loading states that hold the shape of what is coming.
 *
 * Every page here waits on a database query, so the gap between a click and
 * the first row is real. A skeleton laid out like the table it replaces keeps
 * the page from jumping when the data lands, and tells the reader the shape of
 * what they are waiting for rather than only that they are waiting.
 *
 * The widths vary down the column on purpose: a stack of identical bars reads
 * as a loading graphic, while uneven ones read as text that has not arrived.
 */

/** The header is static apart from the season links, so most of it is real. */
function HeaderShell() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4">
        <span className="flex items-center gap-2.5 text-foreground">
          <Mark className="text-lg" />
          <span className="display text-[0.95rem] tracking-tight">
            LEGENDS LEAGUE<span className="text-key"> 64</span>
          </span>
        </span>
        <div className="ml-auto flex items-center gap-5">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-5 w-24" />
        </div>
        <Skeleton className="size-8" />
      </div>
    </header>
  );
}

function TableSkeleton({ rows = 12 }: { rows?: number }) {
  // Pseudo-random but stable: the same page always renders the same shape.
  const widths = [52, 44, 60, 38, 56, 48, 64, 42, 58, 50, 46, 62];

  return (
    <div className="mt-4">
      <div className="flex items-center gap-4 border-y border-border py-3">
        <Skeleton className="h-3 w-4" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="ml-auto h-3 w-12" />
        <Skeleton className="h-3 w-10" />
        <Skeleton className="hidden h-3 w-10 sm:block" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="flex items-center gap-4 border-b border-border/60 py-3"
        >
          <Skeleton className="h-3 w-4" />
          <Skeleton className="h-3.5" style={{ width: `${widths[i % widths.length]}%` }} />
          <Skeleton className="ml-auto h-3.5 w-14" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="hidden h-3 w-10 sm:block" />
        </div>
      ))}
    </div>
  );
}

export function SeasonSkeleton() {
  return (
    <>
      <HeaderShell />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-7">
        <div className="flex items-end gap-6 border-b border-border pb-2.5">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-7 w-36" />
          <Skeleton className="ml-auto mb-1 h-4 w-20" />
        </div>
        <div className="mt-4 flex gap-1">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-7 w-28" />
        </div>
        <TableSkeleton />
      </main>
    </>
  );
}

export function PlayerSkeleton() {
  return (
    <>
      <HeaderShell />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5">
        <section className="border-b border-border py-10">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="mt-3 h-11 w-80" />
          <div className="mt-6 flex flex-wrap gap-1.5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-6 w-16" />
            ))}
          </div>
          <div className="mt-7 grid grid-cols-3 gap-6 sm:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i}>
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="mt-2 h-4 w-12" />
              </div>
            ))}
          </div>
        </section>
        <section className="py-10">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-2 h-3 w-72" />
          <TableSkeleton rows={10} />
        </section>
      </main>
    </>
  );
}
