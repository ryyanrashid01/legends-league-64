/**
 * A column heading that can explain itself.
 *
 * The explanations used to sit in a paragraph above the table; a short note on
 * the column it describes is both closer to the question and less to read.
 * `title` gives the hover tooltip, and the dotted underline is what signals
 * there is one — a tooltip nobody knows about is not documentation.
 */
export function ColumnHead({
  children,
  hint,
  align = "left",
  className = "",
}: {
  children: React.ReactNode;
  hint?: string;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={`label py-2.5 font-normal ${align === "right" ? "text-right" : "text-left"} ${className}`}
    >
      {hint ? (
        <span
          title={hint}
          className="cursor-help underline decoration-dotted decoration-from-font underline-offset-4"
        >
          {children}
        </span>
      ) : (
        children
      )}
    </th>
  );
}
