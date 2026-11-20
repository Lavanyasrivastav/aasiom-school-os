"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BellRing, BookOpen, CalendarRange, FileSearch, Languages, Mic, MicOff, Search, Send, Sparkles, Wallet } from "lucide-react";
import { ai, AiError, fileToBase64, type DocCheck, type Draft, type FeeFamily, type ReportResult } from "@/lib/ai";
import { srs, type Level } from "@/lib/srs";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { cn, fmtDate } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea } from "@/components/ui";
import { Bars, S } from "@/components/charts";
import { useToast } from "@/components/ui/toast";
import { DraftCard } from "./DraftCard";

const TERMS = ["Term 1", "Term 2"];
const inr = (n: number) => `Rs ${n.toLocaleString("en-IN")}`;
const errMsg = (e: unknown) => (e instanceof AiError || e instanceof Error ? e.message : "Something went wrong");

function useLookups() { return useApi(() => ai.lookups()); }
function SectionSelect({ value, onChange, label = "Class and section" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const lk = useLookups();
  return <Field label={label}><Select value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose…</option>{lk.data?.sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>;
}
function LearnerSelect({ sectionId, value, onChange }: { sectionId: string; value: string; onChange: (v: string) => void }) {
  const l = useApi(() => (sectionId ? ai.learners(sectionId) : Promise.resolve([])), [sectionId]);
  return <Field label="Child"><Select value={value} onChange={(e) => onChange(e.target.value)} disabled={!sectionId}><option value="">Choose…</option>{l.data?.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}</Select></Field>;
}
function Note({ children }: { children: React.ReactNode }) { return <p className="rounded-xl border bg-surface-2 p-3 text-xs text-muted">{children}</p>; }

/* ------------------------------------------------------------ approvals */

export function ApprovalsPanel() {
  const [filter, setFilter] = useState<"DRAFT" | "APPROVED" | "REJECTED">("DRAFT");
  const list = useApi(() => ai.drafts(filter), [filter]);
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <Select className="w-48" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Status">
          <option value="DRAFT">Waiting for approval</option><option value="APPROVED">Approved</option><option value="REJECTED">Discarded</option>
        </Select>
        <p className="text-xs text-muted">Nothing here has reached a family or a record until it is approved.</p>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data ? <Skeleton className="h-48 rounded-2xl" /> : !list.data.length ? (
        <EmptyState title="Nothing here" description={filter === "DRAFT" ? "AI drafts you or your colleagues ask for will wait here for approval." : "No drafts with this status yet."} icon={<Sparkles className="h-5 w-5" />} />
      ) : list.data.map((d) => <DraftCard key={d.id} draft={d} dueDateField={d.feature === "LESSON"} onDone={() => list.reload()} />)}
    </div>
  );
}

/* ------------------------------------------------------------ alerts: coverage nudges and attendance insight */

export function AlertsPanel() {
  const { user } = useAuth();
  const toast = useToast();
  const manager = user?.role === "SCHOOL_ADMIN" || user?.role === "PRINCIPAL";
  const inbox = useApi(() => ai.inbox());
  const [sectionId, setSectionId] = useState("");
  const [term, setTerm] = useState(TERMS[0]);
  const cov = useApi(() => ai.coverage(term), [term]);
  const att = useApi(() => (sectionId ? ai.attendance(sectionId) : Promise.resolve(null)), [sectionId]);
  const [busy, setBusy] = useState(false);
  const run = async (kind: "coverage" | "attendance") => {
    setBusy(true);
    try {
      const r = kind === "coverage" ? await ai.runCoverage(term) : await ai.runAttendance();
      toast({ kind: "success", title: "Alerts sent to class teachers", description: `${r.sent} sent, ${r.skipped} skipped (no gaps found, no sign-in, or already sent today).` });
      inbox.reload();
    } catch (e) { toast({ kind: "error", title: "Could not run", description: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5 lg:col-span-2">
        <CardHeader title="My alerts" subtitle="Weekly coverage nudges and attendance patterns for your classes" icon={<BellRing className="h-4 w-4" />}
          action={manager ? <div className="flex gap-2"><Button size="sm" variant="outline" loading={busy} onClick={() => run("coverage")}>Send coverage nudges</Button><Button size="sm" variant="outline" loading={busy} onClick={() => run("attendance")}>Send attendance alerts</Button></div> : undefined} className="px-0 pt-0" />
        <div className="mt-3 grid gap-3">
          {!inbox.data ? <Skeleton className="h-20" /> : !inbox.data.length ? <p className="text-sm text-muted">No alerts yet. They arrive on Mondays.</p> : inbox.data.map((m) => (
            <div key={m.id} className={cn("rounded-xl border p-3", !m.readAt && "border-primary/40 bg-primary-soft/40")}>
              <div className="flex items-center justify-between gap-2"><p className="font-semibold">{m.title}</p><Badge tone={m.kind === "COVERAGE_NUDGE" ? "info" : "warning"}>{m.kind === "COVERAGE_NUDGE" ? "coverage" : "attendance"}</Badge></div>
              <p className="mt-1 whitespace-pre-line text-sm text-muted">{m.body}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-subtle"><span>{fmtDate(m.day)}</span>{!m.readAt && <button className="text-primary" onClick={async () => { await ai.markRead(m.id); inbox.reload(); }}>Mark as read</button>}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <CardHeader title="Evidence gaps" subtitle="Children with no observation yet this term" className="px-0 pt-0"
          action={<Select className="w-28" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Term">{TERMS.map((t) => <option key={t}>{t}</option>)}</Select>} />
        {!cov.data ? <Skeleton className="mt-3 h-32" /> : !cov.data.sections.length ? <p className="mt-3 text-sm text-muted">No sections to show.</p> : (
          <div className="mt-3 grid gap-3">{cov.data.sections.map((s) => (
            <div key={s.sectionId} className="rounded-xl border p-3 text-sm">
              <p className="font-semibold">{s.label} <span className="font-normal text-muted">· {s.learners} children</span></p>
              <p className="mt-1 whitespace-pre-line text-muted">{s.message}</p>
            </div>
          ))}</div>
        )}
      </Card>

      <Card className="p-5">
        <CardHeader title="Attendance patterns" subtitle="Same weekday, sudden drop or a run of absences (last 60 days)" className="px-0 pt-0" />
        <div className="mt-3"><SectionSelect value={sectionId} onChange={setSectionId} /></div>
        {att.error ? <p className="mt-3 text-sm text-danger">{att.error.message}</p> : sectionId && att.data && (att.data.students.length ? (
          <ul className="mt-3 grid gap-2">{att.data.students.map((s) => (
            <li key={s.studentId} className="rounded-xl border p-3 text-sm"><p className="font-semibold">{s.name}</p>{s.findings.map((f) => <p key={f.detail} className="text-muted">{f.detail}</p>)}</li>
          ))}</ul>
        ) : <p className="mt-3 text-sm text-muted">No patterns found in {att.data.section}.</p>)}
        <p className="mt-3 text-xs text-subtle">These are patterns in the register, not reasons. A conversation with the family comes first.</p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ notices */

export function NoticePanel() {
  const toast = useToast();
  const [instruction, setInstruction] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [audience, setAudience] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<string>();
  const go = async () => {
    setBusy(true); setNote(undefined);
    try { const r = await ai.notice({ instruction, category, audience }); setDraft(r.draft); setNote(r.note); } catch (e) { toast({ kind: "error", title: "Could not draft", description: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="p-5">
        <CardHeader title="Write a notice" subtitle="Type what you want to say in a few words" icon={<Languages className="h-4 w-4" />} className="px-0 pt-0" />
        <div className="mt-4 grid gap-3">
          <Field label="What should the notice say?" hint="For example: School closed on Friday for a local holiday. Classes resume Monday."><Textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} className="min-h-[120px]" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}>{["GENERAL", "ACADEMIC", "EVENT", "HOLIDAY", "FEES", "URGENT"].map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</Select></Field>
            <Field label="Audience"><Select value={audience} onChange={(e) => setAudience(e.target.value)}><option value="ALL">Everyone</option><option value="PARENTS">Parents</option><option value="STUDENTS">Students</option><option value="STAFF">Staff</option></Select></Field>
          </div>
          <Button onClick={go} loading={busy} disabled={instruction.trim().length < 5}><Sparkles className="h-4 w-4" /> Draft in English and Marathi</Button>
          <Note>The draft goes to the principal to approve. It is published on the notice board only after approval.</Note>
        </div>
      </Card>
      <div>
        {note && <p className="mb-3 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">{note}</p>}
        {draft ? <DraftCard key={draft.id} draft={draft} approveLabel="Approve and publish" onDone={(d) => d && setDraft(d)} /> : <EmptyState title="Your draft appears here" description="You can edit both languages before it goes for approval." icon={<Languages className="h-5 w-5" />} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ progress card help */

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

export function CardHelpPanel() {
  const toast = useToast();
  const [sectionId, setSectionId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [term, setTerm] = useState(TERMS[0]);
  const [note, setNote] = useState("");
  const [lang, setLang] = useState<"en-IN" | "mr-IN">("en-IN");
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRec | null>(null);
  const [suggest, setSuggest] = useState<Awaited<ReturnType<typeof ai.suggest>> | null>(null);
  const [level, setLevel] = useState<"" | Level>("");
  const [busy, setBusy] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftNote, setDraftNote] = useState<string>();
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(typeof window !== "undefined" && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition)); }, []);

  const toggleMic = () => {
    if (listening) { rec.current?.stop(); return; }
    const W = window as unknown as Record<string, new () => SpeechRec>;
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    const r = new R();
    r.lang = lang; r.interimResults = false; r.continuous = false;
    r.onresult = (e) => setNote((n) => `${n} ${Array.from(e.results).map((x) => x[0].transcript).join(" ")}`.trim());
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); toast({ kind: "error", title: "Could not hear you", description: "Check the microphone permission, or type the note." }); };
    rec.current = r; setListening(true); r.start();
  };

  const doSuggest = async () => {
    setBusy("suggest");
    try { setSuggest(await ai.suggest({ studentId, note })); } catch (e) { toast({ kind: "error", title: "Could not suggest", description: errMsg(e) }); } finally { setBusy(""); }
  };
  const record = async (competencyId: string) => {
    setBusy("record");
    try {
      await srs.observe([{ studentId, competencyId, term, mode: level ? "LEVEL" : "ANECDOTAL", note, ...(level ? { level } : {}) }]);
      toast({ kind: "success", title: "Observation recorded", description: "Saved with your name. The level, if any, is the one you chose." });
      setNote(""); setSuggest(null); setLevel("");
    } catch (e) { toast({ kind: "error", title: "Could not record", description: errMsg(e) }); } finally { setBusy(""); }
  };
  const doNarrative = async () => {
    setBusy("narrative"); setDraftNote(undefined);
    try { const r = await ai.narrative({ studentId, term }); setDraft(r.draft); setDraftNote(r.note); } catch (e) { toast({ kind: "error", title: "Could not draft", description: errMsg(e) }); } finally { setBusy(""); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5 lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-3">
          <SectionSelect value={sectionId} onChange={(v) => { setSectionId(v); setStudentId(""); }} />
          <LearnerSelect sectionId={sectionId} value={studentId} onChange={setStudentId} />
          <Field label="Term"><Select value={term} onChange={(e) => setTerm(e.target.value)}>{TERMS.map((t) => <option key={t}>{t}</option>)}</Select></Field>
        </div>
      </Card>

      <Card className="p-5">
        <CardHeader title="Quick observation" subtitle="Speak or type a note; the assistant suggests the competency" icon={<Mic className="h-4 w-4" />} className="px-0 pt-0" />
        <div className="mt-3 grid gap-3">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you see? For example: Shared her colours with a friend without being asked." className="min-h-[96px]" />
          <div className="flex flex-wrap items-center gap-2">
            {supported ? (<>
              <Button variant={listening ? "danger" : "outline"} size="sm" onClick={toggleMic}>{listening ? <><MicOff className="h-4 w-4" /> Stop</> : <><Mic className="h-4 w-4" /> Speak</>}</Button>
              <Select className="w-32" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} aria-label="Spoken language"><option value="en-IN">English</option><option value="mr-IN">मराठी</option></Select>
            </>) : <span className="text-xs text-subtle">Voice input is not available in this browser. Type the note instead.</span>}
            <Button size="sm" className="ml-auto" onClick={doSuggest} loading={busy === "suggest"} disabled={!studentId || note.trim().length < 3}><Search className="h-4 w-4" /> Suggest competency</Button>
          </div>
          <Note>Speech is turned into text inside your browser. Audio is never sent to or stored by the school server; only the words you see above are used.</Note>
          {suggest && (
            <div className="grid gap-2">
              {!suggest.suggestions.length ? <p className="text-sm text-muted">No clear match. Choose the competency yourself from Progress Cards.</p> : (<>
                <Field label="Level (optional, your judgement)"><Select value={level} onChange={(e) => setLevel(e.target.value as typeof level)}><option value="">No level, note only</option><option value="BEGINNER">Beginner</option><option value="PROGRESSING">Progressing</option><option value="PROFICIENT">Proficient</option></Select></Field>
                {suggest.suggestions.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
                    <div className="min-w-0"><p className="font-semibold">{c.code} <Badge>{c.domain}</Badge></p><p className="truncate text-muted">{c.text}</p></div>
                    <Button size="sm" onClick={() => record(c.id)} loading={busy === "record"}>Record</Button>
                  </div>
                ))}
              </>)}
              <p className="text-xs text-subtle">{suggest.note}</p>
            </div>
          )}
        </div>
      </Card>

      <div className="grid content-start gap-3">
        <Card className="p-5">
          <CardHeader title="Learner profile draft" subtitle="From the observations already recorded for this child and term" icon={<Sparkles className="h-4 w-4" />} className="px-0 pt-0" />
          <Button className="mt-3" onClick={doNarrative} loading={busy === "narrative"} disabled={!studentId}><Sparkles className="h-4 w-4" /> Draft strengths, challenges, suggestions</Button>
          <p className="mt-2 text-xs text-subtle">The assistant sees only this child&apos;s competencies, the levels you set and your notes, with the name replaced by a code. It never sets or changes a level.</p>
        </Card>
        {draftNote && <p className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">{draftNote}</p>}
        {draft && <DraftCard key={draft.id} draft={draft} approveLabel="Approve for the card" onDone={(d) => d && setDraft(d)} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ lessons */

export function LessonPanel() {
  const toast = useToast();
  const lk = useLookups();
  const [f, setF] = useState({ sectionId: "", subjectId: "", chapter: "", kind: "LESSON_PLAN", minutes: 40, language: "en", notes: "" });
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<string>();
  const go = async () => {
    setBusy(true); setNote(undefined);
    try { const r = await ai.lesson({ ...f, notes: f.notes || undefined }); setDraft(r.draft); setNote(r.note); } catch (e) { toast({ kind: "error", title: "Could not draft", description: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="p-5">
        <CardHeader title="Lesson and homework help" subtitle="Draft, then edit it as your own" icon={<BookOpen className="h-4 w-4" />} className="px-0 pt-0" />
        <div className="mt-4 grid gap-3">
          <SectionSelect value={f.sectionId} onChange={(v) => setF({ ...f, sectionId: v })} />
          <Field label="Subject"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}><option value="">Choose…</option>{lk.data?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Chapter or topic"><Input value={f.chapter} onChange={(e) => setF({ ...f, chapter: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Make a"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="LESSON_PLAN">Lesson plan</option><option value="WORKSHEET">Worksheet with key</option><option value="DIFFERENTIATED_HOMEWORK">Differentiated homework</option></Select></Field>
            <Field label="Language"><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="en">English</option><option value="mr">मराठी</option></Select></Field>
          </div>
          <Field label="Anything to include? (optional)"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          <Button onClick={go} loading={busy} disabled={!f.sectionId || !f.subjectId || f.chapter.trim().length < 2}><Sparkles className="h-4 w-4" /> Draft</Button>
          <Note>No child&apos;s information is used. For homework, set a due date when you approve and it is posted to the class.</Note>
        </div>
      </Card>
      <div>
        {note && <p className="mb-3 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">{note}</p>}
        {draft ? <DraftCard key={draft.id} draft={draft} dueDateField approveLabel="Approve" onDone={(d) => d && setDraft(d)} /> : <EmptyState title="Your draft appears here" icon={<BookOpen className="h-5 w-5" />} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ fees */

const LEVEL_TONE = { HIGH: "danger", MEDIUM: "warning", LOW: "success" } as const;
export function FeesPanel() {
  const toast = useToast();
  const risk = useApi(() => ai.feeRisk());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tone, setTone] = useState<"gentle" | "firm">("gentle");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<(Draft & { studentName: string })[]>([]);
  const [note, setNote] = useState<string>();
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const go = async () => {
    setBusy(true); setNote(undefined);
    try { const r = await ai.reminders({ studentIds: [...picked].slice(0, 25), tone }); setDrafts(r.drafts); setNote(r.note); setPicked(new Set()); } catch (e) { toast({ kind: "error", title: "Could not draft", description: errMsg(e) }); } finally { setBusy(false); }
  };
  if (risk.error) return <ErrorState error={risk.error} onRetry={risk.reload} />;
  return (
    <div className="grid gap-5">
      <Card className="p-5">
        <CardHeader title="Who to call first" subtitle={risk.data?.method} icon={<Wallet className="h-4 w-4" />} className="px-0 pt-0"
          action={<div className="flex items-center gap-2"><Select className="w-28" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)} aria-label="Tone"><option value="gentle">Gentle</option><option value="firm">Firm</option></Select><Button size="sm" onClick={go} loading={busy} disabled={!picked.size}><Sparkles className="h-4 w-4" /> Draft {picked.size || ""} reminder{picked.size === 1 ? "" : "s"}</Button></div>} />
        {!risk.data ? <Skeleton className="mt-3 h-40" /> : !risk.data.families.length ? <p className="mt-3 text-sm text-muted">No fees are outstanding.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b text-left text-xs text-subtle"><th className="w-8 py-2" /><th>Student</th><th>Section</th><th className="text-right">Outstanding</th><th>Risk</th><th>Why</th></tr></thead>
              <tbody>{risk.data.families.slice(0, 60).map((f: FeeFamily) => (
                <tr key={f.studentId} className="border-b last:border-0 align-top">
                  <td className="py-2"><input type="checkbox" aria-label={`Select ${f.name}`} checked={picked.has(f.studentId)} onChange={() => toggle(f.studentId)} /></td>
                  <td className="font-medium">{f.name}</td><td className="text-muted">{f.section}</td><td className="text-right tabular-nums">{inr(f.outstanding)}</td>
                  <td><Badge tone={LEVEL_TONE[f.level]}>{f.level.toLowerCase()} · {f.score}</Badge></td><td className="text-xs text-muted">{f.reasons.join("; ")}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-subtle">The assistant never sees amounts, bank details or admission numbers. The wording is drafted with placeholders and the figures are filled in here.</p>
      </Card>
      {note && <p className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">{note}</p>}
      <div className="grid gap-4 lg:grid-cols-2">{drafts.map((d) => (
        <div key={d.id}><p className="mb-1 text-sm font-semibold">{d.studentName}</p><DraftCard draft={d} approveLabel="Approve and send to family" onDone={(x) => x && setDrafts((all) => all.map((a) => (a.id === x.id ? { ...a, ...x } : a)))} /></div>
      ))}</div>
    </div>
  );
}

/* ------------------------------------------------------------ admissions desk */

const CHECK_TONE = { MATCH: "success", DIFFERENT: "danger", NEW: "info" } as const;
export function AdmissionsPanel() {
  const toast = useToast();
  const apps = useApi(() => ai.applications());
  const [id, setId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Awaited<ReturnType<typeof ai.readDocument>> | null>(null);
  const [confirm, setConfirm] = useState<Record<string, boolean>>({});
  const [ack, setAck] = useState(false);
  const checklist = useApi(() => (id ? ai.checklist(id) : Promise.resolve(null)), [id]);

  const read = async () => {
    if (!file) return;
    setBusy(true); setRes(null);
    try {
      const mimeType = file.type;
      const r = await ai.readDocument(id, { fileName: file.name, mimeType, dataBase64: await fileToBase64(file) });
      setRes(r); setConfirm({}); setAck(false);
      if (!r.available) toast({ kind: "info", title: "AI could not read it", description: r.note });
    } catch (e) { toast({ kind: "error", title: "Could not read the file", description: errMsg(e) }); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!res?.draft || !res.extracted) return;
    setBusy(true);
    try {
      const fields: { dateOfBirth?: string; ageProof?: string } = {};
      if (confirm.dateOfBirth && res.extracted.dateOfBirth) fields.dateOfBirth = res.extracted.dateOfBirth;
      if (confirm.ageProof) fields.ageProof = res.extracted.documentType;
      const r = await ai.approve(res.draft.id, { fields, acknowledgeFlags: ack });
      toast({ kind: "success", title: "Saved to the application", description: r.effect });
      setRes(null); checklist.reload();
    } catch (e) { toast({ kind: "error", title: "Could not save", description: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <CardHeader title="Read an uploaded document" subtitle="Age proof or ID. Staff confirm every field before it is saved." icon={<FileSearch className="h-4 w-4" />} className="px-0 pt-0" />
        <div className="mt-4 grid gap-3">
          <Field label="Application"><Select value={id} onChange={(e) => { setId(e.target.value); setRes(null); }}><option value="">Choose…</option>{apps.data?.map((a) => <option key={a.id} value={a.id}>{a.applicantName} · {a.gradeApplied}</option>)}</Select></Field>
          <Field label="Document (PDF, PNG, JPG or WebP, up to 5 MB)"><Input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <Button onClick={read} loading={busy} disabled={!id || !file}><FileSearch className="h-4 w-4" /> Read document</Button>
          <Note>The file is treated as untrusted: it is sent only to the reader, its answer is checked field by field, and it is not stored.</Note>
        </div>
      </Card>
      <div className="grid content-start gap-4">
        <Card className="p-5">
          <CardHeader title="Papers still missing" className="px-0 pt-0" />
          {!id ? <p className="mt-2 text-sm text-muted">Choose an application.</p> : !checklist.data ? <Skeleton className="mt-2 h-16" /> : !checklist.data.missing.length ? <p className="mt-2 text-sm text-success">Nothing is missing.</p> : <ul className="mt-2 list-disc pl-5 text-sm">{checklist.data.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
        </Card>
        {res && (res.available && res.checks ? (
          <Card className="p-5">
            <CardHeader title="What the document says" subtitle={`Type: ${(res.extracted?.documentType ?? "").replace(/_/g, " ").toLowerCase()}${res.extracted?.legible === false ? " (hard to read)" : ""}`} className="px-0 pt-0" />
            <div className="mt-3 grid gap-2">{res.checks.map((c: DocCheck) => (
              <label key={c.field} className="flex items-start justify-between gap-3 rounded-xl border p-3 text-sm">
                <span><span className="font-semibold">{c.field}:</span> {c.found} <Badge tone={CHECK_TONE[c.status]}>{c.status === "MATCH" ? "matches" : c.status === "NEW" ? "new" : `application: ${c.onFile || "none"}`}</Badge></span>
                {c.field === "Date of birth" && <span className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!confirm.dateOfBirth} onChange={(e) => setConfirm({ ...confirm, dateOfBirth: e.target.checked })} /> Confirm</span>}
              </label>
            ))}
              <label className="flex items-center justify-between rounded-xl border p-3 text-sm"><span>Record this as the age proof on file</span><input type="checkbox" checked={!!confirm.ageProof} onChange={(e) => setConfirm({ ...confirm, ageProof: e.target.checked })} /></label>
            </div>
            {res.draft && res.draft.flags.length > 0 && (
              <div className="mt-3 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning" role="alert">
                <p className="font-semibold">Check before saving</p>
                <ul className="mt-1 list-disc pl-5">{res.draft.flags.map((f) => <li key={f}>{f}</li>)}</ul>
                <label className="mt-2 flex items-center gap-2 text-fg"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I looked at the document myself</label>
              </div>
            )}
            <div className="mt-3 flex justify-end"><Button onClick={apply} loading={busy} disabled={(!confirm.dateOfBirth && !confirm.ageProof) || ((res.draft?.flags.length ?? 0) > 0 && !ack)}>Save confirmed fields</Button></div>
          </Card>
        ) : <p className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning">{res.note}</p>)}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ timetable */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function TimetablePanel() {
  const toast = useToast();
  const lk = useLookups();
  const [picked, setPicked] = useState<string[]>([]);
  const [periods, setPeriods] = useState(7);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Awaited<ReturnType<typeof ai.timetable>> | null>(null);
  const [view, setView] = useState("");
  const go = async () => {
    setBusy(true);
    try { const x = await ai.timetable({ sectionIds: picked, periods, days: 6 }); setR(x); setView(picked[0]); } catch (e) { toast({ kind: "error", title: "Could not build", description: errMsg(e) }); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!r) return;
    setBusy(true);
    try { const a = await ai.approve(r.draft.id, {}); toast({ kind: "success", title: "Timetable applied", description: a.effect }); setR(null); } catch (e) { toast({ kind: "error", title: "Could not apply", description: errMsg(e) }); } finally { setBusy(false); }
  };
  const grid = useMemo(() => {
    const m = new Map<string, { code: string; teacher: string }>();
    for (const s of r?.preview ?? []) if (s.sectionId === view) m.set(`${s.day}|${s.period}`, { code: s.code || s.subject, teacher: s.teacher });
    return m;
  }, [r, view]);
  return (
    <div className="grid gap-5">
      <Card className="p-5">
        <CardHeader title="Timetable builder" subtitle="Clash-free proposal from teacher loads and subjects. Nothing changes until you approve." icon={<CalendarRange className="h-4 w-4" />} className="px-0 pt-0" />
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field label="Sections (hold Ctrl or Cmd to pick several)"><select multiple className="h-36 w-full rounded-xl border bg-surface p-2 text-sm" value={picked} onChange={(e) => setPicked(Array.from(e.target.selectedOptions).map((o) => o.value))}>{lk.data?.sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
          <Field label="Periods a day"><Select value={periods} onChange={(e) => setPeriods(Number(e.target.value))}>{[5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <Button onClick={go} loading={busy} disabled={!picked.length}><Sparkles className="h-4 w-4" /> Build proposal</Button>
        </div>
      </Card>
      {r && (
        <Card className="p-5">
          <CardHeader title={`${r.placed} of ${r.demand} weekly lessons placed`} subtitle={r.unplaced.length ? `Could not place: ${r.unplaced.join("; ")}` : "No teacher is in two rooms at once. Each section has its own room."} className="px-0 pt-0"
            action={<div className="flex gap-2"><Select className="w-40" value={view} onChange={(e) => setView(e.target.value)} aria-label="Section">{picked.map((id) => <option key={id} value={id}>{lk.data?.sections.find((s) => s.id === id)?.label}</option>)}</Select><Button onClick={apply} loading={busy}>Approve and apply</Button></div>} />
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] border-separate border-spacing-1 text-center text-xs">
            <thead><tr><th />{DAYS.map((d) => <th key={d} className="py-1 text-subtle">{d}</th>)}</tr></thead>
            <tbody>{Array.from({ length: periods }, (_, p) => (
              <tr key={p}><th className="pr-1 text-right text-subtle">P{p + 1}</th>{DAYS.map((_, d) => { const c = grid.get(`${d}|${p}`); return <td key={d} className={cn("rounded-lg border px-1 py-1.5", c ? "bg-primary-soft/50" : "text-subtle")}>{c ? <><b>{c.code}</b><br /><span className="text-muted">{c.teacher.split(" ").slice(-1)[0]}</span></> : "—"}</td>; })}</tr>
            ))}</tbody>
          </table></div>
          <p className="mt-2 text-xs text-subtle">Applying replaces the current timetable for the chosen sections.</p>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ reports in plain questions */

const EXAMPLES = ["Which Class 5 section has the lowest attendance this month?", "Fees outstanding by class", "Students absent today", "Families with overdue fees", "How many students are in each class?"];
export function AskPanel() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ReportResult | null>(null);
  const [err, setErr] = useState<string>();
  const examples = user?.role === "ACCOUNTANT" ? EXAMPLES.filter((e) => /fee/i.test(e)) : EXAMPLES;
  const ask = async (text = q) => {
    setBusy(true); setErr(undefined);
    try { setRes(await ai.ask(text)); } catch (e) { setErr(errMsg(e)); setRes(null); } finally { setBusy(false); }
  };
  const data = res?.chart ? res.rows.slice(0, 12).map((r) => ({ label: String(r[res.chart!.labelIndex]), value: Number(r[res.chart!.valueIndex]) })) : [];
  return (
    <div className="grid gap-5">
      <Card className="p-5">
        <CardHeader title="Ask in your own words" subtitle="The answer is a table or chart from live records. The assistant only chooses which report to run; it never writes a query." icon={<Search className="h-4 w-4" />} className="px-0 pt-0" />
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 2) ask(); }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Which Class 5 section has the lowest attendance this month?" aria-label="Question" />
          <Button type="submit" loading={busy} disabled={q.trim().length < 3}><Send className="h-4 w-4" /> Ask</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">{examples.map((e) => <button key={e} className="rounded-full border px-3 py-1 text-xs text-muted hover:bg-surface-2" onClick={() => { setQ(e); ask(e); }}>{e}</button>)}</div>
      </Card>
      {err && <p className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">{err}</p>}
      {res && (
        <Card className="p-5">
          <p className="font-display text-lg font-semibold">{res.answer}</p>
          <p className="mt-1 text-xs text-subtle">Understood as: {res.understoodAs} (read by {res.by === "ai" ? "the AI assistant" : "rules"})</p>
          {res.chart && data.length > 0 && <div className="mt-4"><Bars data={data} x="label" series={[{ key: "value", label: res.title, color: S(1) }]} height={240} /></div>}
          <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><caption className="mb-1 text-left text-xs text-subtle">{res.title}</caption>
            <thead><tr className="border-b text-left text-xs text-subtle">{res.columns.map((c) => <th key={c} className="py-2 pr-3">{c}</th>)}</tr></thead>
            <tbody>{res.rows.map((r, i) => <tr key={i} className="border-b last:border-0">{r.map((v, j) => <td key={j} className="py-2 pr-3 tabular-nums">{typeof v === "number" ? v.toLocaleString("en-IN") : v}</td>)}</tr>)}</tbody></table></div>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ library */

export function LibraryPanel() {
  const { user } = useAuth();
  const student = user?.role === "STUDENT";
  const [sectionId, setSectionId] = useState("");
  const [studentId, setStudentId] = useState(student ? user?.linkedIds?.[0] ?? "" : "");
  const rec = useApi(() => (studentId ? ai.recommend(studentId) : Promise.resolve(null)), [studentId]);
  return (
    <div className="grid gap-5">
      {!student && <Card className="p-5"><div className="grid gap-3 sm:grid-cols-2"><SectionSelect value={sectionId} onChange={(v) => { setSectionId(v); setStudentId(""); }} /><LearnerSelect sectionId={sectionId} value={studentId} onChange={setStudentId} /></div></Card>}
      {rec.error ? <ErrorState error={rec.error} onRetry={rec.reload} /> : rec.data && (
        <Card className="p-5">
          <CardHeader title="Suggested next books" subtitle={`From ${rec.data.borrowedCount} book${rec.data.borrowedCount === 1 ? "" : "s"} borrowed so far and what classmates enjoy`} icon={<BookOpen className="h-4 w-4" />} className="px-0 pt-0" />
          {!rec.data.recommendations.length ? <p className="mt-3 text-sm text-muted">No suggestions yet. Nothing available matches.</p> : <ul className="mt-3 grid gap-2 sm:grid-cols-2">{rec.data.recommendations.map((b) => (
            <li key={b.id} className="rounded-xl border p-3 text-sm"><p className="font-semibold">{b.title}</p><p className="text-muted">{b.author} · {b.category}</p><p className="mt-1 text-xs text-subtle">{b.reasons.join(" · ")}</p></li>
          ))}</ul>}
          <p className="mt-3 text-xs text-subtle">{rec.data.note}</p>
        </Card>
      )}
      {!studentId && !student && <EmptyState title="Choose a child" description="Pick a class and child to see book suggestions." icon={<BookOpen className="h-5 w-5" />} />}
    </div>
  );
}
