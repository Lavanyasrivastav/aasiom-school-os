"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, Clock, NotebookPen, Paperclip, Plus, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { cn, fmtDate, relativeDays } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Progress, Segmented, Select, Skeleton, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

const TODAY = "2026-11-07";

export default function HomeworkPage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const family = role === "PARENT" || role === "STUDENT";
  const canAssign = role === "TEACHER" || role === "SCHOOL_ADMIN";
  const own = useApi(() => (family ? api.students.get(user!.linkedIds![0]) : Promise.resolve(null)), [role]);
  const me = useApi(() => (role === "TEACHER" ? api.staff.get(user!.linkedIds![0]) : Promise.resolve(null)), [role]);
  const structure = useApi(() => api.academics.structure());
  const [sectionId, setSectionId] = useState("");
  const [filter, setFilter] = useState<"active" | "past" | "all">("active");
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => { if (family && own.data?.enrollment) setSectionId(own.data.enrollment.sectionId); }, [family, own.data]);

  const list = useApi(() => (family && !sectionId ? Promise.resolve([]) : api.homework.list(sectionId ? { sectionId } : {})), [sectionId, family]);
  const mySections = useMemo(() => new Set(me.data?.assignments.map((a) => a.sectionId)), [me.data]);
  const rows = useMemo(() => (list.data ?? [])
    .filter((h) => role !== "TEACHER" || mySections.has(h.sectionId))
    .filter((h) => filter === "all" || (filter === "active" ? h.dueDate >= TODAY : h.dueDate < TODAY)), [list.data, filter, role, mySections]);

  return (
    <>
      <PageHeader title="Homework" subtitle={family ? `${own.data?.className ?? ""} · assignments from your teachers` : "Assign, track submissions and review"}
        actions={<>
          <Segmented value={filter} onChange={setFilter} items={[{ value: "active", label: "Due" }, { value: "past", label: "Past" }, { value: "all", label: "All" }]} />
          {!family && <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="w-44" aria-label="Section"><option value="">All sections</option>{structure.data?.sections.filter((s) => role !== "TEACHER" || mySections.has(s.id)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>}
          {canAssign && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Assign homework</Button>}
        </>} />

      {!list.data ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
        : !rows.length ? <Card><EmptyState icon={<NotebookPen className="h-6 w-6" />} title="No homework here" description="Nothing matches this filter." /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((h) => {
            const overdue = h.dueDate < TODAY, soon = !overdue && h.dueDate <= "2026-11-09";
            const isDone = done.has(h.id);
            return (
              <Card key={h.id} hover className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="info">{h.subject}</Badge>
                  <Badge tone={isDone ? "success" : overdue ? "neutral" : soon ? "warning" : "primary"}>{isDone ? "Submitted" : overdue ? "Closed" : `Due ${relativeDays(h.dueDate)}`}</Badge>
                </div>
                <p className="mt-3 font-semibold leading-snug">{h.title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{h.description}</p>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle">
                  <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {fmtDate(h.assignedOn, { day: "numeric", month: "short" })} → {fmtDate(h.dueDate, { day: "numeric", month: "short" })}</span>
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {h.teacher}</span>
                  {!family && <span>{h.section}</span>}
                </div>
                <div className="mt-auto pt-4">
                  {family ? (
                    role === "STUDENT" && !overdue ? (
                      <Button size="sm" variant={isDone ? "success" : "outline"} className="w-full" onClick={() => { setDone(new Set(done).add(h.id)); toast({ kind: "success", title: "Marked as submitted" }); }}>
                        {isDone ? <><CheckCircle2 className="h-4 w-4" /> Submitted</> : <><Upload className="h-4 w-4" /> Submit work</>}
                      </Button>
                    ) : null
                  ) : (
                    <>
                      <div className="mb-1.5 flex justify-between text-xs"><span className="text-muted">Submissions</span><b>{h.submitted}/{h.total}</b></div>
                      <Progress value={(100 * h.submitted) / h.total} tone={h.submitted / h.total > 0.85 ? "success" : "primary"} className={cn("h-1.5")} />
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <AssignModal open={open} onClose={() => setOpen(false)} sections={structure.data?.sections.filter((s) => role !== "TEACHER" || mySections.has(s.id)) ?? []} subjects={structure.data?.subjects ?? []}
        onSaved={() => { setOpen(false); list.reload(); toast({ kind: "success", title: "Homework assigned", description: "Students and parents have been notified." }); }} staffId={user!.linkedIds?.[0] ?? "st-001"} />
    </>
  );
}

function AssignModal({ open, onClose, sections, subjects, onSaved, staffId }: { open: boolean; onClose: () => void; sections: { id: string; label: string }[]; subjects: { id: string; name: string }[]; onSaved: () => void; staffId: string }) {
  const [f, setF] = useState({ sectionId: "", subjectId: "sub-MAT", title: "", description: "", dueDate: "2026-11-20" });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (open) setF((x) => ({ ...x, sectionId: sections[0]?.id ?? "", title: "", description: "" })); }, [open, sections]);
  const save = async () => {
    if (!f.title.trim()) return setErr("Give the homework a title");
    setSaving(true);
    await api.homework.create({ ...f, assignedBy: staffId });
    setSaving(false); setErr(""); onSaved();
  };
  return (
    <Modal open={open} onClose={onClose} title="Assign homework" size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Assign</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Section"><Select value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })}>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
        <Field label="Subject"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Title" error={err} className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Exercise 6.1 — Quadratic equations" /></Field>
        <Field label="Instructions" className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What should students do?" /></Field>
        <Field label="Due date"><Input type="date" min={TODAY} value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        <Field label="Attachment"><button type="button" className="input flex items-center gap-2 text-subtle"><Paperclip className="h-4 w-4" /> Attach file (PDF, image)</button></Field>
      </div>
    </Modal>
  );
}
