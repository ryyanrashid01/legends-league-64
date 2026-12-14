"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

/**
 * Dark is the design, not a preference: enableSystem would hand a light-mode
 * machine the theme the palette was not built around. The toggle is still
 * there for anyone who wants it.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      {children}
    </ThemeProvider>
  );
}
