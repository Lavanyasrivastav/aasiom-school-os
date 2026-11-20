"use client";
import { useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { ai, AiError, } from "@/lib/ai";
import { USE_MOCK } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button, Card, CardHeader, Input } from "@/components/ui";

/** Public admission enquiry assistant. It answers from general school information only and never asks for personal details. */
export function EnquiryChat() {
  const [turns, setTurns] = useState<{ role: "user" | "assistant"; text: string }[]>([{ role: "assistant", text: "Hello! Ask me anything about admissions: documents, age, process or visiting the school." }]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  if (USE_MOCK) return null;
  const send = async () => {
    const t = q.trim();
    if (t.length < 2) return;
    const history = turns.filter((_, i) => i > 0);
    setTurns((x) => [...x, { role: "user", text: t }]); setQ(""); setBusy(true);
    try { const r = await ai.enquiryChat(t, history); setTurns((x) => [...x, { role: "assistant", text: r.answer }]); }
    catch (e) { setTurns((x) => [...x, { role: "assistant", text: e instanceof AiError ? e.message : "Sorry, I could not answer just now. Please use the form or call the school office." }]); }
    finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <CardHeader title="Questions about admission?" subtitle="Ask our assistant. Please do not type your phone number or other personal details here." icon={<MessageCircle className="h-4 w-4" />} className="px-0 pt-0" />
      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto" aria-live="polite">
        {turns.map((t, i) => <p key={i} className={cn("w-fit max-w-[90%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm", t.role === "user" ? "ml-auto bg-primary text-primary-fg" : "border bg-surface-2")}>{t.text}</p>)}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type your question…" aria-label="Your question" maxLength={500} />
        <Button type="submit" loading={busy} disabled={q.trim().length < 2}><Send className="h-4 w-4" /></Button>
      </form>
    </Card>
  );
}
