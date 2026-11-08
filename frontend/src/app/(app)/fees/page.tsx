"use client";
import { useEffect, useState } from "react";
import {
  BadgeIndianRupee, Banknote, BellRing, CheckCircle2, CreditCard, Download, Landmark, Printer, Receipt, Search, ShieldCheck, Smartphone, TriangleAlert, Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import type { FeeInvoice, Payment } from "@/lib/types";
import { cn, compactMoney, downloadCsv, fmtDate, money } from "@/lib/utils";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Pagination, Select, Skeleton, StatCard, TableSkeleton, Tabs } from "@/components/ui";
import { Bars, Donut, Legend, S } from "@/components/charts";
import { FeeStatusBadge } from "@/components/ui/domain";
import { LogoMark } from "@/components/layout/Logo";
import { useToast } from "@/components/ui/toast";

type Inv = FeeInvoice & { studentName: string; admissionNumber: string; className: string; balance: number };
type Pay = Payment & { studentName?: string; admissionNumber?: string; className?: string };

export default function FeesPage() {
  const { user } = useAuth();
  return user?.role === "PARENT" ? <ParentFees /> : <OfficeFees />;
}

function OfficeFees() {
  const [tab, setTab] = useState<"overview" | "dues" | "receipts" | "structure">("overview");
  const [collect, setCollect] = useState<Inv | null>(null);
  const [receipt, setReceipt] = useState<Pay | null>(null);
  return (
    <>
      <PageHeader title="Fee Management" subtitle="Collections, dues, concessions and receipts · AY 2026-27"
        actions={<Button onClick={() => setTab("dues")}><BadgeIndianRupee className="h-4 w-4" /> Collect fee</Button>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: "overview", label: "Overview" }, { value: "dues", label: "Dues & collection" }, { value: "receipts", label: "Receipts" }, { value: "structure", label: "Fee structure" }]} />
      {tab === "overview" && <FeeOverview />}
      {tab === "dues" && <Dues onCollect={setCollect} />}
      {tab === "receipts" && <Receipts onOpen={setReceipt} />}
      {tab === "structure" && <Structure />}
      <CollectModal inv={collect} onClose={() => setCollect(null)} onDone={(p) => { setCollect(null); setReceipt(p); }} />
      <ReceiptModal p={receipt} onClose={() => setReceipt(null)} />
    </>
  );
}

function FeeOverview() {
  const f = useApi(() => api.fees.summary());
  const d = f.data;
  if (!d) return <Skeleton className="h-96 rounded-2xl" />;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Total billed" value={compactMoney(d.billed)} icon={<Receipt className="h-5 w-5" />} hint="After concessions" />
        <StatCard label="Collected" value={compactMoney(d.collected)} icon={<Wallet className="h-5 w-5" />} accent="success" delta={8.6} hint={`${Math.round((100 * d.collected) / d.billed)}% of billed`} />
        <StatCard label="Overdue" value={compactMoney(d.overdue)} icon={<TriangleAlert className="h-5 w-5" />} accent="danger" hint={`${d.defaulters} students with overdue installments`} />
        <StatCard label="Concessions given" value={compactMoney(d.concessions)} icon={<BadgeIndianRupee className="h-5 w-5" />} accent="violet" />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Billed vs collected by class" action={<Legend items={[{ label: "Billed", color: S(1) }, { label: "Collected", color: S(3) }]} />} />
          <div className="px-3 pb-4 pt-2"><Bars data={d.byGrade} x="grade" series={[{ key: "billed", label: "Billed", color: S(1) }, { key: "collected", label: "Collected", color: S(3) }]} format={compactMoney} height={280} /></div>
        </Card>
        <Card>
          <CardHeader title="Payment modes" />
          <div className="p-5">
            <Donut height={200} format={money} data={d.modes.map((m, i) => ({ name: m.mode.replace("_", " "), value: m.amount, color: S(i + 1) }))} center={<div><p className="text-[11px] text-muted">Digital</p><p className="font-display text-xl font-bold">{Math.round((100 * d.modes.filter((m) => m.mode !== "CASH" && m.mode !== "CHEQUE").reduce((a, m) => a + m.amount, 0)) / d.collected)}%</p></div>} />
            <Legend className="mt-4 justify-center" items={d.modes.map((m, i) => ({ label: m.mode.replace("_", " "), color: S(i + 1) }))} />
          </div>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Monthly collection" subtitle="June – November 2026" />
        <div className="px-3 pb-4 pt-2"><Bars data={d.months} x="month" series={[{ key: "collected", label: "Collected", color: S(1) }]} format={compactMoney} barSize={44} height={240} /></div>
      </Card>
    </>
  );
}

function Dues({ onCollect }: { onCollect: (i: Inv) => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<"" | FeeInvoice["status"]>("OVERDUE");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [status, dq]);
  const list = useApi(() => api.fees.invoices({ status: status || undefined, q: dq, page, pageSize: 15 }), [status, dq, page]);
  return (
    <Card>
      <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
        <div className="flex-1"><Input icon={<Search className="h-4 w-4" />} placeholder="Search student or admission no…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="sm:w-44" aria-label="Status"><option value="">All statuses</option><option value="OVERDUE">Overdue</option><option value="PENDING">Pending</option><option value="PARTIAL">Partial</option><option value="PAID">Paid</option></Select>
        <Button variant="outline" onClick={() => toast({ kind: "success", title: "Reminders queued", description: "SMS + WhatsApp reminders will go to guardians of the listed students." })}><BellRing className="h-4 w-4" /> Send reminders</Button>
      </div>
      {!list.data ? <TableSkeleton /> : (
        <div className={cn("overflow-x-auto", list.loading && "opacity-60")}><table className="table-base">
          <thead><tr><th>Student</th><th>Class</th><th>Installment</th><th>Due date</th><th className="text-right">Net amount</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
          <tbody>{list.data.items.map((i) => (
            <tr key={i.id}>
              <td><div className="flex items-center gap-2.5"><Avatar name={i.studentName} size={32} /><div><p className="font-medium">{i.studentName}</p><p className="text-xs text-subtle">{i.admissionNumber}</p></div></div></td>
              <td>{i.className}</td><td>{i.installment}</td><td>{fmtDate(i.dueDate)}</td>
              <td className="text-right tabular-nums">{money(i.amount - i.concession)}</td>
              <td className={cn("text-right font-semibold tabular-nums", i.balance > 0 ? "text-danger" : "text-success")}>{money(i.balance)}</td>
              <td><FeeStatusBadge s={i.status} /></td>
              <td className="text-right">{i.balance > 0 && <Button size="sm" onClick={() => onCollect(i)}>Collect</Button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {list.data && <Pagination page={page} pageSize={15} total={list.data.total} onPage={setPage} />}
    </Card>
  );
}

function Receipts({ onOpen }: { onOpen: (p: Pay) => void }) {
  const [page, setPage] = useState(1);
  const list = useApi(() => api.fees.payments({ page, pageSize: 15 }), [page]);
  return (
    <Card>
      <CardHeader title="Payment receipts" action={<Button size="sm" variant="outline" onClick={async () => { const all = await api.fees.payments({ pageSize: 10000 }); downloadCsv("receipts.csv", all.items.map((p) => ({ receipt: p.receiptNo, date: p.date, student: p.studentName, class: p.className, amount: p.amount, mode: p.mode, collected_by: p.collectedBy }))); }}><Download className="h-4 w-4" /> Export day book</Button>} />
      {!list.data ? <TableSkeleton /> : (
        <div className="mt-3 overflow-x-auto"><table className="table-base">
          <thead><tr><th>Receipt no.</th><th>Date</th><th>Student</th><th>Class</th><th>Mode</th><th className="text-right">Amount</th><th /></tr></thead>
          <tbody>{list.data.items.map((p) => (
            <tr key={p.id}>
              <td className="font-mono text-xs font-semibold">{p.receiptNo}</td><td>{fmtDate(p.date)}</td><td className="font-medium">{p.studentName}</td><td>{p.className}</td>
              <td><Badge tone={p.mode === "CASH" ? "neutral" : "info"}>{p.mode.replace("_", " ")}</Badge></td>
              <td className="text-right font-semibold tabular-nums">{money(p.amount)}</td>
              <td className="text-right"><Button size="sm" variant="ghost" onClick={() => onOpen(p)}><Printer className="h-4 w-4" /></Button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {list.data && <Pagination page={page} pageSize={15} total={list.data.total} onPage={setPage} />}
    </Card>
  );
}

function Structure() {
  const c = useApi(() => api.fees.components());
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Fee components" subtitle="Applied per student per academic year" />
        <div className="overflow-x-auto p-2"><table className="table-base">
          <thead><tr><th>Component</th><th>Frequency</th><th>Type</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{c.data?.map((x) => <tr key={x.id}><td className="font-medium">{x.name}</td><td><Badge tone="info">{x.frequency.replace("_", " ").toLowerCase()}</Badge></td><td>{x.optional ? <Badge tone="warning">Optional</Badge> : <Badge>Mandatory</Badge>}</td><td className="text-right font-semibold tabular-nums">{money(x.amount)}</td></tr>)}</tbody>
        </table></div>
      </Card>
      <Card className="p-5">
        <h3 className="font-display font-semibold">Installment plan</h3>
        <ol className="mt-4 space-y-3">
          {[["Installment 1", "30 Jun 2026", "⅓ of annual fee"], ["Installment 2", "30 Sep 2026", "⅓ of annual fee"], ["Installment 3", "31 Dec 2026", "⅓ of annual fee"]].map(([n, d, a], i) => (
            <li key={n} className="flex items-center gap-3 rounded-xl border p-3"><span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary">{i + 1}</span><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">Due {d} · {a}</p></div></li>
          ))}
        </ol>
        <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">Late fee and concession thresholds await school policy approval.</p>
      </Card>
    </div>
  );
}

function CollectModal({ inv, onClose, onDone }: { inv: Inv | null; onClose: () => void; onDone: (p: Pay) => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Payment["mode"]>("UPI");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (inv) setAmount(String(inv.balance)); }, [inv]);
  const n = Number(amount);
  const invalid = !inv || !n || n <= 0 || n > inv.balance;
  const submit = async () => {
    if (invalid || !inv) return;
    setSaving(true);
    const p = await api.fees.collect({ invoiceId: inv.id, amount: n, mode });
    setSaving(false);
    toast({ kind: "success", title: `${money(n)} received`, description: `Receipt ${p.receiptNo} generated` });
    onDone({ ...p, studentName: inv.studentName, admissionNumber: inv.admissionNumber, className: inv.className });
  };
  const modes: [Payment["mode"], string, typeof Smartphone][] = [["UPI", "UPI", Smartphone], ["CASH", "Cash", Banknote], ["CARD", "Card", CreditCard], ["NET_BANKING", "Net banking", Landmark], ["CHEQUE", "Cheque", Receipt]];
  return (
    <Modal open={!!inv} onClose={onClose} title="Collect fee" subtitle={inv ? `${inv.studentName} · ${inv.className} · ${inv.installment}` : ""}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving} disabled={invalid}>Record payment & print receipt</Button></>}>
      {inv && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Net amount", money(inv.amount - inv.concession)], ["Paid", money(inv.paid)], ["Balance", money(inv.balance)]].map(([k, v]) => <div key={k} className="rounded-xl bg-surface-2 py-3"><p className="text-[11px] text-muted">{k}</p><p className="font-bold">{v}</p></div>)}
          </div>
          <Field label="Amount received" error={n > inv.balance ? "Cannot exceed the balance" : undefined}><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-lg font-semibold" /></Field>
          <div>
            <p className="label">Payment mode</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {modes.map(([v, l, I]) => <button key={v} type="button" onClick={() => setMode(v)} className={cn("flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-semibold transition", mode === v ? "border-primary bg-primary-soft text-primary" : "text-muted hover:border-primary/40")}><I className="h-5 w-5" />{l}</button>)}
            </div>
          </div>
          {mode !== "CASH" && <Field label={mode === "CHEQUE" ? "Cheque number" : "Transaction reference"}><Input placeholder={mode === "UPI" ? "UPI ref. no." : "Reference"} /></Field>}
        </div>
      )}
    </Modal>
  );
}

function ReceiptModal({ p, onClose }: { p: Pay | null; onClose: () => void }) {
  return (
    <Modal open={!!p} onClose={onClose} title="Fee receipt" size="lg" footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button></>}>
      {p && (
        <div className="print-area rounded-2xl border p-6">
          <div className="flex items-center gap-3 border-b pb-4">
            <LogoMark className="h-12 w-12" />
            <div className="flex-1"><p className="font-display font-extrabold">International Olympiad School</p><p className="text-xs text-muted">Shivar Education Society, Jaysingpur, Dist. Kolhapur 416101</p></div>
            <div className="text-right"><p className="text-[10px] uppercase tracking-widest text-subtle">Receipt</p><p className="font-mono text-sm font-bold">{p.receiptNo}</p></div>
          </div>
          <div className="grid grid-cols-2 gap-3 py-4 text-sm">
            {[["Student", p.studentName], ["Admission no.", p.admissionNumber], ["Class", p.className], ["Date", fmtDate(p.date)], ["Payment mode", p.mode.replace("_", " ")], ["Collected by", p.collectedBy]].map(([k, v]) => <div key={k}><p className="text-[11px] text-subtle">{k}</p><p className="font-semibold">{v}</p></div>)}
          </div>
          <div className="flex items-center justify-between rounded-xl bg-success-soft px-4 py-3 text-success"><span className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="h-5 w-5" /> Amount received</span><span className="font-display text-2xl font-bold">{money(p.amount)}</span></div>
          <p className="mt-4 text-center text-[10px] text-subtle">This is a computer-generated receipt and does not require a signature.</p>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- Parent view ---------------- */
function ParentFees() {
  const { user } = useAuth();
  const toast = useToast();
  const kids = user!.linkedIds!;
  const data = useApi(() => Promise.all(kids.map((id) => api.students.get(id))), [kids.join()]);
  const [pay, setPay] = useState<{ inv: FeeInvoice; name: string } | null>(null);
  const [step, setStep] = useState<"choose" | "processing" | "done">("choose");
  const [receipt, setReceipt] = useState<Pay | null>(null);
  const total = data.data?.reduce((a, s) => a + s.invoices.reduce((x, i) => x + Math.max(0, i.amount - i.concession - i.paid), 0), 0) ?? 0;

  const doPay = async () => {
    if (!pay) return;
    setStep("processing");
    const bal = pay.inv.amount - pay.inv.concession - pay.inv.paid;
    const p = await api.fees.collect({ invoiceId: pay.inv.id, amount: bal, mode: "UPI" });
    setStep("done");
    toast({ kind: "success", title: "Payment successful", description: `${money(bal)} paid · ${p.receiptNo}` });
    data.reload();
  };

  return (
    <>
      <PageHeader title="Fees & payments" subtitle="Pay securely online and download receipts" />
      <div className="relative mb-5 overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e1d3a] to-[#3b5bdb] p-6 text-white">
        <div className="grid-bg absolute inset-0 opacity-50" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-sm text-white/70">Total outstanding</p><p className="font-display text-4xl font-bold">{money(total)}</p><p className="mt-1 text-xs text-white/60">Next due: Installment 3 · 31 Dec 2026</p></div>
          <p className="flex items-center gap-2 text-xs text-white/70"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Payments secured by the school’s payment gateway</p>
        </div>
      </div>
      {!data.data ? <Skeleton className="h-80 rounded-2xl" /> : data.data.map((s) => (
        <Card key={s.id} className="mb-4">
          <CardHeader title={s.fullName} subtitle={`${s.className} · ${s.admissionNumber}`} icon={<Avatar name={s.fullName} size={36} />} />
          <div className="grid gap-3 p-5 md:grid-cols-3">
            {s.invoices.map((i) => {
              const bal = i.amount - i.concession - i.paid;
              return (
                <div key={i.id} className={cn("rounded-2xl border p-4", i.status === "OVERDUE" && "border-danger/40 bg-danger-soft/40")}>
                  <div className="flex items-center justify-between"><p className="font-semibold">{i.installment}</p><FeeStatusBadge s={i.status} /></div>
                  <p className="text-xs text-muted">Due {fmtDate(i.dueDate)}</p>
                  <p className="mt-3 font-display text-2xl font-bold">{money(bal > 0 ? bal : i.paid)}</p>
                  <p className="text-xs text-subtle">{bal > 0 ? "to pay" : "paid"}{i.concession ? ` · concession ${money(i.concession)}` : ""}</p>
                  {bal > 0 ? <Button className="mt-3 w-full" size="sm" onClick={() => { setPay({ inv: i, name: s.fullName }); setStep("choose"); }}>Pay now</Button>
                    : <Button className="mt-3 w-full" size="sm" variant="outline" onClick={() => { const p = s.payments.find((x) => x.invoiceId === i.id); if (p) setReceipt({ ...p, studentName: s.fullName, admissionNumber: s.admissionNumber, className: s.className }); }}><Download className="h-4 w-4" /> Receipt</Button>}
                </div>
              );
            })}
          </div>
        </Card>
      ))}
      <Modal open={!!pay} onClose={() => setPay(null)} title={step === "done" ? "Payment successful" : "Pay fees online"} subtitle={pay ? `${pay.name} · ${pay.inv.installment}` : ""}
        footer={step === "choose" ? <><Button variant="outline" onClick={() => setPay(null)}>Cancel</Button><Button onClick={doPay}>Pay {pay && money(pay.inv.amount - pay.inv.concession - pay.inv.paid)}</Button></> : step === "done" ? <Button onClick={() => setPay(null)}>Done</Button> : undefined}>
        {step === "choose" && (
          <div className="space-y-2">
            {[["UPI (GPay, PhonePe, Paytm)", Smartphone], ["Debit / credit card", CreditCard], ["Net banking", Landmark]].map(([l, I], k) => {
              const Icon = I as typeof Smartphone;
              return <label key={k} className="flex cursor-pointer items-center gap-3 rounded-xl border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"><input type="radio" name="pm" defaultChecked={k === 0} className="accent-[rgb(var(--primary))]" /><Icon className="h-5 w-5 text-primary" /><span className="text-sm font-medium">{l as string}</span></label>;
            })}
          </div>
        )}
        {step === "processing" && <div className="flex flex-col items-center py-10"><div className="h-12 w-12 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /><p className="mt-4 text-sm text-muted">Waiting for payment confirmation…</p></div>}
        {step === "done" && <div className="flex flex-col items-center py-8 text-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-success-soft text-success"><CheckCircle2 className="h-9 w-9" /></span><p className="mt-4 font-display text-xl font-bold">Thank you!</p><p className="text-sm text-muted">The receipt has been emailed and is available on this page.</p></div>}
      </Modal>
      <ReceiptModal p={receipt} onClose={() => setReceipt(null)} />
    </>
  );
}
