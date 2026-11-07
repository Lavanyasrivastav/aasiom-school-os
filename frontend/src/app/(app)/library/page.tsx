"use client";
import { useMemo, useState } from "react";
import { BookCopy, BookMarked, BookOpen, Clock, Plus, RotateCcw, Search, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { cn, fmtDate } from "@/lib/utils";
import { Badge, Button, Card, Input, PageHeader, Skeleton, StatCard, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

const TODAY = "2026-11-07";
const covers = ["from-indigo-500 to-blue-600", "from-emerald-500 to-teal-600", "from-rose-500 to-orange-500", "from-amber-400 to-orange-500", "from-fuchsia-500 to-purple-600", "from-sky-500 to-cyan-500"];

export default function LibraryPage() {
  const toast = useToast();
  const { user } = useAuth();
  const books = useApi(() => api.library.books());
  const issues = useApi(() => api.library.issues());
  const [tab, setTab] = useState<"catalogue" | "issued">("catalogue");
  const [q, setQ] = useState("");
  const rows = useMemo(() => (books.data ?? []).filter((b) => !q || (b.title + b.author + b.category).toLowerCase().includes(q.toLowerCase())), [books.data, q]);
  const out = issues.data?.filter((i) => !i.returnedOn) ?? [];
  const overdue = out.filter((i) => i.dueOn < TODAY);
  const staff = user?.role !== "STUDENT";

  return (
    <>
      <PageHeader title="Library" subtitle="Catalogue, issue & return, overdue tracking" actions={staff && <Button onClick={() => toast({ kind: "info", title: "Scan a book barcode", description: "Barcode / RFID scanner integration is planned." })}><Plus className="h-4 w-4" /> Issue book</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Titles" value={books.data?.length ?? "–"} icon={<BookOpen className="h-5 w-5" />} />
        <StatCard label="Total copies" value={books.data?.reduce((a, b) => a + b.copies, 0) ?? "–"} icon={<BookCopy className="h-5 w-5" />} accent="violet" />
        <StatCard label="Currently issued" value={out.length} icon={<BookMarked className="h-5 w-5" />} accent="info" />
        <StatCard label="Overdue" value={overdue.length} icon={<TriangleAlert className="h-5 w-5" />} accent="danger" hint="Fine ₹2 per day" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "catalogue", label: "Catalogue" }, { value: "issued", label: "Issued books", count: out.length }]} />
      {tab === "catalogue" ? (
        <>
          <div className="mb-4 max-w-md"><Input icon={<Search className="h-4 w-4" />} placeholder="Search title, author, category…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!books.data ? <Skeleton className="h-96 rounded-2xl" /> : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
              {rows.map((b, i) => (
                <Card key={b.id} hover className="overflow-hidden">
                  <div className={cn("relative flex h-40 flex-col justify-end bg-gradient-to-br p-4 text-white", covers[i % covers.length])}>
                    <span className="absolute inset-y-0 left-3 w-px bg-white/30" />
                    <p className="line-clamp-3 font-display text-base font-bold leading-tight">{b.title}</p>
                    <p className="mt-1 text-xs text-white/80">{b.author}</p>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <Badge>{b.category}</Badge>
                    <span className={cn("text-xs font-semibold", b.available ? "text-success" : "text-danger")}>{b.available}/{b.copies} available</span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <Card className="overflow-x-auto p-2">
          <table className="table-base">
            <thead><tr><th>Book</th><th>Student</th><th>Issued</th><th>Due</th><th>Status</th>{staff && <th />}</tr></thead>
            <tbody>{out.map((i) => {
              const late = i.dueOn < TODAY;
              const days = Math.round((new Date(TODAY).getTime() - new Date(i.dueOn).getTime()) / 864e5);
              return (
                <tr key={i.id}>
                  <td className="font-medium">{i.book}</td><td><p>{i.student}</p><p className="text-xs text-subtle">{i.className}</p></td>
                  <td>{fmtDate(i.issuedOn, { day: "numeric", month: "short" })}</td><td>{fmtDate(i.dueOn, { day: "numeric", month: "short" })}</td>
                  <td>{late ? <Badge tone="danger" dot>{days}d late · ₹{days * 2}</Badge> : <Badge tone="info"><Clock className="h-3 w-3" /> On loan</Badge>}</td>
                  {staff && <td className="text-right"><Button size="sm" variant="outline" onClick={() => { issues.setData(issues.data!.map((x) => (x.id === i.id ? { ...x, returnedOn: TODAY } : x))); toast({ kind: "success", title: "Book returned", description: i.book }); }}><RotateCcw className="h-3.5 w-3.5" /> Return</Button></td>}
                </tr>
              );
            })}</tbody>
          </table>
        </Card>
      )}
    </>
  );
}
