/**
 * The last five results, most recent first — a squares motif again, now
 * carrying data. Colour alone never conveys the result: each square has a
 * letter, and the whole run has a text label for assistive technology.
 */
function token(score: number): string {
  if (score === 1) return "var(--win)";
  if (score === 0) return "var(--loss)";
  return "var(--draw)";
}

export function FormGuide({ form }: { form: number[] }) {
  if (form.length === 0) {
    return <span className="label text-faint">—</span>;
  }

  const describe = (s: number) => (s === 1 ? "win" : s === 0 ? "loss" : "draw");

  return (
    <span
      className="inline-flex gap-px"
      role="img"
      aria-label={`Recent form, most recent first: ${form.map(describe).join(", ")}`}
    >
      {form.map((score, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="num grid size-4 place-items-center text-[9px] font-semibold leading-none"
          style={{
            // A tint rather than a solid fill: five saturated blocks per row
            // would out-shout the ratings they sit beside.
            background: `color-mix(in oklch, ${token(score)} 18%, transparent)`,
            color: token(score),
          }}
        >
          {score === 1 ? "W" : score === 0 ? "L" : "D"}
        </span>
      ))}
    </span>
  );
}
