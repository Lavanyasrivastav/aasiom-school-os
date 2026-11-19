"use client";
import { useState } from "react";
import { CheckCircle2, ClipboardList, Eye, Send, ShieldCheck, Sprout } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import { srs, type Card as HpcCard, type Level } from "@/lib/srs";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, PageHeader, Select, Skeleton, StatCard, Tabs, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

const LEVELS: { v: Level; label: string }[] = [{ v: "BEGINNER", label: "Beginner" }, { v: "PROGRESSING", label: "Progressing" }, { v: "PROFICIENT", label: "Proficient" }];
const TERMS = ["Term 1", "Term 2"];
const STATE_TONE = { DRAFT: "neutral", SUBMITTED: "info", MODERATED: "violet", PUBLISHED: "success", CORRECTED: "warning" } as const;

export default function HpcPage() {
  const { user } = useAuth();
  const family = user?.role === "PARENT" || user?.role === "STUDENT";
  return (
    <>
      <PageHeader title="Holistic Progress Card" subtitle={family ? "Your child's published progress cards" : "Observe, compile, moderate and publish competency-based cards — no marks, no ranks"} />
      {family ? <FamilyView /> : <StaffView />}
    </>
  );
}

function StaffView() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<"capture" | "cards">("capture");
  const [sectionId, setSectionId] = useState("");
  const [term, setTerm] = useState(TERMS[0]);
  const sections = useApi(() => srs.sections());
  const cov = useApi(() => (sectionId ? srs.coverage(sectionId, term) : Promise.resolve(null)), [sectionId, term]);
  const [compId, setCompId] = useState("");
  const [picks, setPicks] = useState<Record<string, Level>>({});
  const [note, setNote] = useState("");
  const canObserve = user?.role === "TEACHER" || user?.role === "SCHOOL_ADMIN";
  const learners = cov.data?.competencies.find((c) => c.id === compId)?.withoutEvidence;

  if (sections.error) return <ErrorState error={sections.error} onRetry={sections.reload} />;
  const save = async () => {
    const items = Object.entries(picks).map(([studentId, level]) => ({ studentId, competencyId: compId, term, mode: "CHECKLIST", level, ...(note ? { note } : {}) }));
    if (!items.length) return;
    try {
      const r = await srs.observe(items);
      toast({ kind: "success", title: `${r.saved} observation(s) saved` });
      setPicks({}); setNote(""); cov.reload();
    } catch (e) { toast({ kind: "error", title: "Could not save", description: (e as Error).message }); }
  };

  return (
    <>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "capture", label: "Observe & coverage" }, { value: "cards", label: "Cards workflow" }]} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Field label="Section"><Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}><option value="">Choose a section…</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
        <Field label="Term"><Select value={term} onChange={(e) => setTerm(e.target.value)}>{TERMS.map((t) => <option key={t}>{t}</option>)}</Select></Field>
      </div>
      {!sectionId ? <EmptyState icon={<Sprout className="h-6 w-6" />} title="Pick a section" description="Foundational and Preparatory sections are assessed by observation, not marks." />
        : cov.loading && !cov.data ? <Skeleton className="h-64 rounded-2xl" />
        : cov.error ? <ErrorState error={cov.error} onRetry={cov.reload} />
        : cov.data && tab === "capture" ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-3">
              <StatCard label="Stage" value={cov.data.stage.toLowerCase()} icon={<Sprout className="h-5 w-5" />} />
              <StatCard label="Learners" value={cov.data.learners} icon={<ClipboardList className="h-5 w-5" />} accent="info" />
              <StatCard label="No evidence yet" value={cov.data.learnersWithNoEvidence.length} icon={<Eye className="h-5 w-5" />} accent="danger" hint="Seen in week six, not month ten" />
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <CardHeader title="Coverage this term" subtitle="Learners observed per competency" />
                <div className="max-h-[28rem] divide-y overflow-y-auto">
                  {cov.data.competencies.map((c) => (
                    <button key={c.id} onClick={() => setCompId(c.id)} className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2 ${compId === c.id ? "bg-surface-2" : ""}`}>
                      <span><b>{c.code}</b> · {c.text}<span className="block text-xs text-muted">{c.domain}</span></span>
                      <Badge tone={c.observed === cov.data!.learners ? "success" : c.observed ? "info" : "danger"}>{c.observed}/{cov.data!.learners}</Badge>
                    </button>
                  ))}
                </div>
              </Card>
              <Card>
                <CardHeader title="Checklist: one competency, whole roster, one save" subtitle={compId ? "Tap a level per learner" : "Choose a competency on the left"} />
                {compId && canObserve ? (
                  <div className="p-4">
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {(learners ?? []).map((l) => (
                        <div key={l.id} className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate">{l.name}</span>
                          <div className="flex gap-1">{LEVELS.map((x) => <Button key={x.v} size="sm" variant={picks[l.id] === x.v ? "primary" : "outline"} onClick={() => setPicks((p) => ({ ...p, [l.id]: x.v }))}>{x.label}</Button>)}</div>
                        </div>
                      ))}
                      {!learners?.length && <p className="text-sm text-muted">Every learner already has evidence for this competency.</p>}
                    </div>
                    <Textarea className="mt-3" placeholder="Optional anecdotal note applied to this batch…" value={note} onChange={(e) => setNote(e.target.value)} />
                    <Button className="mt-3" onClick={save} disabled={!Object.keys(picks).length}><CheckCircle2 className="h-4 w-4" /> Save {Object.keys(picks).length || ""} observation(s)</Button>
                  </div>
                ) : <p className="p-4 text-sm text-muted">{compId ? "Only class teachers record observations." : ""}</p>}
              </Card>
            </div>
          </>
        ) : cov.data ? <CardsFlow roster={cov.data.roster} term={term} canCompile={canObserve} /> : null}
    </>
  );
}

function CardsFlow({ term, roster, canCompile }: { term: string; roster: { id: string; name: string }[]; canCompile: boolean }) {
  const { user } = useAuth();
  const toast = useToast();
  const cards = useApi(() => srs.cards());
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState("");
  const role = user!.role;
  const act = async (c: HpcCard, a: "submit" | "moderate" | "publish") => {
    try { await srs.cardAction(c.id, a); toast({ kind: "success", title: `Card ${a === "submit" ? "submitted" : a === "moderate" ? "moderated" : "published"}` }); cards.reload(); }
    catch (e) { toast({ kind: "error", title: "Not allowed", description: (e as Error).message }); }
  };
  if (cards.error) return <ErrorState error={cards.error} onRetry={cards.reload} />;
  if (!cards.data) return <Skeleton className="h-64 rounded-2xl" />;
  const list = cards.data.filter((c) => c.term === term);
  return (
    <Card>
      <CardHeader title={`Cards — ${term}`} subtitle="Draft → Submitted → Moderated → Published. The compiler cannot moderate their own card." />
      {canCompile && (
        <div className="space-y-2 border-b p-4">
          <Textarea placeholder="Class teacher's learner profile (strengths, challenges, suggestions) — required before publishing" value={summary} onChange={(e) => setSummary(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {roster.filter((r) => !list.some((c) => c.studentId === r.id)).map((r) => (
              <Button key={r.id} size="sm" variant="outline" onClick={async () => { try { await srs.compile(r.id, term, summary); cards.reload(); } catch (e) { toast({ kind: "error", title: "Could not compile", description: (e as Error).message }); } }}>Compile {r.name}</Button>
            ))}
          </div>
        </div>
      )}
      {!list.length && <EmptyState title="No cards compiled yet" description="Cards are compiled from recorded observations by the class teacher." />}
      <div className="divide-y">
        {list.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div><p className="font-semibold">{c.snapshot.learner.name} <span className="text-muted">v{c.version}</span></p>
              <p className="text-xs text-muted">{c.stage.toLowerCase()} · template v{c.templateVersion} · {c.snapshot.competencies.filter((x) => x.level).length}/{c.snapshot.competencies.length} competencies with a level</p></div>
            <div className="flex items-center gap-2">
              <Badge tone={STATE_TONE[c.state]}>{c.state}</Badge>
              {c.state === "DRAFT" && role === "TEACHER" && <Button size="sm" onClick={() => act(c, "submit")}><Send className="h-3.5 w-3.5" /> Submit</Button>}
              {c.state === "SUBMITTED" && (role === "PRINCIPAL" || role === "SCHOOL_ADMIN") && <Button size="sm" onClick={() => act(c, "moderate")}><ShieldCheck className="h-3.5 w-3.5" /> Moderate</Button>}
              {c.state === "MODERATED" && (role === "PRINCIPAL" || role === "SCHOOL_ADMIN") && <Button size="sm" onClick={() => act(c, "publish")}>Publish</Button>}
              {c.state === "PUBLISHED" && (role === "PRINCIPAL" || role === "SCHOOL_ADMIN") && (
                <><input className="h-8 rounded-md border px-2 text-xs" placeholder="Correction reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <Button size="sm" variant="outline" onClick={async () => { try { await srs.correct(c.id, reason); setReason(""); cards.reload(); } catch (e) { toast({ kind: "error", title: "Could not correct", description: (e as Error).message }); } }}>Correct</Button></>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function FamilyView() {
  const { user } = useAuth();
  const toast = useToast();
  const cards = useApi(() => srs.cards());
  const kids = user?.linkedIds ?? [];
  const [fb, setFb] = useState({ enjoys: "", support: "", share: "" });
  const [kid, setKid] = useState(kids[0] ?? "");
  if (cards.error) return <ErrorState error={cards.error} onRetry={cards.reload} />;
  if (!cards.data) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      {!cards.data.length && <EmptyState icon={<Sprout className="h-6 w-6" />} title="No published card yet" description="Your child's card appears here once the school publishes it." />}
      {cards.data.filter((c) => c.state === "PUBLISHED").map((c) => (
        <Card key={c.id}>
          <CardHeader title={`${c.snapshot.learner.name} — ${c.term}`} subtitle={`Attendance ${c.snapshot.attendance.percent}% · ${c.stage.toLowerCase()} stage`} />
          <div className="grid gap-2 p-4 sm:grid-cols-2">
            {c.snapshot.competencies.map((x) => (
              <div key={x.id} className="flex items-center justify-between rounded-lg border p-2.5 text-sm"><span>{x.text}<span className="block text-xs text-muted">{x.domain}</span></span><Badge tone={x.level === "PROFICIENT" ? "success" : x.level === "PROGRESSING" ? "info" : "neutral"}>{x.level ? c.snapshot.levels[x.level].en : "—"}</Badge></div>
            ))}
          </div>
          <p className="border-t p-4 text-sm"><b>Teacher&apos;s profile:</b> {c.teacherSummary}</p>
        </Card>
      ))}
      {user?.role === "PARENT" && (
        <Card>
          <CardHeader title="Parent's feedback" subtitle="Optional — a missing form never blocks the card" />
          <div className="grid gap-3 p-4">
            {kids.length > 1 && <Field label="Child"><Select value={kid} onChange={(e) => setKid(e.target.value)}>{kids.map((k) => <option key={k}>{k}</option>)}</Select></Field>}
            <Field label="My child enjoys participating in…"><Textarea value={fb.enjoys} onChange={(e) => setFb({ ...fb, enjoys: e.target.value })} /></Field>
            <Field label="My child can be supported for…"><Textarea value={fb.support} onChange={(e) => setFb({ ...fb, support: e.target.value })} /></Field>
            <Field label="I would also like to share…"><Textarea value={fb.share} onChange={(e) => setFb({ ...fb, share: e.target.value })} /></Field>
            <Button onClick={async () => { try { await srs.feedback({ studentId: kid, term: TERMS[0], ...fb }); toast({ kind: "success", title: "Feedback saved" }); } catch (e) { toast({ kind: "error", title: "Could not save", description: (e as Error).message }); } }}>Save feedback</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
