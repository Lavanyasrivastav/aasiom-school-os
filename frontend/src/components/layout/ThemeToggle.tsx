"use client";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button suppressHydrationWarning
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={cn("relative grid h-9 w-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-fg", className)}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={mounted ? `Theme: ${theme}` : undefined}
    >
      <Sun className={cn("h-[18px] w-[18px] transition-all", dark ? "rotate-90 scale-0" : "rotate-0 scale-100")} />
      <Moon className={cn("absolute h-[18px] w-[18px] transition-all", dark ? "rotate-0 scale-100" : "-rotate-90 scale-0")} />
    </button>
  );
}

export function ThemeSegment() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const opts = [{ v: "light", i: Sun, l: "Light" }, { v: "dark", i: Moon, l: "Dark" }, { v: "system", i: Monitor, l: "System" }];
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl border bg-surface-2 p-1">
      {opts.map(({ v, i: I, l }) => (
        <button suppressHydrationWarning key={v} onClick={() => setTheme(v)} className={cn("flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition", mounted && theme === v ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg")}>
          <I className="h-3.5 w-3.5" />{l}
        </button>
      ))}
    </div>
  );
}
