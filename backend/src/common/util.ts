import { randomBytes } from "node:crypto";

/** New primary key with a readable prefix, e.g. newId("stu") → "stu-k3x9…". */
export const newId = (prefix: string) => `${prefix}-${randomBytes(9).toString("base64url")}`;

/** Today's date (YYYY-MM-DD) in the school's timezone. */
export function todayIn(tz = "Asia/Kolkata", now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const addDays = (s: string, n: number) => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export const MAX_PAGE_SIZE = 10000;

export function pageOf<T>(items: T[], page = 1, pageSize = 25): Paged<T> {
  const p = Math.max(1, page), s = Math.min(MAX_PAGE_SIZE, Math.max(1, pageSize));
  return { items: items.slice((p - 1) * s, p * s), total: items.length, page: p, pageSize: s };
}

export const round1 = (n: number) => +n.toFixed(1);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** "Class 10" + "A" → "Class 10 - A" (the frontend's section label). */
export const sectionLabel = (gradeName?: string | null, sectionName?: string | null) =>
  gradeName && sectionName ? `${gradeName} - ${sectionName}` : "—";

/** Attendance percentage: present and late count fully, half-day counts half. */
export function attendancePct(p: number, l: number, h: number, total: number) {
  return total ? round1((100 * (p + l + 0.5 * h)) / total) : 100;
}
