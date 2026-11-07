"use client";
import { useMemo, useState } from "react";
import { Download, Lock, Search } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { AuditEvent } from "@/lib/types";
import { downloadCsv, fmtDate, fmtTime } from "@/lib/utils";
import { Avatar, Badge, Button, Card, Input, PageHeader, Select, TableSkeleton, type Tone } from "@/components/ui";

const TONE: Record<AuditEvent["action"], Tone> = { CREATE: "success", UPDATE: "info", ARCHIVE: "warning", LOGIN: "neutral", APPROVE: "success", REJECT: "danger", PRINT: "violet", PAYMENT: "primary" };

export default function AuditPage() {
  const list = useApi(() => api.audit.list());
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const rows = useMemo(() => (list.data ?? []).filter((a) => (!action || a.action === action) && (!q || (a.summary + a.actor + a.entity).toLowerCase().includes(q.toLowerCase()))), [list.data, q, action]);
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Append-only record of every change — written in the same transaction as the change itself"
        actions={<Button variant="outline" onClick={() => downloadCsv("audit-log.csv", rows.map((r) => ({ time: r.at, actor: r.actor, action: r.action, entity: r.entity, summary: r.summary, ip: r.ip })))}><Download className="h-4 w-4" /> Export</Button>} />
      <Card>
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
          <div className="flex-1"><Input icon={<Search className="h-4 w-4" />} placeholder="Search actor, entity or summary…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select value={action} onChange={(e) => setAction(e.target.value)} className="sm:w-48" aria-label="Action"><option value="">All actions</option>{Object.keys(TONE).map((a) => <option key={a}>{a}</option>)}</Select>
        </div>
        <p className="flex items-center gap-2 border-b bg-surface-2 px-4 py-2.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" /> Entries cannot be edited or deleted. Personal identifiers in payloads are masked for non-admin viewers.</p>
        {!list.data ? <TableSkeleton /> : (
          <div className="overflow-x-auto"><table className="table-base">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Summary</th><th>IP</th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap"><p className="font-medium">{fmtDate(a.at.slice(0, 10), { day: "numeric", month: "short" })}</p><p className="text-xs text-subtle">{fmtTime(a.at)}</p></td>
                <td><div className="flex items-center gap-2"><Avatar name={a.actor} size={28} /><span className="whitespace-nowrap">{a.actor}</span></div></td>
                <td><Badge tone={TONE[a.action]}>{a.action}</Badge></td>
                <td className="font-mono text-xs">{a.entity}</td>
                <td className="min-w-[280px]">{a.summary}</td>
                <td className="font-mono text-xs text-subtle">{a.ip}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
