"use client";
import { useState } from "react";
import {
  Building2, Check, CreditCard, Database, Fingerprint, HardDriveDownload, KeyRound, Library, Mail, MapPinned, MessageCircle, Minus, Plus,
  Search, ShieldCheck, Smartphone, UserPlus, Users,
} from "lucide-react";
import { ROLE_LABEL } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Switch, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

type Tab = "school" | "master" | "roles" | "users" | "integrations" | "system";

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("school");
  return (
    <>
      <PageHeader title="Settings" subtitle="School profile, master data, access control and integrations" />
      <Tabs className="mb-5" value={tab} onChange={setTab} items={[
        { value: "school", label: "School profile" }, { value: "master", label: "Master data" }, { value: "roles", label: "Roles & permissions" },
        { value: "users", label: "Users" }, { value: "integrations", label: "Integrations" }, { value: "system", label: "Backup & security" },
      ]} />
      {tab === "school" && <SchoolProfile />}
      {tab === "master" && <MasterData />}
      {tab === "roles" && <RolesMatrix />}
      {tab === "users" && <UsersTab />}
      {tab === "integrations" && <Integrations />}
      {tab === "system" && <SystemTab />}
    </>
  );
}

function SchoolProfile() {
  const toast = useToast();
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-6 lg:col-span-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="School name" className="sm:col-span-2"><Input defaultValue="International Olympiad School" /></Field>
          <Field label="Society / trust"><Input defaultValue="Shivar Education Society" /></Field>
          <Field label="Board"><Select defaultValue="State Board"><option>State Board</option><option>CBSE</option><option>ICSE</option></Select></Field>
          <Field label="UDISE code"><Input defaultValue="2725XXXXXXX" /></Field>
          <Field label="Affiliation no."><Input defaultValue="1130XXX" /></Field>
          <Field label="Address" className="sm:col-span-2"><Input defaultValue="Ankali–Kolhapur Bypass Road, near Jaysingpur Railway Station, Jaysingpur, Tal. Shirol, Dist. Kolhapur, Maharashtra 416101" /></Field>
          <Field label="Phone"><Input defaultValue="+91 2112 22XXXX" /></Field>
          <Field label="Email"><Input defaultValue="office@iosjaysingpur.in" /></Field>
          <Field label="Time zone" hint="All dates and attendance use this zone"><Select><option>Asia/Kolkata (IST, UTC+05:30)</option></Select></Field>
          <Field label="Current academic year"><Select><option>2026-27</option></Select></Field>
        </div>
        <Button className="mt-6" onClick={() => toast({ kind: "success", title: "School profile saved" })}>Save changes</Button>
      </Card>
      <Card className="p-6">
        <p className="label">Logo & branding</p>
        <div className="mt-2 grid h-40 place-items-center rounded-2xl border-2 border-dashed bg-surface-2 text-center text-sm text-muted"><div><Building2 className="mx-auto h-8 w-8 text-subtle" /><p className="mt-2">Drop logo here (PNG/SVG)</p></div></div>
        <p className="label mt-6">Brand colour</p>
        <div className="flex gap-2">{["#3b5bdb", "#13294b", "#16a34a", "#ea580c", "#9333ea"].map((c, i) => <button key={c} className={cn("h-9 w-9 rounded-full ring-offset-2 ring-offset-surface", i === 0 && "ring-2 ring-primary")} style={{ background: c }} aria-label={`Brand colour ${c}`} />)}</div>
      </Card>
    </div>
  );
}

const MASTER: Record<string, string[]> = {
  Religion: ["Hindu", "Jain", "Muslim", "Buddhist", "Christian", "Sikh"], Category: ["General", "OBC", "SC", "ST", "NT", "VJNT", "SBC"],
  Caste: ["Maratha", "Mali", "Dhangar", "Shwetambar", "Digambar", "…"], State: ["Maharashtra", "Karnataka", "Gujarat"], District: ["Kolhapur", "Sangli", "Satara", "Belagavi"],
  Taluka: ["Shirol", "Hatkanangale", "Karveer", "Miraj"], City: ["Jaysingpur", "Kolhapur", "Ichalkaranji", "Sangli", "Shirol"], Bank: ["SBI", "Bank of Maharashtra", "HDFC Bank", "Jaysingpur Urban Co-op Bank"],
  "Payment mode": ["Cash", "UPI", "Card", "Cheque", "Net banking"], Holidays: ["Diwali", "Christmas", "Republic Day", "Gudi Padwa", "Mahavir Jayanti"],
  Department: ["Languages", "Mathematics", "Science", "Social Sciences", "Computer", "Arts & Sports", "Pre-Primary", "Administration", "Accounts"],
  "Teacher designation": ["Principal", "Vice Principal", "HOD", "Senior Teacher", "Teacher", "Assistant Teacher", "Coordinator"], "Blood group": ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"],
  "Leave type": ["Casual", "Sick", "Earned", "Duty", "Maternity"],
};

function MasterData() {
  const toast = useToast();
  const [key, setKey] = useState("Religion");
  const [items, setItems] = useState(MASTER);
  const [v, setV] = useState("");
  const [q, setQ] = useState("");
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card className="p-2">
        <div className="p-2"><Input icon={<Search className="h-4 w-4" />} placeholder="Find list…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {Object.keys(items).filter((k) => k.toLowerCase().includes(q.toLowerCase())).map((k) => (
          <button key={k} onClick={() => setKey(k)} className={cn("flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm", key === k ? "bg-primary-soft font-semibold text-primary" : "hover:bg-surface-2")}>{k}<span className="text-xs text-subtle">{items[k].length}</span></button>
        ))}
      </Card>
      <Card>
        <CardHeader title={key} subtitle="Values used in forms and reports across the system" icon={<Database className="h-4 w-4" />} />
        <form className="flex gap-2 p-5 pb-0" onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; setItems({ ...items, [key]: [...items[key], v.trim()] }); setV(""); toast({ kind: "success", title: `Added to ${key}` }); }}>
          <Input value={v} onChange={(e) => setV(e.target.value)} placeholder={`Add new ${key.toLowerCase()}…`} />
          <Button type="submit"><Plus className="h-4 w-4" /> Add</Button>
        </form>
        <ul className="grid gap-2 p-5 sm:grid-cols-2 xl:grid-cols-3">
          {items[key].map((x, i) => (
            <li key={x + i} className="group flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm">
              <span>{x}</span>
              <button onClick={() => setItems({ ...items, [key]: items[key].filter((_, j) => j !== i) })} className="text-xs font-semibold text-subtle opacity-0 transition hover:text-danger group-hover:opacity-100">Archive</button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const PERMS = ["students:read", "students:write", "guardians:read", "guardians:write", "enrollments:read", "enrollments:write", "academics:read", "academics:write", "subjects:read", "subjects:write", "staff:read", "staff:write", "organization:read", "organization:write", "teaching:read", "teaching:write", "audit:read", "attendance:write", "marks:write", "fees:collect", "results:publish"];
const ROLES: Role[] = ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "STAFF", "PARENT", "STUDENT"];
const DEFAULT: Record<Role, string[]> = {
  SCHOOL_ADMIN: PERMS.filter((p) => !["results:publish"].includes(p)),
  PRINCIPAL: PERMS.filter((p) => p.endsWith(":read")).concat("results:publish"),
  TEACHER: ["students:read", "attendance:write", "marks:write", "teaching:read", "subjects:read"],
  ACCOUNTANT: ["students:read", "fees:collect"],
  STAFF: ["students:read", "students:write", "guardians:read", "guardians:write", "enrollments:read"],
  PARENT: [], STUDENT: [],
};

function RolesMatrix() {
  const toast = useToast();
  const [m, setM] = useState(DEFAULT);
  const toggle = (r: Role, p: string) => { if (r === "SCHOOL_ADMIN") return; setM({ ...m, [r]: m[r].includes(p) ? m[r].filter((x) => x !== p) : [...m[r], p] }); };
  return (
    <Card>
      <CardHeader title="Role permission matrix" subtitle="Access is fail-closed: anything not granted is denied. Parents & students only ever see their linked records." icon={<ShieldCheck className="h-4 w-4" />}
        action={<Button size="sm" onClick={() => toast({ kind: "success", title: "Permissions saved", description: "Changes take effect on next sign-in and are audited." })}>Save</Button>} />
      <div className="mt-4 overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Permission</th>{ROLES.map((r) => <th key={r} className="text-center">{ROLE_LABEL[r]}</th>)}</tr></thead>
          <tbody>{PERMS.map((p) => (
            <tr key={p}>
              <td className="font-mono text-xs font-semibold">{p}</td>
              {ROLES.map((r) => {
                const on = m[r].includes(p);
                return (
                  <td key={r} className="text-center">
                    <button onClick={() => toggle(r, p)} disabled={r === "SCHOOL_ADMIN"} aria-label={`${on ? "Revoke" : "Grant"} ${p} for ${ROLE_LABEL[r]}`}
                      className={cn("mx-auto grid h-7 w-7 place-items-center rounded-lg transition", on ? "bg-success text-white" : "bg-surface-2 text-subtle hover:bg-border", r === "SCHOOL_ADMIN" && "cursor-not-allowed opacity-80")}>
                      {on ? <Check className="h-4 w-4" /> : <Minus className="h-3.5 w-3.5" />}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="border-t px-5 py-3 text-xs text-muted">Teacher access is limited to assigned sections. HOD/Coordinator scopes, the concession threshold and result publication rights await school approval (G08, G09, Q5).</p>
    </Card>
  );
}

const USERS = [
  ["Admin Office", "admin@iosjaysingpur.in", "SCHOOL_ADMIN", "Active", "Today, 08:58"], ["Mrs. Amrita Chougule", "principal@iosjaysingpur.in", "PRINCIPAL", "Active", "Yesterday"],
  ["Rakesh Joshi", "rakesh.joshi@iosjaysingpur.in", "TEACHER", "Active", "Today, 07:42"], ["Pravin Lunawat", "accounts@iosjaysingpur.in", "ACCOUNTANT", "Active", "Today, 09:40"],
  ["Ganesh Phadtare", "office@iosjaysingpur.in", "STAFF", "Active", "2 days ago"], ["Sachin Jadhav", "sachin.jadhav@iosjaysingpur.in", "TEACHER", "Invited", "—"],
  ["Anita Deshmukh", "anita.deshmukh@iosjaysingpur.in", "TEACHER", "Suspended", "3 weeks ago"],
] as const;

function UsersTab() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader title="User accounts" subtitle="Who can sign in, with which role" icon={<Users className="h-4 w-4" />} action={<Button size="sm" onClick={() => setOpen(true)}><UserPlus className="h-4 w-4" /> Invite user</Button>} />
      <div className="mt-4 overflow-x-auto"><table className="table-base">
        <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>MFA</th><th /></tr></thead>
        <tbody>{USERS.map(([n, e, r, s, l]) => (
          <tr key={e}>
            <td><div className="flex items-center gap-2.5"><Avatar name={n} size={32} /><div><p className="font-medium">{n}</p><p className="text-xs text-subtle">{e}</p></div></div></td>
            <td><Badge tone="primary">{ROLE_LABEL[r as Role]}</Badge></td>
            <td><Badge tone={s === "Active" ? "success" : s === "Invited" ? "info" : "danger"} dot>{s}</Badge></td>
            <td className="text-muted">{l}</td>
            <td>{r === "SCHOOL_ADMIN" || r === "PRINCIPAL" ? <Badge tone="success">On</Badge> : <Badge>Off</Badge>}</td>
            <td className="text-right"><Button size="sm" variant="ghost" onClick={() => toast({ kind: "info", title: "Password reset link sent", description: e })}><KeyRound className="h-3.5 w-3.5" /> Reset</Button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <Modal open={open} onClose={() => setOpen(false)} title="Invite a user" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => { setOpen(false); toast({ kind: "success", title: "Invitation sent" }); }}>Send invite</Button></>}>
        <div className="grid gap-4"><Field label="Email"><Input type="email" placeholder="name@iosjaysingpur.in" /></Field><Field label="Role"><Select>{ROLES.map((r) => <option key={r}>{ROLE_LABEL[r]}</option>)}</Select></Field><Field label="Link to staff / guardian record" hint="Required for teacher, parent and student roles"><Input placeholder="Search…" /></Field></div>
      </Modal>
    </Card>
  );
}

function Integrations() {
  const [on, setOn] = useState<Record<string, boolean>>({ email: true, sms: true, whatsapp: false, pg: true, bio: false, gps: false, lib: false, tally: false });
  const list = [
    ["email", "Email", "Transactional email for receipts and notices", Mail], ["sms", "SMS gateway", "DLT-registered sender ID AD-ANKSCH", Smartphone],
    ["whatsapp", "WhatsApp Business", "Notices, fee reminders, absence alerts", MessageCircle], ["pg", "Payment gateway", "UPI, cards, net banking for online fees", CreditCard],
    ["bio", "Biometric / RFID attendance", "Auto-mark staff & student attendance", Fingerprint], ["gps", "Transport GPS", "Live bus location for parents", MapPinned],
    ["lib", "Library barcode", "Issue/return by barcode scan", Library], ["tally", "Accounting (Tally) export", "Day book export for accounts & payroll", HardDriveDownload],
  ] as const;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {list.map(([k, t, d, I]) => (
        <Card key={k} className="flex flex-col p-5">
          <div className="flex items-start justify-between"><span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-soft text-primary"><I className="h-5 w-5" /></span><Switch checked={on[k]} onChange={(v) => setOn({ ...on, [k]: v })} label={t} /></div>
          <p className="mt-4 font-semibold">{t}</p><p className="mt-1 flex-1 text-sm text-muted">{d}</p>
          <div className="mt-4">{on[k] ? <Badge tone="success" dot>Connected</Badge> : <Badge>Not connected</Badge>}</div>
        </Card>
      ))}
    </div>
  );
}

function SystemTab() {
  const toast = useToast();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="font-display font-semibold">Backups</h3>
        <ul className="mt-4 space-y-2 text-sm">{["Today 02:00 · 412 MB", "Yesterday 02:00 · 410 MB", "5 Nov 02:00 · 409 MB"].map((b) => <li key={b} className="flex items-center justify-between rounded-xl border p-3"><span>{b}</span><Badge tone="success">Verified</Badge></li>)}</ul>
        <Button className="mt-4" variant="outline" onClick={() => toast({ kind: "info", title: "Backup started", description: "You will be notified when it completes." })}><HardDriveDownload className="h-4 w-4" /> Back up now</Button>
      </Card>
      <Card className="p-5">
        <h3 className="font-display font-semibold">Security policy</h3>
        <div className="mt-4 divide-y text-sm">
          {[["Require MFA for admins & principal", true], ["Lock account after 5 failed sign-ins", true], ["Auto sign-out after 30 min idle", true], ["Allow parent app sign-in with OTP", false]].map(([l, v]) => (
            <div key={l as string} className="flex items-center justify-between py-3"><span>{l as string}</span><Switch checked={v as boolean} onChange={() => toast({ kind: "info", title: "Policy change requires founder approval" })} label={l as string} /></div>
          ))}
        </div>
      </Card>
    </div>
  );
}
