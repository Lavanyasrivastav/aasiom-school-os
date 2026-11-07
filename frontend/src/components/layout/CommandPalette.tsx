"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CornerDownLeft, GraduationCap, Search, UserRound } from "lucide-react";
import { navFor } from "@/lib/nav";
import { useAuth } from "@/lib/auth";
import { api, type StaffRow, type StudentRow } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";

type Item = { id: string; label: string; sub?: string; href: string; kind: "page" | "student" | "staff"; icon?: React.ComponentType<{ className?: string }> };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [people, setPeople] = useState<Item[]>([]);
  const dq = useDebounced(q, 200);
  const inputRef = useRef<HTMLInputElement>(null);
  const role = user?.role;
  const canSearchPeople = role === "SCHOOL_ADMIN" || role === "PRINCIPAL" || role === "TEACHER" || role === "STAFF" || role === "ACCOUNTANT";

  useEffect(() => { if (open) { setQ(""); setActive(0); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);
  useEffect(() => {
    if (!dq.trim() || !canSearchPeople) { setPeople([]); return; }
    let live = true;
    Promise.all([api.students.list({ q: dq, pageSize: 6 }), role === "SCHOOL_ADMIN" || role === "PRINCIPAL" ? api.staff.list({ q: dq }) : Promise.resolve([] as StaffRow[])]).then(([s, st]) => {
      if (!live) return;
      setPeople([
        ...s.items.map((r: StudentRow) => ({ id: r.id, label: r.fullName, sub: `${r.admissionNumber} · ${r.className}`, href: `/students/${r.id}`, kind: "student" as const })),
        ...st.slice(0, 4).map((r) => ({ id: r.id, label: r.fullName, sub: `${r.staffCode} · ${r.designation ?? ""}`, href: `/staff/${r.id}`, kind: "staff" as const })),
      ]);
    });
    return () => { live = false; };
  }, [dq, canSearchPeople, role]);

  const pages: Item[] = useMemo(() => {
    if (!role) return [];
    const all = navFor(role).flatMap((g) => g.items.map((i) => ({ id: i.href, label: i.label, sub: g.label, href: i.href, kind: "page" as const, icon: i.icon })));
    const s = q.toLowerCase().trim();
    return s ? all.filter((p) => p.label.toLowerCase().includes(s) || p.sub.toLowerCase().includes(s)) : all.slice(0, 8);
  }, [q, role]);

  const items = [...people, ...pages];
  const go = (it: Item) => { router.push(it.href); onClose(); };

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 animate-fade-in bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl animate-scale-in overflow-hidden rounded-2xl border bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="h-5 w-5 text-subtle" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === "Enter" && items[active]) go(items[active]);
            }}
            placeholder={canSearchPeople ? "Search by name, admission no., staff code or page…" : "Jump to a page…"}
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
          />
          <kbd className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold text-muted">ESC</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-2">
          {people.length > 0 && <li className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-subtle">People</li>}
          {items.map((it, i) => (
            <li key={it.kind + it.id}>
              {i === people.length && <p className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-subtle">Pages</p>}
              <button onMouseEnter={() => setActive(i)} onClick={() => go(it)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", i === active ? "bg-primary-soft" : "")}>
                {it.kind === "page" ? (
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-muted">{it.icon ? <it.icon className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}</span>
                ) : <Avatar name={it.label} size={32} />}
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-medium", i === active && "text-primary")}>{it.label}</p>
                  {it.sub && <p className="truncate text-xs text-subtle">{it.sub}</p>}
                </div>
                {it.kind === "student" && <GraduationCap className="h-4 w-4 text-subtle" />}
                {it.kind === "staff" && <UserRound className="h-4 w-4 text-subtle" />}
                {i === active && <CornerDownLeft className="h-4 w-4 text-primary" />}
              </button>
            </li>
          ))}
          {!items.length && <li className="px-3 py-10 text-center text-sm text-muted">No results for “{q}”</li>}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
