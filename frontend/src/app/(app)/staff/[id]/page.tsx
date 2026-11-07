"use client";
import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeft, Award, Banknote, Briefcase, Building2, CalendarDays, GraduationCap, Mail, Pencil, Phone } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDate, money } from "@/lib/utils";
import { Avatar, Badge, Button, Card, CardHeader, ErrorState, Skeleton, Tabs } from "@/components/ui";
import { TimetableGrid } from "@/components/TimetableGrid";

export default function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [tab, setTab] = useState<"overview" | "timetable" | "assignments" | "payroll">("overview");
  const p = useApi(() => api.staff.get(id), [id]);
  if (p.error) return <ErrorState error={p.error} onRetry={p.reload} />;
  const s = p.data;
  if (!s) return <div className="space-y-4"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const load = s.timetable.length;

  return (
    <>
      <Link href="/staff" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> All staff</Link>
      <Card className="overflow-hidden">
        <div className="relative h-28 bg-gradient-to-r from-[#3b2a7a] via-[#5b4bd6] to-[#3b5bdb]"><div className="grid-bg absolute inset-0 opacity-50" /></div>
        <div className="flex flex-col gap-4 px-6 pb-6 md:flex-row md:items-end">
          <Avatar name={s.fullName} size={96} className="-mt-12 ring-4" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2"><h1 className="font-display text-2xl font-bold">{s.fullName}</h1><Badge tone={s.status === "ACTIVE" ? "success" : "neutral"} dot>{s.status.toLowerCase()}</Badge>{s.canTeach && <Badge tone="violet">Teaching</Badge>}</div>
            <p className="mt-1 text-sm text-muted">{s.designation} · {s.department} · {s.staffCode}</p>
          </div>
          <Button size="sm"><Pencil className="h-4 w-4" /> Edit</Button>
        </div>
        <Tabs className="px-4" value={tab} onChange={setTab} items={[{ value: "overview", label: "Overview" }, { value: "timetable", label: "Timetable", count: load }, { value: "assignments", label: "Assignments", count: s.assignments.length }, { value: "payroll", label: "Salary" }]} />
      </Card>

      <div className="mt-4">
        {tab === "overview" && (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <h3 className="font-display font-semibold">Contact & employment</h3>
              <dl className="mt-4 space-y-3 text-sm">
                {([[Phone, "Phone", s.phone], [Mail, "Email", s.email], [CalendarDays, "Joined", fmtDate(s.joiningDate)], [Briefcase, "Employment", s.employmentType.toLowerCase()], [GraduationCap, "Qualification", s.qualification], [Award, "Experience", `${s.experienceYears} years`], [Building2, "Department", s.department]] as const).map(([I, k, v]) => (
                  <div key={k} className="flex gap-3"><I className="mt-0.5 h-4 w-4 shrink-0 text-subtle" /><div><dt className="text-xs text-muted">{k}</dt><dd className="font-medium">{v}</dd></div></div>
                ))}
              </dl>
            </Card>
            <div className="grid gap-4 sm:grid-cols-3 lg:col-span-2 lg:content-start">
              {[["Periods / week", load], ["Sections", s.sections.length], ["Subjects", s.subjects.length]].map(([k, v]) => (
                <Card key={String(k)} className="p-5"><p className="text-sm text-muted">{k}</p><p className="mt-1 font-display text-3xl font-bold">{v}</p></Card>
              ))}
              <Card className="sm:col-span-3">
                <CardHeader title="Responsibilities" />
                <div className="flex flex-wrap gap-2 p-5">
                  {s.classTeacherOf && <Badge tone="violet">Class teacher · {s.classTeacherOf}</Badge>}
                  {s.subjects.map((x) => <Badge key={x} tone="info">{x}</Badge>)}
                  {s.sections.map((x) => <Badge key={x}>{x}</Badge>)}
                  {!s.canTeach && <p className="text-sm text-muted">Non-teaching staff</p>}
                </div>
              </Card>
              <Card className="sm:col-span-3">
                <CardHeader title="Leave history" />
                <ul className="divide-y p-2">
                  {s.leaves.map((l) => <li key={l.id} className="flex items-center justify-between px-3 py-2.5 text-sm"><span>{fmtDate(l.from)} – {fmtDate(l.to)} · {l.reason}</span><Badge tone={l.status === "APPROVED" ? "success" : "warning"}>{l.status.toLowerCase()}</Badge></li>)}
                  {!s.leaves.length && <li className="px-3 py-6 text-center text-sm text-muted">No leave taken this year</li>}
                </ul>
              </Card>
            </div>
          </div>
        )}
        {tab === "timetable" && <Card className="p-5"><TimetableGrid slots={s.timetable.map((t) => ({ ...t, teacher: t.section }))} /></Card>}
        {tab === "assignments" && (
          <Card className="overflow-x-auto p-2">
            <table className="table-base">
              <thead><tr><th>Section</th><th>Subject</th><th>Responsibility</th><th>Status</th></tr></thead>
              <tbody>{s.assignments.map((a) => <tr key={a.id}><td className="font-medium">{a.section}</td><td>{a.subject ?? "—"}</td><td><Badge tone={a.responsibility === "CLASS_TEACHER" ? "violet" : "info"}>{a.responsibility.replace("_", " ").toLowerCase()}</Badge></td><td><Badge tone="success" dot>active</Badge></td></tr>)}</tbody>
            </table>
          </Card>
        )}
        {tab === "payroll" && (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-success-soft text-success"><Banknote className="h-5 w-5" /></span>
              <p className="mt-4 text-sm text-muted">Monthly gross</p><p className="font-display text-3xl font-bold">{money(s.monthlySalary)}</p>
              <p className="mt-1 text-xs text-subtle">Bank details are masked for privacy</p>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Recent salary payments" />
              <div className="overflow-x-auto p-2"><table className="table-base">
                <thead><tr><th>Month</th><th>Gross</th><th>Deductions</th><th>Net pay</th><th>Status</th></tr></thead>
                <tbody>{["October 2026", "September 2026", "August 2026", "July 2026"].map((m) => { const ded = Math.round(s.monthlySalary * 0.12); return <tr key={m}><td className="font-medium">{m}</td><td>{money(s.monthlySalary)}</td><td className="text-danger">−{money(ded)}</td><td className="font-semibold">{money(s.monthlySalary - ded)}</td><td><Badge tone="success" dot>paid</Badge></td></tr>; })}</tbody>
              </table></div>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
