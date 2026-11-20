"use client";
import { useMemo, useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { USE_MOCK } from "@/lib/api";
import { ai } from "@/lib/ai";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { Badge, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { FamilyAssistant } from "@/components/ai/family";
import { AdmissionsPanel, AlertsPanel, ApprovalsPanel, AskPanel, CardHelpPanel, FeesPanel, LessonPanel, LibraryPanel, NoticePanel, TimetablePanel } from "@/components/ai/staff";

type Tab = "approvals" | "alerts" | "notice" | "cards" | "lessons" | "fees" | "admissions" | "timetable" | "ask" | "library" | "family";
const MGMT: Role[] = ["SCHOOL_ADMIN", "PRINCIPAL"];
const TABS: { value: Tab; label: string; roles: Role[]; blurb: string }[] = [
  { value: "family", label: "Ask the school", roles: ["PARENT", "STUDENT"], blurb: "Fees, holidays, homework, documents and attendance, in English or Marathi." },
  { value: "approvals", label: "Approvals", roles: [...MGMT, "TEACHER", "STAFF", "ACCOUNTANT"], blurb: "Read, edit and approve what the assistant drafted." },
  { value: "alerts", label: "Alerts", roles: [...MGMT, "TEACHER"], blurb: "Evidence gaps and attendance patterns." },
  { value: "notice", label: "Notices", roles: [...MGMT, "STAFF", "TEACHER"], blurb: "Short instruction to a clear notice with Marathi." },
  { value: "cards", label: "Progress cards", roles: [...MGMT, "TEACHER"], blurb: "Voice notes, competency match and learner profile drafts." },
  { value: "lessons", label: "Lessons", roles: [...MGMT, "TEACHER"], blurb: "Lesson plans, worksheets and differentiated homework." },
  { value: "fees", label: "Fee follow-up", roles: [...MGMT, "ACCOUNTANT"], blurb: "Who to call first, and polite reminders." },
  { value: "admissions", label: "Admissions", roles: [...MGMT, "STAFF"], blurb: "Read age proofs, flag missing papers." },
  { value: "timetable", label: "Timetable", roles: MGMT, blurb: "A clash-free proposal for you to approve." },
  { value: "ask", label: "Ask a question", roles: [...MGMT, "ACCOUNTANT"], blurb: "Reports in plain words." },
  { value: "library", label: "Books", roles: [...MGMT, "STAFF", "STUDENT"], blurb: "Next-book suggestions." },
];

export default function AiPage() {
  const { user } = useAuth();
  const tabs = useMemo(() => TABS.filter((t) => t.roles.includes(user!.role)), [user]);
  const [tab, setTab] = useState<Tab>(tabs[0]?.value ?? "approvals");
  const status = useApi(() => (USE_MOCK || user!.role === "PARENT" || user!.role === "STUDENT" ? Promise.resolve(null) : ai.status()));
  const current = tabs.find((t) => t.value === tab) ?? tabs[0];

  if (USE_MOCK) return (<><PageHeader title="AI Assistant" subtitle="Drafts for people to approve" /><EmptyState title="Needs the live backend" description="The AI assistant works on the real school records. Run the app with NEXT_PUBLIC_USE_MOCK=false." icon={<Sparkles className="h-5 w-5" />} /></>);

  return (
    <>
      <PageHeader title="AI Assistant" subtitle="AI drafts, a person decides. Nothing reaches a family until someone approves it."
        actions={status.data ? <Badge tone={status.data.enabled ? "success" : "neutral"} dot>{status.data.enabled ? `AI on · ${status.data.usageThisMonth}/${status.data.monthlyLimit} calls this month` : "AI off · templates only"}</Badge> : undefined} />
      <Tabs className="mb-2" value={current.value} onChange={setTab} items={tabs.map((t) => ({ value: t.value, label: t.label }))} />
      <p className="mb-5 text-sm text-muted">{current.blurb}</p>

      {status.data && !status.data.enabled && (
        <p className="mb-5 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">The AI service is not switched on for this school, so drafts start from simple templates that you write by hand. Reports, alerts, fee ranking, timetable and the parent assistant still work.</p>
      )}

      {current.value === "family" && <FamilyAssistant />}
      {current.value === "approvals" && <ApprovalsPanel />}
      {current.value === "alerts" && <AlertsPanel />}
      {current.value === "notice" && <NoticePanel />}
      {current.value === "cards" && <CardHelpPanel />}
      {current.value === "lessons" && <LessonPanel />}
      {current.value === "fees" && <FeesPanel />}
      {current.value === "admissions" && <AdmissionsPanel />}
      {current.value === "timetable" && <TimetablePanel />}
      {current.value === "ask" && <AskPanel />}
      {current.value === "library" && <LibraryPanel />}

      {status.data && (
        <Card className="mt-8 p-5">
          <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold"><ShieldCheck className="h-4 w-4 text-primary" /> The rules every AI feature follows</h3>
          <ul className="mt-3 grid list-disc gap-1.5 pl-5 text-sm text-muted">{status.data.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          <h4 className="mt-5 text-xs font-semibold uppercase tracking-wide text-subtle">Who approves what</h4>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{status.data.features.map((f) => <li key={f.key} className="flex justify-between gap-3 border-b py-1 last:border-0"><span>{f.name}</span><span className="text-muted">{f.approver}</span></li>)}</ul>
        </Card>
      )}
    </>
  );
}
