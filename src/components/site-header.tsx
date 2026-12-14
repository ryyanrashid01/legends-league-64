import Link from "next/link";
import { Mark } from "./mark";
import { ThemeToggle } from "./theme-toggle";
import { FORMATS, type Format } from "@/lib/queries";

export function SiteHeader({
  format,
  year,
  years,
}: {
  format?: Format;
  year?: number;
  years?: number[];
}) {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5 text-foreground">
          <Mark className="text-lg" />
          <span className="display text-[0.95rem] tracking-tight">
            LEGENDS LEAGUE
            <span className="text-key"> 64</span>
          </span>
        </Link>

        {format && year && (
          <nav className="ml-auto flex items-center gap-5">
            <div className="flex items-center">
              {FORMATS.map((f) => (
                <Link
                  key={f}
                  href={`/${f}/${year}`}
                  aria-current={f === format ? "page" : undefined}
                  className={`label px-3 py-1.5 transition-colors ${
                    f === format
                      ? "bg-foreground text-background"
                      : "hover:text-foreground"
                  }`}
                >
                  {f}
                </Link>
              ))}
            </div>

            {years && years.length > 1 && (
              <div className="flex items-center gap-1 border-l border-border pl-5">
                {years.map((y) => (
                  <Link
                    key={y}
                    href={`/${format}/${y}`}
                    aria-current={y === year ? "page" : undefined}
                    className={`num px-2 py-1 text-xs transition-colors ${
                      y === year
                        ? "text-key"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {y}
                  </Link>
                ))}
              </div>
            )}
          </nav>
        )}

        <div className={format ? "" : "ml-auto"}>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
