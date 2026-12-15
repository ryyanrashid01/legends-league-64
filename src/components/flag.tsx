import { federation } from "@/lib/federations";

/**
 * A player's federation as a flag, with the country name on hover and for
 * assistive technology.
 *
 * An SVG rather than an emoji, because Windows ships no flag glyphs: a
 * regional-indicator pair renders there as two plain letters, so every flag on
 * the site read as "NO" or "USA". An image also looks the same on all three
 * platforms rather than taking on each one's house style.
 *
 * An unmapped code falls back to the code itself — a visible gap beats a wrong
 * flag — and so does a flag that fails to load.
 */
export function Flag({ code }: { code: string | null | undefined }) {
  const fed = federation(code);
  if (!fed) return null;

  if (!fed.flag) {
    return (
      <abbr title={fed.name} className="num text-[10px] text-faint no-underline">
        {fed.code}
      </abbr>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={fed.flag}
      alt={fed.name}
      title={`${fed.name} (${fed.code})`}
      width={16}
      height={12}
      loading="lazy"
      decoding="async"
      // A hairline keeps flags with white edges — Japan, Switzerland — from
      // dissolving into the row behind them.
      className="inline-block h-3 w-4 shrink-0 object-cover ring-1 ring-border"
    />
  );
}
