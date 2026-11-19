import { count } from "drizzle-orm";
import { hashPassword } from "../../modules/auth/password";
import type { Db } from "../db";
import * as T from "../schema";
import * as D from "./data";
import { seedSrs } from "./srs";

export const SCHOOL_ID = "sch-aasiom";

export interface SeedOptions {
  /** Password for every demo account. */
  password: string;
  /** Limit attendance history to the last N school days (tests use a small number). Default: whole year. */
  attendanceDays?: number;
}

/** Demo sign-in accounts, one per role (mirrors the frontend's demo users). */
export function demoAccounts() {
  const kid = D.students[300] ?? D.students[0];
  const sib = D.students.find((s) => s.id !== kid.id && s.fullName.split(" ")[1] === kid.fullName.split(" ")[1]) ?? D.students[10];
  const father = D.links.find((l) => l.studentId === kid.id && l.relationship === "FATHER")!;
  const fatherName = D.guardians.find((g) => g.id === father.guardianId)!.fullName;
  return [
    { id: "u-admin", email: "admin@aasiom.in", name: "Admin Office", role: "SCHOOL_ADMIN", title: "School Administrator" },
    { id: "u-principal", email: "principal@aasiom.in", name: "Mrs. Meera Kulkarni", role: "PRINCIPAL", title: "Principal", staffId: "st-001" },
    { id: "u-teacher", email: "rakesh.joshi@aasiom.in", name: "Rakesh Joshi", role: "TEACHER", title: "HOD Mathematics", staffId: "st-004" },
    { id: "u-acc", email: "accounts@aasiom.in", name: "Pravin Lunawat", role: "ACCOUNTANT", title: "Accountant", staffId: "st-022" },
    { id: "u-staff", email: "office@aasiom.in", name: "Ganesh Phadtare", role: "STAFF", title: "Office Clerk", staffId: "st-024" },
    { id: "u-parent", email: "parent@mail.com", name: fatherName, role: "PARENT", title: "Parent", studentIds: [kid.id, sib.id] },
    { id: "u-student", email: "student@aasiom.in", name: kid.fullName, role: "STUDENT", title: "Student", studentIds: [kid.id] },
  ] as const satisfies readonly { id: string; email: string; name: string; role: (typeof T.schoolRole.enumValues)[number]; title: string; staffId?: string; studentIds?: string[] }[];
}

async function batch<R>(rows: R[], size: number, insert: (chunk: R[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

/** Deterministic staff attendance (~95% present). */
function staffMark(staffId: string, date: string): "P" | "A" | "L" {
  let x = 2166136261;
  for (const c of staffId + date) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; }
  const h = ((x ^ (x >>> 13)) >>> 0) / 4294967296;
  return h < 0.94 ? "P" : h < 0.96 ? "L" : "A";
}

/** Loads the synthetic school into an empty database. */
export async function seed(db: Db, opts: SeedOptions) {
  const [{ n }] = await db.select({ n: count() }).from(T.schools);
  if (Number(n) > 0) throw new Error("Database already has data. Run `npm run db:reset` first.");
  const sid = SCHOOL_ID;
  const withSchool = <R extends object>(rows: R[]) => rows.map((r) => ({ ...r, schoolId: sid }));
  const enrollmentOf = new Map(D.enrollments.map((e) => [e.studentId, e]));

  await db.transaction(async (tx) => {
    await tx.insert(T.schools).values({ id: sid, code: "AASIOM", name: "Aasiom" });
    await tx.insert(T.academicYears).values(withSchool(D.academicYears.map((y) => ({ ...y, isCurrent: !!y.isCurrent }))));
    await tx.insert(T.grades).values(withSchool(D.grades));
    await tx.insert(T.sections).values(withSchool(D.sections));
    await tx.insert(T.subjects).values(withSchool(D.subjects));
    await tx.insert(T.departments).values(withSchool(D.departments));
    await tx.insert(T.designations).values(withSchool(D.designations));
    await tx.insert(T.staff).values(withSchool(D.staff));

    // Category/religion from the mock dataset are dropped on purpose (SRS 3.3).
    await batch(D.students, 500, (c) => tx.insert(T.students).values(c.map((s) => ({
      id: s.id, schoolId: sid, fullName: s.fullName, admissionNumber: s.admissionNumber, dateOfBirth: s.dateOfBirth, gender: s.gender,
      bloodGroup: s.bloodGroup, address: s.address, city: s.city, admissionDate: s.admissionDate, status: s.status,
    }))));
    await batch(D.guardians, 1000, (c) => tx.insert(T.guardians).values(withSchool(c)));
    await batch(D.links, 1000, (c) => tx.insert(T.studentGuardians).values(withSchool(c)));
    await batch(D.enrollments, 1000, (c) => tx.insert(T.enrollments).values(withSchool(c)));
    await batch(D.assignments, 1000, (c) => tx.insert(T.teachingAssignments).values(withSchool(c)));
    await batch(D.timetable, 1000, (c) => tx.insert(T.timetableSlots).values(c.map((t) => ({ ...t, id: `tt-${t.sectionId}-${t.day}-${t.period}`, schoolId: sid }))));
    await tx.insert(T.leaveRequests).values(withSchool(D.leaveRequests.map(({ from, to, ...l }) => ({ ...l, fromDate: from, toDate: to }))));

    // Fees
    await tx.insert(T.feeComponents).values(withSchool(D.feeComponents));
    await batch(D.feeInvoices, 1000, (c) => tx.insert(T.feeInvoices).values(withSchool(c)));
    await batch(D.payments, 1000, (c) => tx.insert(T.payments).values(withSchool(c)));
    await tx.insert(T.counters).values([
      { schoolId: sid, key: "receipt", value: D.payments.length },
      { schoolId: sid, key: "enrollment:ay-2026", value: D.enrollments.length },
    ]);

    // Exams
    await tx.insert(T.exams).values(withSchool(D.exams.map((e) => ({ ...e, academicYearId: "ay-2026" }))));
    await tx.insert(T.examSubjects).values(D.exams.flatMap((e) => D.examSubjects.map((subjectId, position) => ({ examId: e.id, subjectId, position }))));
    await tx.insert(T.examGrades).values(D.exams.flatMap((e) => D.grades.filter((g) => g.displayOrder >= 3).map((g) => ({ examId: e.id, gradeId: g.id }))));
    await batch(D.marks.filter((m) => m.obtained !== null), 2000, (c) => tx.insert(T.examMarks).values(withSchool(c)));

    // Homework (+ the first N students of the section as submitted)
    await tx.insert(T.homework).values(withSchool(D.homework.map(({ submitted: _s, total: _t, ...h }) => h)));
    const subs = D.homework.flatMap((h) => D.enrollments.filter((e) => e.sectionId === h.sectionId && e.status === "ACTIVE")
      .sort((a, b) => a.rollNumber - b.rollNumber).slice(0, h.submitted).map((e) => ({ homeworkId: h.id, studentId: e.studentId })));
    await batch(subs, 2000, (c) => tx.insert(T.homeworkSubmissions).values(c));

    // Communication & workflow
    await tx.insert(T.notices).values(withSchool(D.notices.map((x) => ({ ...x, pinned: !!x.pinned }))));
    await tx.insert(T.approvals).values(withSchool(D.approvals.map((a) => ({
      ...a, requestedAt: new Date(a.requestedAt + "+05:30"), ...(a.id === "ap-1" ? { refType: "leave_request", refId: "lv-1" } : {}),
    }))));
    await tx.insert(T.admissions).values(withSchool(D.admissions));
    await tx.insert(T.calendarEvents).values(withSchool(D.events));
    await tx.insert(T.books).values(withSchool(D.books));
    await tx.insert(T.bookIssues).values(withSchool(D.bookIssues));
    await seedSrs(tx, sid, D.books);
    await tx.insert(T.transportRoutes).values(withSchool(D.routes));

    // Demo accounts
    const hash = await hashPassword(opts.password);
    for (const a of demoAccounts()) {
      await tx.insert(T.users).values({ id: a.id, email: a.email, fullName: a.name, passwordHash: hash });
      await tx.insert(T.schoolMemberships).values({ id: `mem-${a.id}`, schoolId: sid, userId: a.id, role: a.role, title: a.title, staffId: "staffId" in a ? a.staffId : null });
      if ("studentIds" in a) await tx.insert(T.userStudentLinks).values(a.studentIds.map((studentId) => ({ schoolId: sid, userId: a.id, studentId })));
    }
    await tx.insert(T.auditEvents).values(D.auditEvents.map((e) => ({
      id: e.id, schoolId: sid, at: new Date(e.at + "+05:30"), actor: e.actor, action: e.action, entity: e.entity, summary: e.summary, ip: e.ip,
      actorUserId: e.actor === "Admin Office" ? "u-admin" : e.actor === "Mrs. Meera Kulkarni" ? "u-principal" : e.actor === "Pravin Lunawat" ? "u-acc" : null,
    })));
  });

  // Attendance history (every school day before "today" of the dataset), outside the main transaction to keep it small.
  const days = D.schoolDays.filter((d) => d < D.TODAY).slice(-(opts.attendanceDays ?? 10_000));
  const rows: (typeof T.attendanceEntries.$inferInsert)[] = [];
  for (const date of days) {
    for (const s of D.students) {
      const e = enrollmentOf.get(s.id)!;
      if (date < e.startDate || (e.endDate && date > e.endDate)) continue;
      rows.push({ schoolId: sid, studentId: s.id, sectionId: e.sectionId, date, mark: D.markFor(s.id, date), recordedBy: "u-admin" });
    }
  }
  await batch(rows, 4000, (c) => db.insert(T.attendanceEntries).values(c));
  const staffRows = days.flatMap((date) => D.staff.filter((s) => s.status === "ACTIVE").map((s) => ({ schoolId: sid, staffId: s.id, date, mark: staffMark(s.id, date) })));
  await batch(staffRows, 4000, (c) => db.insert(T.staffAttendance).values(c));

  return { students: D.students.length, staff: D.staff.length, attendanceRows: rows.length, accounts: demoAccounts().map((a) => `${a.role.padEnd(12)} ${a.email}`) };
}
