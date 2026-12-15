"use client";

import { ThemeProvider } from "next-themes";
import { Suspense, type ReactNode } from "react";

import { NavigationProgress } from "./navigation-progress";

/**
 * Dark is the design, not a preference: enableSystem would hand a light-mode
 * machine the theme the palette was not built around. The toggle is still
 * there for anyone who wants it.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      {/* useSearchParams needs a boundary; the bar is not worth blocking on. */}
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      {children}
    </ThemeProvider>
  );
}
