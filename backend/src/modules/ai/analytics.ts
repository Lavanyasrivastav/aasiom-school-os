/**
 * Pure, database-free logic behind the AI features: pattern detection, scoring, matching and the
 * timetable solver. Kept separate so each piece can be tested on its own and so none of it needs a model.
 */
import { addDays } from "../../common/util";

/* ------------------------------------------------------------------ attendance patterns */

export interface Mark { date: string; mark: "P" | "A" | "L" | "H" }
export interface AttendanceFinding { kind: "WEEKDAY_PATTERN" | "SUDDEN_DROP" | "ABSENCE_STREAK"; severity: "info" | "warn"; detail: string }
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
const presentWeight = (m: Mark["mark"]) => (m === "A" ? 0 : m === "H" ? 0.5 : 1);

/** Looks for a child absent on the same weekday again and again, a sudden fall, or a run of absences. */
export function detectAttendancePatterns(marks: Mark[]): AttendanceFinding[] {
  const m = [...marks].sort((a, b) => a.date.localeCompare(b.date));
  const out: AttendanceFinding[] = [];
  if (m.length < 10) return out;

  const absences = m.filter((x) => x.mark === "A");
  if (absences.length >= 3) {
    const perDay = new Array<number>(7).fill(0), opportunities = new Array<number>(7).fill(0);
    for (const x of m) { opportunities[weekday(x.date)]++; if (x.mark === "A") perDay[weekday(x.date)]++; }
    for (let d = 0; d < 7; d++) {
      if (perDay[d] >= 3 && perDay[d] / absences.length >= 0.6 && perDay[d] / Math.max(1, opportunities[d]) >= 0.4) {
        out.push({ kind: "WEEKDAY_PATTERN", severity: "warn", detail: `Absent on ${perDay[d]} of ${opportunities[d]} ${WEEKDAYS[d]}s (${Math.round((100 * perDay[d]) / absences.length)}% of all absences)` });
      }
    }
  }

  if (m.length >= 15) {
    const recent = m.slice(-7), before = m.slice(0, -7);
    const pct = (xs: Mark[]) => (100 * xs.reduce((a, x) => a + presentWeight(x.mark), 0)) / xs.length;
    const r = pct(recent), b = pct(before);
    if (b >= 85 && r <= b - 30) out.push({ kind: "SUDDEN_DROP", severity: "warn", detail: `Attendance fell from ${Math.round(b)}% to ${Math.round(r)}% over the last ${recent.length} school days` });
  }

  let run = 0;
  for (let i = m.length - 1; i >= 0 && m[i].mark === "A"; i--) run++;
  if (run >= 3) out.push({ kind: "ABSENCE_STREAK", severity: "warn", detail: `Absent for the last ${run} school days in a row` });
  return out;
}

/* ------------------------------------------------------------------ fee follow-up */

export interface FeeHistory { openOutstanding: number; oldestOverdueDays: number; openInvoices: number; latePaidCount: number; paidOnTimeCount: number }
export interface FeeRisk { score: number; level: "HIGH" | "MEDIUM" | "LOW"; reasons: string[] }

/**
 * A transparent score, not a trained model: the school can read exactly why a family is listed.
 * 0 to 100, from how overdue the oldest invoice is, how many are open, and past late payments.
 */
export function scoreFeeRisk(h: FeeHistory): FeeRisk {
  const reasons: string[] = [];
  let score = 0;
  if (h.oldestOverdueDays > 0) {
    const s = Math.min(45, 10 + h.oldestOverdueDays * 0.75);
    score += s; reasons.push(`Oldest invoice ${h.oldestOverdueDays} day${h.oldestOverdueDays === 1 ? "" : "s"} overdue`);
  }
  if (h.openInvoices > 1) { score += Math.min(20, (h.openInvoices - 1) * 10); reasons.push(`${h.openInvoices} invoices open`); }
  const history = h.latePaidCount + h.paidOnTimeCount;
  if (h.latePaidCount > 0) {
    const share = history ? h.latePaidCount / history : 1;
    score += Math.min(30, 10 + share * 20); reasons.push(`Paid late ${h.latePaidCount} of ${history} time${history === 1 ? "" : "s"} before`);
  } else if (history >= 2 && h.oldestOverdueDays > 0) {
    score -= 10; reasons.push("Usually pays on time");
  }
  if (h.oldestOverdueDays <= 0 && h.latePaidCount > 0 && h.openInvoices > 0) reasons.push("Not yet due, but has paid late before");
  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, level: score >= 60 ? "HIGH" : score >= 30 ? "MEDIUM" : "LOW", reasons };
}

/* ------------------------------------------------------------------ competency matching */

const STOP = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "at", "is", "was", "he", "she", "they", "his", "her", "their", "with", "for", "by", "as", "it", "this", "that", "from", "today", "during", "while", "when", "very", "also", "can", "could", "did", "does", "able", "child"]);
const stem = (w: string) => w.replace(/(ing|ed|es|s|ly)$/, "");
const tokens = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map(stem);

export interface CompetencyLite { id: string; code: string; domain: string; text: string }
export interface CompetencySuggestion extends CompetencyLite { score: number }

/** Keyword overlap between an observation note and each competency of the learner's stage. Highest first. */
export function matchCompetencies(note: string, comps: CompetencyLite[], limit = 3): CompetencySuggestion[] {
  const n = new Set(tokens(note));
  if (!n.size) return [];
  return comps.map((c) => {
    const ct = tokens(c.text), dt = tokens(c.domain);
    const hit = ct.filter((t) => n.has(t)).length, domainHit = dt.filter((t) => n.has(t)).length;
    const score = ct.length ? (hit + 0.5 * domainHit) / Math.sqrt(ct.length) : 0;
    return { ...c, score: Math.round(score * 100) / 100 };
  }).filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ------------------------------------------------------------------ timetable solver */

export interface Lesson { sectionId: string; subjectId: string; staffId: string | null; perWeek: number }
export interface Slot { sectionId: string; day: number; period: number; subjectId: string; staffId: string | null }
export interface TimetableResult { slots: Slot[]; unplaced: { sectionId: string; subjectId: string; missing: number }[]; placed: number; demand: number }

/** Small seeded PRNG so a proposal is reproducible. */
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * Greedy placement with random restarts. Hard rules: one lesson per section per slot, a teacher is never in two
 * sections at once (including slots already fixed elsewhere), a teacher teaches at most `maxTeacherPerDay` periods a day.
 * Soft rules: a subject appears at most twice a day, spread across the week, and not in the same period every day.
 */
export function buildTimetable(lessons: Lesson[], opts: { days: number; periods: number; busy?: Slot[]; maxTeacherPerDay?: number; restarts?: number; seed?: number }): TimetableResult {
  const { days, periods } = opts, maxT = opts.maxTeacherPerDay ?? periods - 1;
  const demand = lessons.reduce((a, l) => a + l.perWeek, 0);
  let best: TimetableResult | undefined;
  for (let attempt = 0; attempt < (opts.restarts ?? 25); attempt++) {
    const rand = rng((opts.seed ?? 7) + attempt * 977);
    const teacherBusy = new Set<string>(), teacherDay = new Map<string, number>();
    for (const b of opts.busy ?? []) if (b.staffId) { teacherBusy.add(`${b.staffId}|${b.day}|${b.period}`); const k = `${b.staffId}|${b.day}`; teacherDay.set(k, (teacherDay.get(k) ?? 0) + 1); }
    const sectionBusy = new Set<string>();
    const subjectDay = new Map<string, number>(), subjectPeriods = new Map<string, Set<number>>();
    const slots: Slot[] = [], missing = new Map<string, number>();

    // Most constrained first: big weekly loads and teachers who teach a lot.
    const load = new Map<string, number>();
    for (const l of lessons) if (l.staffId) load.set(l.staffId, (load.get(l.staffId) ?? 0) + l.perWeek);
    const order = lessons.flatMap((l) => Array.from({ length: l.perWeek }, () => l))
      .map((l) => ({ l, k: (l.staffId ? load.get(l.staffId)! : 0) + rand() * 6 })).sort((a, b) => b.k - a.k).map((x) => x.l);

    for (const l of order) {
      let bestSlot: { d: number; p: number; cost: number } | undefined;
      for (let d = 0; d < days; d++) for (let p = 0; p < periods; p++) {
        if (sectionBusy.has(`${l.sectionId}|${d}|${p}`)) continue;
        if (l.staffId && teacherBusy.has(`${l.staffId}|${d}|${p}`)) continue;
        if (l.staffId && (teacherDay.get(`${l.staffId}|${d}`) ?? 0) >= maxT) continue;
        const sd = subjectDay.get(`${l.sectionId}|${l.subjectId}|${d}`) ?? 0;
        if (sd >= 2) continue;
        const used = subjectPeriods.get(`${l.sectionId}|${l.subjectId}`);
        const cost = sd * 10 + (used?.has(p) ? 3 : 0) + (l.staffId ? (teacherDay.get(`${l.staffId}|${d}`) ?? 0) * 0.5 : 0) + p * 0.05 + rand();
        if (!bestSlot || cost < bestSlot.cost) bestSlot = { d, p, cost };
      }
      if (!bestSlot) { const k = `${l.sectionId}|${l.subjectId}`; missing.set(k, (missing.get(k) ?? 0) + 1); continue; }
      const { d, p } = bestSlot;
      slots.push({ sectionId: l.sectionId, day: d, period: p, subjectId: l.subjectId, staffId: l.staffId });
      sectionBusy.add(`${l.sectionId}|${d}|${p}`);
      if (l.staffId) { teacherBusy.add(`${l.staffId}|${d}|${p}`); teacherDay.set(`${l.staffId}|${d}`, (teacherDay.get(`${l.staffId}|${d}`) ?? 0) + 1); }
      const sdk = `${l.sectionId}|${l.subjectId}|${d}`; subjectDay.set(sdk, (subjectDay.get(sdk) ?? 0) + 1);
      const pk = `${l.sectionId}|${l.subjectId}`; if (!subjectPeriods.has(pk)) subjectPeriods.set(pk, new Set()); subjectPeriods.get(pk)!.add(p);
    }
    const result: TimetableResult = {
      slots, demand, placed: slots.length,
      unplaced: [...missing].map(([k, n]) => { const [sectionId, subjectId] = k.split("|"); return { sectionId, subjectId, missing: n }; }),
    };
    if (!best || result.placed > best.placed) best = result;
    if (result.placed === demand) break;
  }
  return best ?? { slots: [], unplaced: [], placed: 0, demand };
}

/** Default weekly periods by subject kind when the school has not set its own. */
export const DEFAULT_PERIODS: Record<string, number> = { CORE: 5, LANGUAGE: 4, ELECTIVE: 2, ACTIVITY: 2 };

/* ------------------------------------------------------------------ library */

export interface BookLite { id: string; title: string; author: string; category: string; available: number }
export interface BookRec extends BookLite { score: number; reasons: string[] }

/** Next-book suggestions from what the child borrowed and what classmates borrowed. */
export function recommendBooks(candidates: BookLite[], borrowed: BookLite[], peerBorrowCounts: Map<string, number>, limit = 5): BookRec[] {
  const cat = new Map<string, number>(), auth = new Map<string, number>();
  for (const b of borrowed) { cat.set(b.category, (cat.get(b.category) ?? 0) + 1); auth.set(b.author, (auth.get(b.author) ?? 0) + 1); }
  const seen = new Set(borrowed.map((b) => b.id));
  const maxPeer = Math.max(1, ...peerBorrowCounts.values());
  return candidates.filter((b) => !seen.has(b.id) && b.available > 0).map((b) => {
    const reasons: string[] = [];
    let score = 0;
    const c = cat.get(b.category) ?? 0, a = auth.get(b.author) ?? 0, p = peerBorrowCounts.get(b.id) ?? 0;
    if (c) { score += 3 * c; reasons.push(`Likes ${b.category} (${c} borrowed)`); }
    if (a) { score += 4 * a; reasons.push(`More by ${b.author}`); }
    if (p) { score += (2 * p) / maxPeer; reasons.push("Popular with classmates"); }
    if (!borrowed.length && !p) reasons.push("Available now");
    return { ...b, score: Math.round(score * 10) / 10, reasons };
  }).sort((x, y) => y.score - x.score || x.title.localeCompare(y.title)).slice(0, limit);
}

/* ------------------------------------------------------------------ parent assistant intents */

export type ParentIntent = "FEE_DUE" | "NEXT_HOLIDAY" | "HOMEWORK_TODAY" | "DOCUMENT_STATUS" | "ATTENDANCE";
const INTENT_WORDS: [ParentIntent, RegExp][] = [
  ["FEE_DUE", /\b(fees?|dues?|pending|payment|pay|invoice|balance|installment)\b|फी|फीस|शुल्क|थकबाकी|देय|भरणा/i],
  ["NEXT_HOLIDAY", /\b(holiday|holidays|vacation|off day|school (off|closed)|break)\b|सुट्टी|सुट्ट्या|अवकाश/i],
  ["HOMEWORK_TODAY", /\b(homework|home work|assignment|hw)\b|गृहपाठ|होमवर्क/i],
  ["DOCUMENT_STATUS", /\b(document|certificate|tc|transfer|bonafide|request)\b|कागदपत्र|प्रमाणपत्र|दाखला/i],
  ["ATTENDANCE", /\b(attendance|absent|present|leave)\b|उपस्थिती|गैरहजर|हजेरी/i],
];
export function detectParentIntent(q: string): ParentIntent | undefined {
  return INTENT_WORDS.find(([, re]) => re.test(q))?.[0];
}

/* ------------------------------------------------------------------ plain-question reports */

export type ReportIntent = "ATTENDANCE_BY_SECTION" | "FEES_OUTSTANDING_BY_GRADE" | "FEES_COLLECTED" | "ABSENT_TODAY" | "ENROLMENT_BY_GRADE" | "OVERDUE_FAMILIES";
export interface ReportPlan { intent: ReportIntent; gradeName?: string; from?: string; to?: string; order: "asc" | "desc"; limit: number }

/** Resolves words like "this month" to a date range. */
export function periodRange(q: string, today: string): { from: string; to: string; label: string } {
  const [y, m] = today.split("-").map(Number);
  const first = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const lastOf = (yy: number, mm: number) => addDays(first(mm === 12 ? yy + 1 : yy, mm === 12 ? 1 : mm + 1), -1);
  if (/last month|previous month|मागील महिना/i.test(q)) { const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y; return { from: first(py, pm), to: lastOf(py, pm), label: "last month" }; }
  if (/this week|आठवडा/i.test(q)) return { from: addDays(today, -6), to: today, label: "the last 7 days" };
  if (/today|आज/i.test(q)) return { from: today, to: today, label: "today" };
  if (/this (year|term)|year to date/i.test(q)) return { from: first(m >= 4 ? y : y - 1, 4), to: today, label: "this academic year" };
  return { from: first(y, m), to: today, label: "this month" };
}

/** Rule-based reading of a plain question. Used on its own when AI is off, and to check the model's reading otherwise. */
export function parseReportQuestion(q: string, today: string): ReportPlan | undefined {
  const t = q.toLowerCase();
  const grade = q.match(/\b(?:class|grade|std|standard)\s*(\d{1,2})\b/i)?.[1] ?? (/\bnursery\b/i.test(q) ? "Nursery" : /\bl\.?kg\b/i.test(q) ? "LKG" : /\bu\.?kg\b/i.test(q) ? "UKG" : undefined);
  const gradeName = grade ? (/^\d+$/.test(grade) ? `Class ${grade}` : grade) : undefined;
  const per = periodRange(q, today);
  const order: "asc" | "desc" = /\b(highest|best|most|top|maximum)\b/.test(t) ? "desc" : "asc";
  const base = { gradeName, from: per.from, to: per.to, order, limit: 10 };
  if (/\b(absent|absentees)\b/.test(t) && /\btoday\b/.test(t)) return { intent: "ABSENT_TODAY", ...base };
  if (/\b(attendance|present|absent)\b/.test(t)) return { intent: "ATTENDANCE_BY_SECTION", ...base };
  if (/\b(collect|collected|collection|received|paid)\b/.test(t) && /\bfee|fees|payment|money|amount\b/.test(t)) return { intent: "FEES_COLLECTED", ...base };
  if (/\b(overdue|late|defaulter|defaulters|not paid|unpaid)\b/.test(t)) return /famil|student|who|list/.test(t) ? { intent: "OVERDUE_FAMILIES", ...base, order: "desc" } : { intent: "FEES_OUTSTANDING_BY_GRADE", ...base, order: "desc" };
  if (/\b(fee|fees|outstanding|pending|due|dues|balance)\b/.test(t)) return { intent: "FEES_OUTSTANDING_BY_GRADE", ...base, order: "desc" };
  if (/\b(enrol|enroll|strength|how many students|students per|admissions?)\b/.test(t)) return { intent: "ENROLMENT_BY_GRADE", ...base, order: "desc" };
  return undefined;
}
