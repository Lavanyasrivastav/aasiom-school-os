"use client";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, Sparkles } from "lucide-react";
import { ai, AiError } from "@/lib/ai";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { cn, fmtDate } from "@/lib/utils";
import { Button, Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui";
import { Avatar } from "@/components/ui";

type Turn = { me: boolean; text: string };
const HINTS = {
  en: ["How much fee is due?", "When is the next holiday?", "Is there homework today?", "Status of my document request", "What is the attendance this month?"],
  mr: ["फी किती बाकी आहे?", "पुढील सुट्टी कधी आहे?", "आज गृहपाठ आहे का?", "कागदपत्र विनंतीची स्थिती काय आहे?", "या महिन्याची उपस्थिती किती?"],
};

/** Answers a parent's or student's question from their own records only. Staff cannot reach this route. */
export function FamilyAssistant() {
  const { user } = useAuth();
  const [lang, setLang] = useState<"en" | "mr">("en");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([{ me: false, text: "Hello! Ask me about fees, holidays, homework, document requests or attendance. / नमस्कार! फी, सुट्ट्या, गृहपाठ, कागदपत्रे किंवा उपस्थितीबद्दल विचारा." }]);
  const kids = user?.linkedIds ?? [];
  const [studentId, setStudentId] = useState(kids[0] ?? "");
  const msgs = useApi(() => ai.familyMessages());
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns]);

  const send = async (text = q) => {
    const t = text.trim();
    if (!t) return;
    setTurns((x) => [...x, { me: true, text: t }]); setQ(""); setBusy(true);
    try {
      const r = await ai.parentAsk({ question: t, language: "auto", ...(studentId ? { studentId } : {}) });
      setTurns((x) => [...x, { me: false, text: r.answer }]);
    } catch (e) { setTurns((x) => [...x, { me: false, text: e instanceof AiError ? e.message : "Sorry, I could not answer that. Please contact the school office." }]); } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card className="flex min-h-[460px] flex-col p-5">
        <CardHeader title="Ask the school" subtitle="Answers use only your own child's records. For anything else the office will help." icon={<MessageCircle className="h-4 w-4" />} className="px-0 pt-0"
          action={kids.length > 1 ? <Select className="w-40" value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label="Child">{kids.map((k, i) => <option key={k} value={k}>Child {i + 1}</option>)}</Select> : undefined} />
        <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className={cn("flex items-end gap-2", t.me && "flex-row-reverse")}>
              <Avatar name={t.me ? user?.name || "You" : "Aasiom"} size={28} />
              <p className={cn("max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm", t.me ? "bg-primary text-primary-fg" : "border bg-surface-2")}>{t.text}</p>
            </div>
          ))}
          {busy && <Skeleton className="h-8 w-40 rounded-2xl" />}
          <div ref={end} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Select className="w-28" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} aria-label="Suggestions language"><option value="en">English</option><option value="mr">मराठी</option></Select>
          {HINTS[lang].slice(0, 3).map((h) => <button key={h} className="rounded-full border px-3 py-1 text-xs text-muted hover:bg-surface-2" onClick={() => send(h)}>{h}</button>)}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === "mr" ? "तुमचा प्रश्न लिहा…" : "Type your question…"} aria-label="Your question" maxLength={400} />
          <Button type="submit" loading={busy} disabled={!q.trim()}><Send className="h-4 w-4" /></Button>
        </form>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-subtle"><Sparkles className="h-3 w-3" /> This assistant reads your records but does not change anything.</p>
      </Card>

      <Card className="p-5">
        <CardHeader title="Messages from the school" subtitle="Reminders the school office has reviewed and sent" className="px-0 pt-0" />
        <div className="mt-3 grid gap-3">
          {!msgs.data ? <Skeleton className="h-24" /> : !msgs.data.length ? <p className="text-sm text-muted">No messages.</p> : msgs.data.map((m) => (
            <div key={m.id} className="rounded-xl border p-3 text-sm"><p className="font-semibold">{m.title}</p><p className="mt-1 whitespace-pre-line text-muted">{m.body}</p><p className="mt-2 text-xs text-subtle">{fmtDate(m.createdAt)}</p></div>
          ))}
        </div>
      </Card>
    </div>
  );
}
