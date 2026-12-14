/**
 * The mark: two squares off a chessboard, light over dark.
 *
 * One shape does the work of logo, bullet, section marker and active state
 * across the whole site, the way a brand usually needs a kit of unrelated
 * ornaments to do. It is drawn in CSS rather than as an asset so it renders
 * identically before fonts or images load.
 */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span className={`sq ${className}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
