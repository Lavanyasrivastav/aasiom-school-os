import { describe, it } from "node:test";
import { expect } from "expect";
import { buildTimetable, detectAttendancePatterns, detectParentIntent, type Mark, matchCompetencies, parseReportQuestion, periodRange, recommendBooks, scoreFeeRisk } from "../src/modules/ai/analytics";
import { Pseudonymizer, sanitizeExtracted, scanOutput } from "../src/modules/ai/safety";

/** School days only (Mon to Sat), starting from a Monday. */
function days(n: number, start = "2026-09-07") {
  const out: string[] = [];
  for (let i = 0; out.length < n; i++) { const d = new Date(Date.parse(start + "T00:00:00Z") + i * 86_400_000); if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10)); }
  return out;
}

describe("attendance patterns", () => {
  it("finds a child absent on the same weekday", () => {
    const m: Mark[] = days(36).map((date) => ({ date, mark: new Date(date + "T00:00:00Z").getUTCDay() === 1 ? "A" : "P" }));
    const f = detectAttendancePatterns(m);
    expect(f.some((x) => x.kind === "WEEKDAY_PATTERN" && /Monday/.test(x.detail))).toBe(true);
  });
  it("finds a sudden drop and a streak", () => {
    const ds = days(30);
    const m: Mark[] = ds.map((date, i) => ({ date, mark: i >= 23 ? "A" : "P" }));
    const kinds = detectAttendancePatterns(m).map((x) => x.kind);
    expect(kinds).toContain("SUDDEN_DROP");
    expect(kinds).toContain("ABSENCE_STREAK");
  });
  it("stays quiet for a regular child and for too little data", () => {
    expect(detectAttendancePatterns(days(30).map((date) => ({ date, mark: "P" as const })))).toEqual([]);
    expect(detectAttendancePatterns(days(5).map((date) => ({ date, mark: "A" as const })))).toEqual([]);
    const scattered: Mark[] = days(30).map((date, i) => ({ date, mark: i % 9 === 0 ? "A" : "P" }));
    expect(detectAttendancePatterns(scattered).some((f) => f.kind === "WEEKDAY_PATTERN")).toBe(false);
  });
});

describe("fee risk", () => {
  it("scores late and overdue families above steady ones and explains why", () => {
    const high = scoreFeeRisk({ openOutstanding: 9000, oldestOverdueDays: 50, openInvoices: 3, latePaidCount: 2, paidOnTimeCount: 0 });
    const low = scoreFeeRisk({ openOutstanding: 3000, oldestOverdueDays: 3, openInvoices: 1, latePaidCount: 0, paidOnTimeCount: 4 });
    expect(high.level).toBe("HIGH");
    expect(low.level).toBe("LOW");
    expect(high.score).toBeGreaterThan(low.score);
    expect(high.reasons.length).toBeGreaterThanOrEqual(3);
    expect(high.score).toBeLessThanOrEqual(100);
  });
});

describe("competency matching", () => {
  const comps = [
    { id: "1", code: "A1", domain: "Physical", text: "Runs, jumps and balances with control" },
    { id: "2", code: "B1", domain: "Language", text: "Listens to and retells simple stories" },
    { id: "3", code: "C1", domain: "Numeracy", text: "Counts objects up to twenty" },
  ];
  it("ranks the competency a note relates to", () => {
    expect(matchCompetencies("Listened to the story of the crow and retells it to friends", comps)[0].code).toBe("B1");
    expect(matchCompetencies("counted twenty beads correctly", comps)[0].code).toBe("C1");
    expect(matchCompetencies("zzz", comps)).toEqual([]);
  });
});

describe("timetable builder", () => {
  it("never puts a teacher in two rooms, honours busy slots and the per-day limit", () => {
    const lessons = [
      { sectionId: "s1", subjectId: "math", staffId: "t1", perWeek: 5 }, { sectionId: "s2", subjectId: "math", staffId: "t1", perWeek: 5 },
      { sectionId: "s1", subjectId: "eng", staffId: "t2", perWeek: 4 }, { sectionId: "s2", subjectId: "eng", staffId: "t2", perWeek: 4 },
      { sectionId: "s1", subjectId: "art", staffId: "t3", perWeek: 2 }, { sectionId: "s2", subjectId: "art", staffId: "t3", perWeek: 2 },
    ];
    const r = buildTimetable(lessons, { days: 6, periods: 7, busy: [{ sectionId: "other", day: 0, period: 0, subjectId: "x", staffId: "t1" }] });
    expect(r.placed).toBe(r.demand);
    const seen = new Set<string>(), sec = new Set<string>(), perDay = new Map<string, number>();
    for (const s of r.slots) {
      expect(seen.has(`${s.staffId}|${s.day}|${s.period}`)).toBe(false); seen.add(`${s.staffId}|${s.day}|${s.period}`);
      expect(sec.has(`${s.sectionId}|${s.day}|${s.period}`)).toBe(false); sec.add(`${s.sectionId}|${s.day}|${s.period}`);
      perDay.set(`${s.sectionId}|${s.subjectId}|${s.day}`, (perDay.get(`${s.sectionId}|${s.subjectId}|${s.day}`) ?? 0) + 1);
    }
    expect(r.slots.some((s) => s.staffId === "t1" && s.day === 0 && s.period === 0)).toBe(false);
    expect([...perDay.values()].every((n) => n <= 2)).toBe(true);
  });
  it("reports what it could not place instead of breaking a rule", () => {
    const r = buildTimetable([{ sectionId: "s1", subjectId: "m", staffId: "t1", perWeek: 10 }, { sectionId: "s2", subjectId: "m", staffId: "t1", perWeek: 10 }], { days: 2, periods: 4, maxTeacherPerDay: 3 });
    expect(r.placed).toBeLessThan(r.demand);
    expect(r.unplaced.length).toBeGreaterThan(0);
  });
});

describe("library recommendations", () => {
  it("prefers the child's favourite category and author, skips books already read and unavailable ones", () => {
    const b = (id: string, category: string, author: string, available = 1) => ({ id, title: id, author, category, available });
    const recs = recommendBooks([b("a", "Adventure", "X"), b("b", "Science", "Y"), b("c", "Adventure", "Z"), b("d", "Adventure", "X", 0), b("e", "Adventure", "Q")], [b("e", "Adventure", "Q"), b("f", "Adventure", "X")], new Map([["c", 3]]));
    expect(recs.map((r) => r.id)).not.toContain("e");
    expect(recs.map((r) => r.id)).not.toContain("d");
    expect(recs[0].id).toBe("a");
    expect(recs[0].reasons.join(" ")).toMatch(/Adventure/);
  });
});

describe("parent intents and report questions", () => {
  it("understands English and Marathi", () => {
    expect(detectParentIntent("What is the fee due?")).toBe("FEE_DUE");
    expect(detectParentIntent("आज गृहपाठ काय आहे")).toBe("HOMEWORK_TODAY");
    expect(detectParentIntent("पुढची सुट्टी कधी")).toBe("NEXT_HOLIDAY");
    expect(detectParentIntent("hello")).toBeUndefined();
  });
  it("turns a plain question into a fixed report plan", () => {
    const p = parseReportQuestion("Which Class 5 section has the lowest attendance this month?", "2026-11-20")!;
    expect(p).toMatchObject({ intent: "ATTENDANCE_BY_SECTION", gradeName: "Class 5", order: "asc", from: "2026-11-01", to: "2026-11-20" });
    expect(parseReportQuestion("fees collected last month", "2026-01-10")).toMatchObject({ intent: "FEES_COLLECTED", from: "2025-12-01", to: "2025-12-31" });
    expect(parseReportQuestion("what is the weather", "2026-11-20")).toBeUndefined();
    expect(periodRange("today", "2026-11-20").from).toBe("2026-11-20");
  });
});

describe("safety helpers", () => {
  it("swaps names for codes and back", () => {
    const px = new Pseudonymizer();
    const c = px.add("Aarav Sharma", "CHILD");
    expect(px.encode("Aarav shared toys; Sharma smiled.")).toBe(`${c} shared toys; ${c} smiled.`);
    expect(px.decode(`${c} did well`)).toBe("Aarav did well");
    expect(px.encode("Aaravind is different")).toBe("Aaravind is different");
  });
  it("flags diagnoses, marks and leftover codes but not ordinary text", () => {
    expect(scanOutput("He may have dyslexia.").length).toBe(1);
    expect(scanOutput("She scored 85% in the test.").length).toBe(1);
    expect(scanOutput("CHILD_1 likes drawing.").length).toBe(1);
    expect(scanOutput("Aarav enjoys building with blocks and works well with friends.")).toEqual([]);
    expect(scanOutput("Answer all questions. Each carries 2 marks.", { marks: true })).toEqual([]);
  });
  it("cleans text read out of uploaded files", () => {
    expect(sanitizeExtracted("A <script>x</script>\u0000 B")).toBe("A script x /script B");
    expect(sanitizeExtracted("x".repeat(500)).length).toBe(200);
  });
});
