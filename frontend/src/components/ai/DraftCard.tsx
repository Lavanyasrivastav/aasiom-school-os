"use client";
import { useState } from "react";
import { AlertTriangle, Check, FileText, Sparkles, X } from "lucide-react";
import { ai, type Draft } from "@/lib/ai";
import { fmtDate } from "@/lib/utils";
import { Badge, Button, Card, Field, Input, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

/**
 * The approval step every AI feature shares: the person reads the exact text, edits it, and only then approves.
 * Nothing is published, sent or saved to a record until this button is pressed.
 */
export function DraftCard({ draft, onDone, approveLabel = "Approve", dueDateField }: {
  draft: Draft; onDone: (d: Draft | null, effect?: string) => void;  approveLabel?: string; dueDateField?: boolean;
}) {
  const toast = useToast();
  const mr = typeof draft.payload.textMr === "string" ? (draft.payload.textMr as string) : undefined;
  const [text, setText] = useState(draft.finalText ?? draft.originalText);
  const [textMr, setTextMr] = useState(mr ?? "");
  const [title, setTitle] = useState(draft.title);
  const [ack, setAck] = useState(false);
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const decided = draft.status !== "DRAFT";
  const bilingual = mr !== undefined;

  const approve = async () => {
    setBusy(true);
    try {
      const r = await ai.approve(draft.id, { text, title, ...(bilingual ? { textMr } : {}), acknowledgeFlags: ack, ...(dueDateField && due ? { dueDate: due } : {}) });
      toast({ kind: "success", title: "Approved", description: r.effect });
      onDone(r, r.effect);
    } catch (e) { toast({ kind: "error", title: "Could not approve", description: (e as Error).message }); } finally { setBusy(false); }
  };
  const reject = async () => {
    setBusy(true);
    try { await ai.reject(draft.id); toast({ kind: "success", title: "Draft discarded" }); onDone(null); } catch (e) { toast({ kind: "error", title: "Could not discard", description: (e as Error).message }); } finally { setBusy(false); }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={draft.source === "AI" ? "violet" : "neutral"}>{draft.source === "AI" ? <><Sparkles className="mr-1 inline h-3 w-3" />AI draft</> : "Template: write by hand"}</Badge>
        <Badge tone={draft.status === "APPROVED" ? "success" : draft.status === "REJECTED" ? "danger" : "warning"}>{draft.status.toLowerCase()}</Badge>
        <span className="text-xs text-subtle">{draft.feature.replace("_", " ").toLowerCase()} · asked by {draft.requestedByName} · {fmtDate(draft.createdAt)}</span>
      </div>

      {draft.flags.length > 0 && !decided && (
        <div className="mt-3 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning" role="alert">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Check before approving</p>
          <ul className="mt-1 list-disc pl-5">{draft.flags.map((f) => <li key={f}>{f}</li>)}</ul>
          <label className="mt-2 flex items-center gap-2 text-fg"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I have read this and fixed the text</label>
        </div>
      )}

      <div className="mt-4 grid gap-3">
        {!decided && <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>}
        {decided && <p className="font-semibold">{draft.title}</p>}
        <Field label={bilingual ? "English text" : "Text (edit freely)"}>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} readOnly={decided} className="min-h-[140px]" />
        </Field>
        {bilingual && <Field label="Marathi text (मराठी)"><Textarea value={textMr} onChange={(e) => setTextMr(e.target.value)} readOnly={decided} className="min-h-[110px]" placeholder="Write the Marathi here" /></Field>}
        {!decided && dueDateField && <Field label="Also post as homework due on (optional)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>}
      </div>

      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer select-none">What data was used</summary>
        <ul className="mt-1 list-disc pl-5">{draft.dataUsed.map((d) => <li key={d}>{d}</li>)}</ul>
        {draft.model && <p className="mt-1">Model: {draft.model}</p>}
      </details>

      {decided ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-subtle"><FileText className="h-3.5 w-3.5" /> {draft.status === "APPROVED" ? "Approved" : "Rejected"} by {draft.decidedByName ?? "—"}{draft.decidedAt ? ` on ${fmtDate(draft.decidedAt)}` : ""}</p>
      ) : (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={reject} loading={busy}><X className="h-4 w-4" /> Discard</Button>
          <Button onClick={approve} loading={busy} disabled={!text.trim() || (draft.flags.length > 0 && !ack)}><Check className="h-4 w-4" /> {approveLabel}</Button>
        </div>
      )}
    </Card>
  );
}
