import { cn } from "@/lib/utils";
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-9 w-9", className)} aria-hidden>
      <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f6ef7" /><stop offset="1" stopColor="#13294b" /></linearGradient></defs>
      <rect width="64" height="64" rx="16" fill="url(#lg)" />
      <path d="M32 12l18 10v4H14v-4z" fill="#fff" />
      <rect x="18" y="28" width="6" height="16" rx="1.5" fill="#fff" /><rect x="29" y="28" width="6" height="16" rx="1.5" fill="#fff" opacity=".85" /><rect x="40" y="28" width="6" height="16" rx="1.5" fill="#fff" />
      <rect x="14" y="46" width="36" height="5" rx="2" fill="#fff" />
      <circle cx="50" cy="14" r="5" fill="#22c1a0" />
    </svg>
  );
}
export function Logo({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!collapsed && (
        <div className="leading-tight">
          <p className="font-display text-[15px] font-extrabold tracking-tight">Anekant</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-subtle">School OS</p>
        </div>
      )}
    </div>
  );
}
