import { Badge } from "./index";

export const gradeOf = (pc: number) => (pc >= 91 ? "A1" : pc >= 81 ? "A2" : pc >= 71 ? "B1" : pc >= 61 ? "B2" : pc >= 51 ? "C1" : pc >= 41 ? "C2" : pc >= 33 ? "D" : "E");

export function FeeStatusBadge({ s }: { s: "PAID" | "PARTIAL" | "PENDING" | "OVERDUE" }) {
  const t = { PAID: "success", PARTIAL: "info", PENDING: "warning", OVERDUE: "danger" } as const;
  return <Badge tone={t[s]} dot>{s.charAt(0) + s.slice(1).toLowerCase()}</Badge>;
}
