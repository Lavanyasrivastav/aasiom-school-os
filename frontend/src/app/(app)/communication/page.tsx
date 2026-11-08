"use client";
import { useMemo, useRef, useEffect, useState } from "react";
import { Bell, Mail, MessageCircle, MessageSquare, Pin, Plus, Search, Send, Smartphone, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import type { Notice } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Skeleton, Switch, Tabs, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

const CAT: Record<Notice["category"], { tone: "danger" | "success" | "primary" | "warning" | "info" | "neutral"; label: string }> = {
  URGENT: { tone: "danger", label: "Urgent" }, HOLIDAY: { tone: "success", label: "Holiday" }, ACADEMIC: { tone: "primary", label: "Academic" },
  FEES: { tone: "warning", label: "Fees" }, EVENT: { tone: "info", label: "Event" }, GENERAL: { tone: "neutral", label: "General" },
};

export default function CommunicationPage() {
  const { user } = useAuth();
  const staff = !["PARENT", "STUDENT"].includes(user!.role);
  const [tab, setTab] = useState<"notices" | "messages" | "broadcast">("notices");
  return (
    <>
      <PageHeader title="Notices & Messages" subtitle="Announcements, conversations and SMS / WhatsApp / email broadcasts" />
      <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: "notices", label: "Notice board" }, { value: "messages", label: "Messages", count: 3 }, ...(staff && user!.role !== "TEACHER" ? [{ value: "broadcast" as const, label: "Broadcast" }] : [])]} />
      {tab === "notices" && <Notices canPost={staff} />}
      {tab === "messages" && <Messages />}
      {tab === "broadcast" && <Broadcast />}
    </>
  );
}

function Notices({ canPost }: { canPost: boolean }) {
  const toast = useToast();
  const { user } = useAuth();
  const list = useApi(() => api.notices.list());
  const [cat, setCat] = useState<"" | Notice["category"]>("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", body: "", category: "GENERAL" as Notice["category"], audience: ["ALL"] as Notice["audience"], pinned: false });
  const aud = user!.role === "PARENT" ? "PARENTS" : user!.role === "STUDENT" ? "STUDENTS" : null;
  const rows = useMemo(() => (list.data ?? []).filter((n) => (!cat || n.category === cat) && (!aud || n.audience.includes("ALL") || n.audience.includes(aud)) && (!q || (n.title + n.body).toLowerCase().includes(q.toLowerCase()))), [list.data, cat, q, aud]);
  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="flex-1"><Input icon={<Search className="h-4 w-4" />} placeholder="Search notices…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} className="sm:w-44" aria-label="Category"><option value="">All categories</option>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        {canPost && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New notice</Button>}
      </div>
      {!list.data ? <Skeleton className="h-96 rounded-2xl" /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((n) => (
            <Card key={n.id} hover className={cn("relative p-5", n.pinned && "ring-2 ring-primary/25")}>
              {n.pinned && <span className="absolute right-4 top-4 flex items-center gap-1 text-xs font-semibold text-primary"><Pin className="h-3.5 w-3.5" /> Pinned</span>}
              <div className="flex flex-wrap items-center gap-2"><Badge tone={CAT[n.category].tone}>{CAT[n.category].label}</Badge>{n.audience.map((a) => <Badge key={a}>{a.toLowerCase()}</Badge>)}</div>
              <h3 className="mt-3 font-display text-lg font-semibold leading-snug">{n.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{n.body}</p>
              <div className="mt-4 flex items-center gap-2 border-t pt-3 text-xs text-subtle"><Avatar name={n.author} size={22} /> {n.author} · {fmtDate(n.date)}</div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Post a notice" size="lg"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!f.title || !f.body} onClick={async () => { const n = await api.notices.create({ ...f, author: user!.name }); list.setData([n, ...(list.data ?? [])]); setOpen(false); setF({ ...f, title: "", body: "" }); toast({ kind: "success", title: "Notice published", description: "Recipients get an app notification." }); }}><Send className="h-4 w-4" /> Publish</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Message" className="sm:col-span-2"><Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className="min-h-[120px]" /></Field>
          <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Notice["category"] })}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
          <Field label="Audience"><Select value={f.audience[0]} onChange={(e) => setF({ ...f, audience: [e.target.value as Notice["audience"][number]] })}><option value="ALL">Everyone</option><option value="PARENTS">Parents</option><option value="STUDENTS">Students</option><option value="STAFF">Staff</option></Select></Field>
          <div className="flex items-center justify-between rounded-xl border p-3 sm:col-span-2"><span className="flex items-center gap-2 text-sm"><Pin className="h-4 w-4 text-primary" /> Pin to top of notice board</span><Switch checked={f.pinned} onChange={(v) => setF({ ...f, pinned: v })} label="Pin notice" /></div>
        </div>
      </Modal>
    </>
  );
}

const THREADS = [
  { id: "t1", name: "Sunita Doshi", sub: "Parent · Harsh Doshi (Nursery-A)", unread: 2, msgs: [
    { me: false, text: "Good morning ma'am. Harsh has a mild fever, he will not come to school today.", t: "08:05" },
    { me: true, text: "Good morning. Thank you for informing us. Wishing him a speedy recovery!", t: "08:12" },
    { me: false, text: "Thank you. Could you please share today's homework?", t: "08:14" },
  ]},
  { id: "t2", name: "Rakesh Joshi", sub: "HOD Mathematics", unread: 1, msgs: [
    { me: false, text: "Class 9 Unit Test 2 marks are entered and moderated. Please review for publishing.", t: "Yesterday" },
  ]},
  { id: "t3", name: "Class 10-A Parents", sub: "Group · 34 members", unread: 0, msgs: [
    { me: true, text: "Reminder: Parent–Teacher Meeting on Saturday, 21 November, 9 AM – 1 PM.", t: "Mon" },
    { me: false, text: "Noted, thank you.", t: "Mon" },
  ]},
  { id: "t4", name: "Accounts Office", sub: "Pravin Lunawat", unread: 0, msgs: [
    { me: false, text: "Day book for 6 Nov is closed. Total ₹1,12,400 collected.", t: "Fri" },
  ]},
];

function Messages() {
  const [active, setActive] = useState(THREADS[0].id);
  const [threads, setThreads] = useState(THREADS);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const t = threads.find((x) => x.id === active)!;
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active, t.msgs.length]);
  const send = () => {
    if (!text.trim()) return;
    setThreads(threads.map((x) => (x.id === active ? { ...x, msgs: [...x.msgs, { me: true, text, t: "now" }] } : x)));
    setText("");
  };
  return (
    <Card className="grid h-[640px] overflow-hidden md:grid-cols-[320px_1fr]">
      <div className="hidden flex-col border-r md:flex">
        <div className="border-b p-3"><Input icon={<Search className="h-4 w-4" />} placeholder="Search conversations" /></div>
        <ul className="flex-1 overflow-y-auto">
          {threads.map((x) => (
            <li key={x.id}>
              <button onClick={() => { setActive(x.id); setThreads(threads.map((y) => (y.id === x.id ? { ...y, unread: 0 } : y))); }} className={cn("flex w-full items-center gap-3 border-b px-4 py-3.5 text-left hover:bg-surface-2", active === x.id && "bg-primary-soft/60")}>
                <Avatar name={x.name} size={40} />
                <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><p className="truncate text-sm font-semibold">{x.name}</p><span className="text-[11px] text-subtle">{x.msgs.at(-1)!.t}</span></div><p className="truncate text-xs text-muted">{x.msgs.at(-1)!.text}</p></div>
                {x.unread > 0 && <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-fg">{x.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-h-0 flex-col">
        <div className="flex items-center gap-3 border-b px-5 py-3.5"><Avatar name={t.name} size={38} /><div><p className="font-semibold">{t.name}</p><p className="text-xs text-muted">{t.sub}</p></div></div>
        <div className="flex-1 space-y-3 overflow-y-auto bg-surface-2/50 p-5">
          {t.msgs.map((m, i) => (
            <div key={i} className={cn("flex", m.me ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm", m.me ? "rounded-br-md bg-primary text-primary-fg" : "rounded-bl-md border bg-surface")}>
                <p>{m.text}</p><p className={cn("mt-1 text-right text-[10px]", m.me ? "text-primary-fg/70" : "text-subtle")}>{m.t}</p>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t p-3">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" />
          <Button type="submit" size="icon" className="h-10 w-10" aria-label="Send"><Send className="h-4 w-4" /></Button>
        </form>
      </div>
    </Card>
  );
}

function Broadcast() {
  const toast = useToast();
  const [ch, setCh] = useState({ app: true, sms: true, whatsapp: false, email: false });
  const [aud, setAud] = useState("ALL_PARENTS");
  const [msg, setMsg] = useState("Dear Parent, school will remain closed for Diwali vacation from 9 to 18 November. Classes resume on 19 November. — IOS Jaysingpur");
  const counts: Record<string, number> = { ALL_PARENTS: 1852, CLASS_10: 98, DEFAULTERS: 111, STAFF: 33, BELOW75: 64 };
  const n = counts[aud];
  const sms = Math.ceil(msg.length / 160);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card className="p-5">
        <div className="grid gap-4">
          <Field label="Recipients"><Select value={aud} onChange={(e) => setAud(e.target.value)}>
            <option value="ALL_PARENTS">All parents (1,852)</option><option value="CLASS_10">Class 10 parents (98)</option><option value="DEFAULTERS">Parents with overdue fees (111)</option><option value="BELOW75">Parents of students below 75% attendance (64)</option><option value="STAFF">All staff (33)</option>
          </Select></Field>
          <Field label="Template"><Select onChange={(e) => e.target.value && setMsg(e.target.value)}>
            <option value="">Choose a template…</option>
            <option value="Dear Parent, this is a reminder that Installment 3 fees are due on 31 December. Pay online via the parent portal. — IOS Jaysingpur">Fee reminder</option>
            <option value="Dear Parent, your ward was absent today. Please inform the class teacher of the reason. — IOS Jaysingpur">Absence alert</option>
            <option value="Dear Parent, the Parent–Teacher Meeting is on Saturday 21 November, 9 AM – 1 PM. — IOS Jaysingpur">PTM invitation</option>
          </Select></Field>
          <Field label="Message" hint={`${msg.length} characters · ${sms} SMS credit${sms > 1 ? "s" : ""} per recipient`}><Textarea value={msg} onChange={(e) => setMsg(e.target.value)} className="min-h-[140px]" /></Field>
          <div>
            <p className="label">Channels</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["app", "App push", Bell], ["sms", "SMS", Smartphone], ["whatsapp", "WhatsApp", MessageCircle], ["email", "Email", Mail]] as const).map(([k, l, I]) => (
                <button key={k} type="button" onClick={() => setCh({ ...ch, [k]: !ch[k] })} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition", ch[k] ? "border-primary bg-primary-soft text-primary" : "text-muted")}><I className="h-4 w-4" /> {l}</button>
              ))}
            </div>
          </div>
        </div>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title="Preview" icon={<MessageSquare className="h-4 w-4" />} />
          <div className="p-5"><div className="mx-auto max-w-[260px] rounded-[28px] border-[6px] border-fg/80 bg-surface-2 p-3"><div className="rounded-2xl rounded-bl-md bg-surface p-3 text-xs shadow-sm">{msg}</div><p className="mt-2 text-center text-[10px] text-subtle">AD-ANKSCH</p></div></div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-muted"><Users className="h-4 w-4" /> Recipients</span><b>{n.toLocaleString("en-IN")}</b></div>
          {ch.sms && <div className="mt-2 flex items-center justify-between text-sm"><span className="text-muted">SMS credits</span><b>{(n * sms).toLocaleString("en-IN")}</b></div>}
          <Button className="mt-4 w-full" size="lg" disabled={!Object.values(ch).some(Boolean) || !msg.trim()} onClick={() => toast({ kind: "success", title: "Broadcast scheduled", description: `${n.toLocaleString("en-IN")} recipients via ${Object.entries(ch).filter(([, v]) => v).map(([k]) => k).join(", ")}` })}><Send className="h-4 w-4" /> Send now</Button>
        </Card>
      </div>
    </div>
  );
}
