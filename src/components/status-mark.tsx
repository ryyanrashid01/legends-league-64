import { CircleArrowDown, CircleDashed } from "lucide-react";

/**
 * A one-glyph note on a player's standing.
 *
 * These states used to dim the whole row and spell themselves out in words.
 * With more than half a field short of the title qualification, that greyed
 * out most of the table and made the page look broken rather than informative.
 * A small mark beside the name says the same thing without draining the row.
 */
export type Status = "provisional" | "dormant";

const MARKS: Record<Status, { icon: typeof CircleDashed; label: string }> = {
  provisional: {
    icon: CircleDashed,
    label: "Too few games to be in the running — every point still counts",
  },
  dormant: {
    icon: CircleArrowDown,
    label: "Dropped below the threshold during the season — keeps every point",
  },
};

export function StatusMark({
  status,
  detail,
}: {
  status: Status;
  /** Appended to the tooltip, e.g. the number of games required. */
  detail?: string;
}) {
  const mark = MARKS[status];
  const Icon = mark.icon;
  const label = detail ? `${mark.label}. ${detail}` : mark.label;

  return (
    <span title={label} className="inline-flex cursor-help text-faint">
      <Icon className="size-3.5" aria-label={label} />
    </span>
  );
}
