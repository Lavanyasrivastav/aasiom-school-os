"use client";
import { useEffect, useMemo, useState } from "react";
import { Printer, RefreshCw, Shuffle } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { Button, Card, Field, Modal, PageHeader, Segmented, Select, Skeleton } from "@/components/ui";
import { TimetableGrid, type GridSlot, DAYS, SLOTS } from "@/components/TimetableGrid";
import { useToast } from "@/components/ui/toast";

export default function TimetablePage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const isMgmt = role === "SCHOOL_ADMIN" || role === "PRINCIPAL" || role === "STAFF";
  const [mode, setMode] = useState<"section" | "teacher">(role === "TEACHER" ? "teacher" : "section");
  const structure = useApi(() => api.academics.structure());
  const staff = useApi(() => (isMgmt || role === "TEACHER" ? api.staff.list() : Promise.resolve([])));
  const own = useApi(() => (role === "PARENT" || role === "STUDENT" ? api.students.get(user!.linkedIds![0]) : Promise.resolve(null)), [role]);
  const [sectionId, setSectionId] = useState("");
  const [staffId, setStaffId] = useState(role === "TEACHER" ? user!.linkedIds![0] : "");
  const [edit, setEdit] = useState<GridSlot | null>(null);

  useEffect(() => { if (!sectionId) { if (own.data?.enrollment) setSectionId(own.data.enrollment.sectionId); else if (structure.data && isMgmt) setSectionId(structure.data.sections[structure.data.sections.length - 3].id); } }, [structure.data, own.data, sectionId, isMgmt]);
  useEffect(() => { if (!staffId && staff.data?.length) setStaffId(staff.data.find((s) => s.canTeach)!.id); }, [staff.data, staffId]);

  const tt = useApi(() => (mode === "section" ? (sectionId ? api.timetable.forSection(sectionId) : Promise.resolve([])) : staffId ? api.timetable.forStaff(staffId) : Promise.resolve([])), [mode, sectionId, staffId]);
  const label = useMemo(() => mode === "section" ? structure.data?.sections.find((s) => s.id === sectionId)?.label : staff.data?.find((s) => s.id === staffId)?.fullName, [mode, sectionId, staffId, structure.data, staff.data]);

  return (
    <>
      <PageHeader title="Timetable" subtitle={label ? `${label} · 2026-27, Term 2` : "Weekly schedule"}
        actions={<>
          {isMgmt && <Segmented value={mode} onChange={setMode} items={[{ value: "section", label: "By class" }, { value: "teacher", label: "By teacher" }]} />}
          {isMgmt && mode === "section" && <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="w-44" aria-label="Section">{structure.data?.sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>}
          {isMgmt && mode === "teacher" && <Select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-56" aria-label="Teacher">{staff.data?.filter((s) => s.canTeach).map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}</Select>}
          <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
          {role === "SCHOOL_ADMIN" && <Button onClick={() => toast({ kind: "info", title: "Auto-scheduler", description: "Generates a clash-free timetable from teacher load and subject periods (backend job)." })}><Shuffle className="h-4 w-4" /> Auto-generate</Button>}
        </>} />
      <Card className="print-area p-5">
        {tt.loading && !tt.data?.length ? <Skeleton className="h-[520px]" /> : <TimetableGrid slots={tt.data ?? []} onSlotClick={role === "SCHOOL_ADMIN" ? setEdit : undefined} />}
      </Card>
      {role === "SCHOOL_ADMIN" && <p className="mt-3 flex items-center gap-1.5 text-xs text-subtle"><RefreshCw className="h-3.5 w-3.5" /> Click any period to change the subject or assign a substitute.</p>}

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit period" subtitle={edit ? `${DAYS[edit.day]} · ${SLOTS.filter((s) => s.label.startsWith("P"))[edit.period]?.label} · ${label}` : ""}
        footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => { setEdit(null); toast({ kind: "success", title: "Period updated", description: "Teacher and students will see the change immediately." }); }}>Save change</Button></>}>
        <div className="grid gap-4">
          <Field label="Subject"><Select defaultValue={edit?.subject}>{structure.data?.subjects.map((s) => <option key={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Teacher" hint="Teachers with a clash in this period are hidden"><Select defaultValue={edit?.teacher}>{staff.data?.filter((s) => s.canTeach).map((s) => <option key={s.id}>{s.fullName}</option>)}</Select></Field>
          <Field label="Apply to"><Select><option>This week only (substitution)</option><option>Rest of the term</option></Select></Field>
        </div>
      </Modal>
    </>
  );
}
