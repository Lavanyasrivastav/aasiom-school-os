"use client";
import { useState } from "react";
import { BookOpen, CalendarRange, DoorOpen, Layers, Lock, Plus, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { cn, fmtDate } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Progress, Select, Skeleton, StatCard, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

export default function AcademicsPage() {
  const toast = useToast();
  const s = useApi(() => api.academics.structure());
  const [tab, setTab] = useState<"structure" | "subjects" | "years">("structure");
  const [modal, setModal] = useState<null | "year" | "grade" | "section" | "subject">(null);
  const d = s.data;
  const kindTone = { CORE: "primary", LANGUAGE: "info", ELECTIVE: "violet", ACTIVITY: "success" } as const;

  return (
    <>
      <PageHeader title="Classes & Subjects" subtitle="Academic year → grade → section structure, subjects and rooms"
        actions={<>
          <Button variant="outline" onClick={() => setModal("year")}><CalendarRange className="h-4 w-4" /> New academic year</Button>
          <Button onClick={() => setModal(tab === "subjects" ? "subject" : "section")}><Plus className="h-4 w-4" /> {tab === "subjects" ? "Add subject" : "Add section"}</Button>
        </>} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Grades" value={d?.grades.length ?? "–"} icon={<Layers className="h-5 w-5" />} />
        <StatCard label="Sections" value={d?.sections.length ?? "–"} icon={<DoorOpen className="h-5 w-5" />} accent="violet" />
        <StatCard label="Subjects" value={d?.subjects.length ?? "–"} icon={<BookOpen className="h-5 w-5" />} accent="info" />
        <StatCard label="Seat utilisation" value={d ? `${Math.round((100 * d.sections.reduce((a, x) => a + x.strength, 0)) / d.sections.reduce((a, x) => a + x.capacity, 0))}%` : "–"} icon={<Users className="h-5 w-5" />} accent="success" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "structure", label: "Grades & sections" }, { value: "subjects", label: "Subjects" }, { value: "years", label: "Academic years" }]} />

      {!d ? <Skeleton className="h-96 rounded-2xl" /> : tab === "structure" ? (
        <div className="space-y-4">
          {d.grades.map((g) => {
            const secs = d.sections.filter((x) => x.gradeId === g.id);
            return (
              <Card key={g.id} className="p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-soft font-display text-sm font-bold text-primary">{g.name.replace("Class ", "").replace("Jr. KG", "JK").replace("Sr. KG", "SK").replace("Nursery", "N")}</span>
                    <div><p className="font-display font-semibold">{g.name}</p><p className="text-xs text-muted">{secs.length} sections · {secs.reduce((a, x) => a + x.strength, 0)} students</p></div>
                  </div>
                  <Badge tone="success" dot>Active</Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {secs.map((x) => {
                    const pct = (100 * x.strength) / x.capacity;
                    return (
                      <div key={x.id} className="rounded-xl border p-4 transition hover:border-primary/40">
                        <div className="flex items-center justify-between"><p className="font-semibold">Section {x.name}</p><span className="text-xs text-subtle">Room {x.room}</span></div>
                        <p className="mt-1 truncate text-xs text-muted">Class teacher: <b className="text-fg">{x.classTeacher ?? "Unassigned"}</b></p>
                        <div className="mt-3 flex items-center gap-2"><Progress value={pct} tone={pct > 95 ? "danger" : pct > 85 ? "warning" : "primary"} className="h-1.5" /><span className="text-xs font-semibold tabular-nums">{x.strength}/{x.capacity}</span></div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      ) : tab === "subjects" ? (
        <Card className="overflow-x-auto p-2">
          <table className="table-base">
            <thead><tr><th>Code</th><th>Subject</th><th>Type</th><th>Academic year</th><th>Status</th></tr></thead>
            <tbody>{d.subjects.map((x) => <tr key={x.id}><td className="font-mono text-xs font-semibold">{x.code}</td><td className="font-medium">{x.name}</td><td><Badge tone={kindTone[x.kind]}>{x.kind.toLowerCase()}</Badge></td><td>2026-27</td><td><Badge tone="success" dot>active</Badge></td></tr>)}</tbody>
          </table>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {d.years.map((y) => (
            <Card key={y.id} className={cn("p-5", y.isCurrent && "ring-2 ring-primary/30")}>
              <div className="flex items-center justify-between"><p className="font-display text-2xl font-bold">{y.label}</p>{y.isCurrent ? <Badge tone="primary" dot>Current</Badge> : <Badge>Closed</Badge>}</div>
              <p className="mt-1 text-sm text-muted">{fmtDate(y.startDate)} → {fmtDate(y.endDate)}</p>
              {y.isCurrent && <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted"><Lock className="h-3.5 w-3.5" /> Dates are locked because enrollments reference this year.</p>}
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} title={{ year: "New academic year", grade: "Add grade", section: "Add section", subject: "Add subject" }[modal ?? "section"]}
        footer={<><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => { setModal(null); toast({ kind: "success", title: "Saved", description: "The academic structure has been updated." }); }}>Save</Button></>}>
        {modal === "year" && <div className="grid gap-4 sm:grid-cols-2"><Field label="Label" className="sm:col-span-2"><Input defaultValue="2027-28" /></Field><Field label="Start date"><Input type="date" defaultValue="2027-06-07" /></Field><Field label="End date" hint="Must be after the start date"><Input type="date" defaultValue="2028-04-30" /></Field></div>}
        {modal === "section" && <div className="grid gap-4 sm:grid-cols-2"><Field label="Grade" className="sm:col-span-2"><Select>{d?.grades.map((g) => <option key={g.id}>{g.name}</option>)}</Select></Field><Field label="Section name"><Input defaultValue="C" /></Field><Field label="Room"><Input placeholder="e.g. S-320" /></Field><Field label="Capacity"><Input type="number" defaultValue={40} /></Field></div>}
        {modal === "subject" && <div className="grid gap-4 sm:grid-cols-2"><Field label="Code"><Input placeholder="e.g. SAN" /></Field><Field label="Name"><Input placeholder="e.g. Sanskrit" /></Field><Field label="Type" className="sm:col-span-2"><Select><option>CORE</option><option>LANGUAGE</option><option>ELECTIVE</option><option>ACTIVITY</option></Select></Field></div>}
      </Modal>
    </>
  );
}
