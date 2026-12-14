"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/**
 * Both icons are rendered and one is hidden by the `dark` class, rather than
 * waiting for a mount effect to learn the theme. That keeps the markup
 * identical on server and client, so there is no hydration mismatch and no
 * flash of the wrong icon.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Toggle colour theme"
      className="grid size-8 place-items-center border border-border text-muted-foreground transition-colors hover:border-key hover:text-key"
    >
      <Moon className="size-4 dark:hidden" />
      <Sun className="hidden size-4 dark:block" />
    </button>
  );
}
