import { federation } from "@/lib/federations";

/**
 * A player's federation as a flag, with the country name on hover and for
 * assistive technology. An unmapped code falls back to the code itself —
 * a visible gap beats a wrong flag.
 */
export function Flag({ code }: { code: string | null | undefined }) {
  const fed = federation(code);
  if (!fed) return null;

  if (!fed.flag) {
    return (
      <abbr
        title={fed.name}
        className="num text-[10px] text-faint no-underline"
      >
        {fed.code}
      </abbr>
    );
  }

  return (
    <span
      title={`${fed.name} (${fed.code})`}
      aria-label={fed.name}
      role="img"
      className="cursor-default text-[13px] leading-none"
    >
      {fed.flag}
    </span>
  );
}
