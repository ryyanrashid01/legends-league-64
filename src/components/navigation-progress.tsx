"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Held on screen at least this long, so a fast navigation does not flicker. */
const MINIMUM_VISIBLE_MS = 320;
/** Released regardless, so a navigation that never lands cannot leave it stuck. */
const SAFETY_MS = 15_000;

/**
 * A thin indeterminate bar across the top of the page during navigation.
 *
 * Every page here is rendered from a database query, so a click is followed by
 * a server round trip in which nothing on screen changes. Without this the
 * site reads as dead for that moment and people click again.
 *
 * Navigation start is detected from clicks on same-origin links, because the
 * App Router exposes no event for it: `usePathname` and `useSearchParams`
 * change only once the navigation has already finished, which is what marks
 * the end.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const startedAt = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const safetyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Let the browser handle anything that is not a plain left click on a
      // same-document link: new tabs, downloads, external sites.
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = (event.target as HTMLElement | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Same page, same query: nothing will load.
      if (url.pathname === window.location.pathname &&
          url.search === window.location.search) return;

      clearTimeout(hideTimer.current);
      clearTimeout(safetyTimer.current);
      startedAt.current = Date.now();
      setVisible(true);
      safetyTimer.current = setTimeout(() => setVisible(false), SAFETY_MS);
    };

    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  // The route has changed, so the navigation is done.
  useEffect(() => {
    if (startedAt.current === 0) return;
    const elapsed = Date.now() - startedAt.current;
    startedAt.current = 0;
    clearTimeout(safetyTimer.current);
    hideTimer.current = setTimeout(
      () => setVisible(false),
      Math.max(0, MINIMUM_VISIBLE_MS - elapsed),
    );
    return () => clearTimeout(hideTimer.current);
  }, [pathname, searchParams]);

  if (!visible) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      aria-busy="true"
      className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] overflow-hidden"
    >
      <span className="nav-progress-bar block h-full w-1/3 bg-key" />
    </div>
  );
}
