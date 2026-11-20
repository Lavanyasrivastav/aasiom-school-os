/**
 * AI for answers: plain-question reports for the principal, library recommendations, and the
 * parent assistant (Marathi and English) that answers only from the signed-in family's own records.
 */
import { Body, Controller, Get, Inject, Post, Query } from "@nestjs/common";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { Ctx, type RequestCtx, RequirePermission } from "../../common/context";
import { badRequest, forbidden, ZodPipe } from "../../common/errors";
import { LookupsService } from "../../common/lookups.service";
import { ScopeService } from "../../common/scope.service";
import { attendancePct, todayIn } from "../../common/util";
import { zId } from "../../common/validation";
import { DB, type Db } from "../../database/db";
import {
  attendanceEntries, bookCopies, bookIssues, books, calendarEvents, documentRequests, documentTypes, enrollments, familyMessages, feeInvoices, homework, loans, payments, students,
} from "../../database/schema";
import { AiDataService } from "./ai-data.service";
import { AiService } from "./ai.service";
import { detectParentIntent, type ParentIntent, parseReportQuestion, periodRange, recommendBooks, type ReportPlan } from "./analytics";
import { Pseudonymizer, untrusted } from "./safety";

const Ask = z.object({ question: z.string().trim().min(3).max(400) }).strict();
const ParentAsk = z.object({ question: z.string().trim().min(2).max(400), studentId: zId.optional(), language: z.enum(["auto", "en", "mr"]).default("auto") }).strict();
const RecQ = z.object({ studentId: zId });
const ModelPlan = z.object({
  intent: z.enum(["ATTENDANCE_BY_SECTION", "FEES_OUTSTANDING_BY_GRADE", "FEES_COLLECTED", "ABSENT_TODAY", "ENROLMENT_BY_GRADE", "OVERDUE_FAMILIES"]),
  gradeNumber: z.number().int().min(1).max(12).optional(), period: z.enum(["today", "this week", "this month", "last month", "this year"]).default("this month"),
  order: z.enum(["asc", "desc"]).default("asc"),
});
const FEE_INTENTS = new Set(["FEES_OUTSTANDING_BY_GRADE", "FEES_COLLECTED", "OVERDUE_FAMILIES"]);
const inr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
const MR_DIGITS = "०१२३४५६७८९";
const mrNum = (s: string | number) => String(s).replace(/\d/g, (d) => MR_DIGITS[+d]);

interface Table { title: string; columns: string[]; rows: (string | number)[][]; chart?: { labelIndex: number; valueIndex: number; unit: string }; answer: string }

@Controller("ai")
export class AiInsightController {
  constructor(
    @Inject(DB) private readonly db: Db, private readonly ai: AiService, private readonly lookups: LookupsService, private readonly scope: ScopeService, private readonly data: AiDataService,
  ) {}

  /* ------------------------------------------------------------ reports in plain questions */

  @RequirePermission("ai:reports")
  @Post("reports/ask")
  async ask(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(Ask)) b: z.infer<typeof Ask>) {
    const today = todayIn();
    let plan = parseReportQuestion(b.question, today), by: "rules" | "ai" = "rules";
    if (!plan) {
      // Only the question text goes to the model, and it can only choose from a fixed list of reports: it never writes a query.
      const r = await this.ai.complete(ctx, {
        feature: "REPORTS", dataUsed: ["the question text only"], maxTokens: 150,
        system: 'Map the principal\'s question to one report. Answer with JSON only: {"intent":"ATTENDANCE_BY_SECTION|FEES_OUTSTANDING_BY_GRADE|FEES_COLLECTED|ABSENT_TODAY|ENROLMENT_BY_GRADE|OVERDUE_FAMILIES","gradeNumber":5,"period":"today|this week|this month|last month|this year","order":"asc|desc"}. Omit gradeNumber if no class is named. Use "asc" for lowest/least, "desc" for highest/most.',
        user: untrusted("question", b.question),
      });
      const m = r ? ModelPlan.safeParse(AiService.json(r.text)) : undefined;
      if (m?.success) {
        const per = periodRange(m.data.period, today);
        plan = { intent: m.data.intent, gradeName: m.data.gradeNumber ? `Class ${m.data.gradeNumber}` : undefined, from: per.from, to: per.to, order: m.data.order, limit: 10 };
        by = "ai";
      }
    } else await this.ai.logLocal(ctx, "REPORTS", ["the question text (read by rules on this server)"]);
    if (!plan) throw badRequest("I could not tell which report you mean. Try: 'Which Class 5 section has the lowest attendance this month?', 'Fees outstanding by class', or 'Students absent today'.");
    if (ctx.role === "ACCOUNTANT" && !FEE_INTENTS.has(plan.intent)) throw forbidden("Your role can ask fee questions only");
    const table = await this.runReport(ctx, plan);
    return { question: b.question, understoodAs: describe(plan), by, ...table };
  }

  private async runReport(ctx: RequestCtx, plan: ReportPlan): Promise<Table> {
    const lk = await this.lookups.load(ctx.schoolId);
    const from = plan.from!, to = plan.to!, per = periodRange(plan.from === plan.to ? "today" : "", todayIn()).label;
    const gradeOk = (gradeId: string) => !plan.gradeName || (lk.grade.get(gradeId)?.name ?? "").toLowerCase() === plan.gradeName.toLowerCase();
    const sign = plan.order === "asc" ? 1 : -1;

    switch (plan.intent) {
      case "ATTENDANCE_BY_SECTION": {
        const rows = await this.db.select({ sec: attendanceEntries.sectionId, mark: attendanceEntries.mark, date: attendanceEntries.date }).from(attendanceEntries)
          .where(and(eq(attendanceEntries.schoolId, ctx.schoolId), gte(attendanceEntries.date, from), lte(attendanceEntries.date, to)));
        const agg = new Map<string, { P: number; A: number; L: number; H: number }>();
        for (const r of rows) { const sec = lk.section.get(r.sec); if (!sec || !gradeOk(sec.gradeId)) continue; const a = agg.get(r.sec) ?? agg.set(r.sec, { P: 0, A: 0, L: 0, H: 0 }).get(r.sec)!; a[r.mark]++; }
        const out = [...agg].map(([id, a]) => [lk.label(id), attendancePct(a.P, a.L, a.H, a.P + a.A + a.L + a.H), a.A] as [string, number, number]).sort((x, y) => sign * (x[1] - y[1]) || x[0].localeCompare(y[0]));
        const top = out[0];
        return {
          title: `Attendance by section${plan.gradeName ? `, ${plan.gradeName}` : ""} (${from} to ${to})`, columns: ["Section", "Attendance %", "Absences"], rows: out.slice(0, plan.limit * 3),
          chart: { labelIndex: 0, valueIndex: 1, unit: "%" },
          answer: top ? `${top[0]} has the ${plan.order === "asc" ? "lowest" : "highest"} attendance at ${top[1]}%.` : "There are no attendance records for that period.",
        };
      }
      case "ABSENT_TODAY": {
        const today = todayIn();
        const rows = await this.db.select({ sec: attendanceEntries.sectionId }).from(attendanceEntries).where(and(eq(attendanceEntries.schoolId, ctx.schoolId), eq(attendanceEntries.date, today), eq(attendanceEntries.mark, "A")));
        const c = new Map<string, number>();
        for (const r of rows) { const sec = lk.section.get(r.sec); if (sec && gradeOk(sec.gradeId)) c.set(r.sec, (c.get(r.sec) ?? 0) + 1); }
        const out = [...c].map(([id, n]) => [lk.label(id), n] as [string, number]).sort((a, b) => b[1] - a[1]);
        const total = out.reduce((a, r) => a + r[1], 0);
        return { title: `Students absent today (${today})`, columns: ["Section", "Absent"], rows: out, chart: { labelIndex: 0, valueIndex: 1, unit: "" }, answer: total ? `${total} students are absent today. ${out[0][0]} has the most (${out[0][1]}).` : "No absences are marked for today yet." };
      }
      case "ENROLMENT_BY_GRADE": {
        const rows = await this.db.select({ g: enrollments.gradeId }).from(enrollments).where(and(eq(enrollments.schoolId, ctx.schoolId), eq(enrollments.status, "ACTIVE")));
        const c = new Map<string, number>(); for (const r of rows) if (gradeOk(r.g)) c.set(r.g, (c.get(r.g) ?? 0) + 1);
        const out = [...c].map(([g, n]) => [lk.grade.get(g)?.name ?? g, n, lk.grade.get(g)?.displayOrder ?? 0] as [string, number, number]).sort((a, b) => a[2] - b[2]).map(([n, c2]) => [n, c2] as [string, number]);
        return { title: "Active students by class", columns: ["Class", "Students"], rows: out, chart: { labelIndex: 0, valueIndex: 1, unit: "" }, answer: `${out.reduce((a, r) => a + r[1], 0)} students are enrolled across ${out.length} classes.` };
      }
      case "FEES_OUTSTANDING_BY_GRADE": case "OVERDUE_FAMILIES": {
        const today = todayIn();
        const inv = (await this.db.select().from(feeInvoices).where(and(eq(feeInvoices.schoolId, ctx.schoolId), ne(feeInvoices.status, "PAID")))).filter((i) => i.amount - i.concession - i.paid > 0 && (plan.intent === "FEES_OUTSTANDING_BY_GRADE" || i.dueDate < today));
        const ids = [...new Set(inv.map((i) => i.studentId))];
        const en = ids.length ? await this.db.select({ s: enrollments.studentId, g: enrollments.gradeId, sec: enrollments.sectionId }).from(enrollments).where(and(inArray(enrollments.studentId, ids), eq(enrollments.status, "ACTIVE"))) : [];
        const eOf = new Map(en.map((e) => [e.s, e]));
        if (plan.intent === "FEES_OUTSTANDING_BY_GRADE") {
          const c = new Map<string, number>();
          for (const i of inv) { const e = eOf.get(i.studentId); if (e && gradeOk(e.g)) c.set(e.g, (c.get(e.g) ?? 0) + i.amount - i.concession - i.paid); }
          const out = [...c].map(([g, n]) => [lk.grade.get(g)?.name ?? g, n] as [string, number]).sort((a, b) => sign * -1 * (a[1] - b[1]));
          const total = out.reduce((a, r) => a + r[1], 0);
          return { title: "Fees outstanding by class", columns: ["Class", "Outstanding (Rs)"], rows: out, chart: { labelIndex: 0, valueIndex: 1, unit: "Rs" }, answer: out.length ? `${inr(total)} is outstanding. ${out[0][0]} owes the most (${inr(out[0][1])}).` : "No fees are outstanding." };
        }
        const names = await this.data.studentNames(ids);
        const c = new Map<string, { amt: number; oldest: string }>();
        for (const i of inv) { const e = eOf.get(i.studentId); if (!e || !gradeOk(e.g)) continue; const x = c.get(i.studentId) ?? { amt: 0, oldest: i.dueDate }; x.amt += i.amount - i.concession - i.paid; if (i.dueDate < x.oldest) x.oldest = i.dueDate; c.set(i.studentId, x); }
        const out = [...c].map(([s, x]) => [names.get(s) ?? "", lk.label(eOf.get(s)?.sec), x.amt, x.oldest] as (string | number)[]).sort((a, b) => (b[2] as number) - (a[2] as number)).slice(0, plan.limit);
        return { title: "Families with overdue fees (largest first)", columns: ["Student", "Section", "Overdue (Rs)", "Oldest due date"], rows: out, answer: out.length ? `${c.size} families have overdue fees. The largest is ${inr(out[0][2] as number)}.` : "No fees are overdue." };
      }
      case "FEES_COLLECTED": {
        const rows = await this.db.select({ mode: payments.mode, amount: payments.amount }).from(payments).where(and(eq(payments.schoolId, ctx.schoolId), gte(payments.date, from), lte(payments.date, to)));
        const c = new Map<string, number>(); for (const r of rows) c.set(r.mode, (c.get(r.mode) ?? 0) + r.amount);
        const out = [...c].map(([m, n]) => [m, n] as [string, number]).sort((a, b) => b[1] - a[1]);
        const total = out.reduce((a, r) => a + r[1], 0);
        return { title: `Fees collected (${from} to ${to})`, columns: ["Payment mode", "Collected (Rs)"], rows: out, chart: { labelIndex: 0, valueIndex: 1, unit: "Rs" }, answer: total ? `${inr(total)} was collected in ${per === "today" ? "that period" : "the period"}, mostly by ${out[0][0].toLowerCase().replace("_", " ")}.` : "No payments were recorded in that period." };
      }
    }
  }

  /* ------------------------------------------------------------ library recommendations */

  @RequirePermission("ai:library")
  @Get("library/recommend")
  async recommend(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(RecQ)) q: z.infer<typeof RecQ>) {
    await this.scope.assertStudent(ctx, q.studentId);
    const [st] = await this.db.select({ id: students.id }).from(students).where(and(eq(students.id, q.studentId), eq(students.schoolId, ctx.schoolId)));
    if (!st) throw badRequest("Unknown student");
    const all = await this.db.select().from(books).where(eq(books.schoolId, ctx.schoolId));
    const lite = (b: typeof all[number]) => ({ id: b.id, title: b.title, author: b.author, category: b.category, available: b.available });
    const byId = new Map(all.map((b) => [b.id, lite(b)]));

    const mine = await this.db.select({ bookId: bookCopies.bookId }).from(loans).innerJoin(bookCopies, eq(bookCopies.id, loans.copyId)).where(eq(loans.studentId, q.studentId));
    const legacy = await this.db.select({ bookId: bookIssues.bookId }).from(bookIssues).where(eq(bookIssues.studentId, q.studentId));
    const borrowed = [...mine, ...legacy].map((r) => byId.get(r.bookId)).filter((b): b is NonNullable<typeof b> => !!b);

    const [en] = await this.db.select({ g: enrollments.gradeId }).from(enrollments).where(and(eq(enrollments.studentId, q.studentId), eq(enrollments.status, "ACTIVE")));
    const peers = new Map<string, number>();
    if (en) {
      const mates = await this.db.select({ s: enrollments.studentId }).from(enrollments).where(and(eq(enrollments.gradeId, en.g), eq(enrollments.status, "ACTIVE"), ne(enrollments.studentId, q.studentId)));
      const ids = mates.map((m) => m.s);
      if (ids.length) {
        const pl = await this.db.select({ bookId: bookCopies.bookId }).from(loans).innerJoin(bookCopies, eq(bookCopies.id, loans.copyId)).where(inArray(loans.studentId, ids));
        const pi = await this.db.select({ bookId: bookIssues.bookId }).from(bookIssues).where(inArray(bookIssues.studentId, ids));
        for (const r of [...pl, ...pi]) peers.set(r.bookId, (peers.get(r.bookId) ?? 0) + 1);
      }
    }
    await this.ai.logLocal(ctx, "LIBRARY", ["this child's borrowing history and classmates' popular books (matched on this server)"]);
    return { borrowedCount: borrowed.length, recommendations: recommendBooks(all.map(lite), borrowed, peers, 5), note: "Suggestions from borrowing history and classmates' choices. A librarian can add reading level once it is recorded." };
  }

  /* ------------------------------------------------------------ parent assistant */

  @RequirePermission("ai:family")
  @Post("parent/ask")
  async parentAsk(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(ParentAsk)) b: z.infer<typeof ParentAsk>) {
    if (!ctx.studentIds.length) throw forbidden("No child is linked to your account");
    const studentId = b.studentId ?? ctx.studentIds[0];
    if (!ctx.studentIds.includes(studentId)) throw forbidden("You can only ask about your own child");
    const lang: "en" | "mr" = b.language === "auto" ? (/[ऀ-ॿ]/.test(b.question) ? "mr" : "en") : b.language;
    const [st] = await this.db.select({ name: students.fullName }).from(students).where(and(eq(students.id, studentId), eq(students.schoolId, ctx.schoolId)));
    if (!st) throw forbidden("No child is linked to your account");

    let intent = detectParentIntent(b.question), by: "rules" | "ai" = "rules";
    if (!intent && this.ai.enabled) {
      // Only the question goes out, with the child's name replaced by a code. No records are attached.
      const px = new Pseudonymizer(); px.add(st.name, "CHILD");
      const r = await this.ai.complete(ctx, {
        feature: "PARENT", dataUsed: ["the question text, child name replaced by a code"], maxTokens: 30,
        system: 'Classify a parent\'s question for a school. Answer with one word only: FEE_DUE, NEXT_HOLIDAY, HOMEWORK_TODAY, DOCUMENT_STATUS, ATTENDANCE or OTHER.',
        user: untrusted("question", px.encode(b.question)),
      });
      const w = r?.text.trim().split(/\s+/)[0]?.replace(/[^A-Z_]/g, "") as ParentIntent | "OTHER" | undefined;
      if (w && w !== "OTHER" && ["FEE_DUE", "NEXT_HOLIDAY", "HOMEWORK_TODAY", "DOCUMENT_STATUS", "ATTENDANCE"].includes(w)) { intent = w; by = "ai"; }
    }
    if (!intent) {
      await this.ai.logLocal(ctx, "PARENT", ["the question text"], "no matching topic");
      return { intent: null, language: lang, by, answer: lang === "mr" ? "मी फी, सुट्ट्या, आजचा गृहपाठ, कागदपत्रांची स्थिती आणि उपस्थिती याबद्दल माहिती देऊ शकतो. इतर प्रश्नांसाठी कृपया शाळेच्या कार्यालयाशी संपर्क साधा." : "I can help with fees, holidays, today's homework, document requests and attendance. For anything else, please contact the school office." };
    }
    const answer = await this.answerParent(ctx, studentId, st.name.split(" ")[0], intent, lang);
    if (by === "rules") await this.ai.logLocal(ctx, "PARENT", [answer.used], "answered from this family's own records");
    else await this.ai.logLocal(ctx, "PARENT", [answer.used], "answered from this family's own records");
    return { intent, language: lang, by, answer: answer.text, facts: answer.facts, child: { id: studentId, name: st.name } };
  }

  /** Builds the answer from this child's records only, in the family's language. No model sees these records. */
  private async answerParent(ctx: RequestCtx, studentId: string, first: string, intent: ParentIntent, lang: "en" | "mr") {
    const today = todayIn(), mr = lang === "mr";
    const n = (x: string | number) => (mr ? mrNum(x) : String(x));
    switch (intent) {
      case "FEE_DUE": {
        const inv = (await this.db.select().from(feeInvoices).where(and(eq(feeInvoices.studentId, studentId), eq(feeInvoices.schoolId, ctx.schoolId), ne(feeInvoices.status, "PAID")))).filter((i) => i.amount - i.concession - i.paid > 0);
        const due = inv.reduce((a, i) => a + i.amount - i.concession - i.paid, 0), next = inv.map((i) => i.dueDate).sort()[0];
        const overdue = inv.some((i) => i.dueDate < today);
        const text = !inv.length ? (mr ? `${first} ची कोणतीही फी बाकी नाही. धन्यवाद!` : `There is no fee due for ${first}. Thank you!`)
          : mr ? `${first} ची एकूण बाकी फी ${n(inr(due))} आहे. ${overdue ? "देय तारीख " : "पुढील देय तारीख "}${n(next)}${overdue ? " उलटून गेली आहे" : " आहे"}. अडचण असल्यास कृपया कार्यालयाशी बोला.`
          : `${first}'s fee due is ${inr(due)}. ${overdue ? `The oldest instalment was due on ${next}.` : `The next due date is ${next}.`} If you are finding it difficult, please talk to the school office.`;
        return { text, used: "this child's fee invoices", facts: { due, nextDue: next ?? null, overdue } };
      }
      case "NEXT_HOLIDAY": {
        const [h] = await this.db.select().from(calendarEvents).where(and(eq(calendarEvents.schoolId, ctx.schoolId), eq(calendarEvents.kind, "HOLIDAY"), gte(calendarEvents.date, today))).orderBy(asc(calendarEvents.date)).limit(1);
        const text = !h ? (mr ? "कॅलेंडरमध्ये सध्या पुढील सुट्टी दिसत नाही." : "There is no upcoming holiday on the school calendar yet.")
          : mr ? `पुढील सुट्टी: ${h.title}, ${n(h.date)}${h.endDate ? ` ते ${n(h.endDate)}` : ""}.` : `The next holiday is ${h.title} on ${h.date}${h.endDate ? ` to ${h.endDate}` : ""}.`;
        return { text, used: "the school calendar", facts: h ? { title: h.title, date: h.date } : {} };
      }
      case "HOMEWORK_TODAY": {
        const [e] = await this.db.select({ sec: enrollments.sectionId }).from(enrollments).where(and(eq(enrollments.studentId, studentId), eq(enrollments.status, "ACTIVE")));
        const lk = await this.lookups.load(ctx.schoolId);
        const hw = e ? await this.db.select().from(homework).where(and(eq(homework.schoolId, ctx.schoolId), eq(homework.sectionId, e.sec), gte(homework.dueDate, today))).orderBy(asc(homework.dueDate)).limit(5) : [];
        const line = (h: (typeof hw)[number]) => `${lk.subject.get(h.subjectId)?.name ?? ""}: ${h.title} (${mr ? "शेवटची तारीख " : "due "}${n(h.dueDate)})`;
        const text = !hw.length ? (mr ? `${first} साठी सध्या कोणताही गृहपाठ दिलेला नाही.` : `No homework is pending for ${first} right now.`)
          : `${mr ? `${first} साठी गृहपाठ:` : `Homework for ${first}:`}\n${hw.map((h) => `• ${line(h)}`).join("\n")}`;
        return { text, used: "homework posted for this child's class", facts: { count: hw.length } };
      }
      case "DOCUMENT_STATUS": {
        const rows = await this.db.select({ r: documentRequests, name: documentTypes.name }).from(documentRequests).leftJoin(documentTypes, and(eq(documentTypes.code, documentRequests.typeCode), eq(documentTypes.schoolId, documentRequests.schoolId)))
          .where(and(eq(documentRequests.studentId, studentId), eq(documentRequests.schoolId, ctx.schoolId))).orderBy(desc(documentRequests.createdAt)).limit(3);
        const st = (s: string) => (mr ? ({ SUBMITTED: "प्राप्त झाली", VERIFICATION: "तपासणीत", NEEDS_INFO: "अधिक माहिती हवी", APPROVED: "मंजूर", AWAITING_CLEARANCE: "थकबाकी मंजुरीची प्रतीक्षा", ISSUED: "दिले गेले", REJECTED: "नाकारली", CANCELLED: "रद्द", REVOKED: "रद्दबातल" } as Record<string, string>)[s] ?? s : s.replace(/_/g, " ").toLowerCase());
        const text = !rows.length ? (mr ? `${first} साठी कोणतीही कागदपत्र विनंती नाही.` : `There is no document request for ${first}.`)
          : `${mr ? "कागदपत्र विनंत्या:" : "Document requests:"}\n${rows.map((r) => `• ${r.name ?? r.r.typeCode}: ${st(r.r.status)}`).join("\n")}`;
        return { text, used: "this child's document requests", facts: { count: rows.length } };
      }
      case "ATTENDANCE": {
        const from = periodRange("", today).from;
        const rows = await this.db.select({ mark: attendanceEntries.mark }).from(attendanceEntries).where(and(eq(attendanceEntries.studentId, studentId), eq(attendanceEntries.schoolId, ctx.schoolId), gte(attendanceEntries.date, from), lte(attendanceEntries.date, today)));
        const c = (m: string) => rows.filter((r) => r.mark === m).length;
        const pct = attendancePct(c("P"), c("L"), c("H"), rows.length);
        const text = !rows.length ? (mr ? "या महिन्यात अजून उपस्थिती नोंदवलेली नाही." : "No attendance has been marked this month yet.")
          : mr ? `या महिन्यात ${first} ची उपस्थिती ${n(pct)}% आहे (${n(rows.length)} दिवसांपैकी ${n(c("A"))} दिवस गैरहजर).` : `${first}'s attendance this month is ${pct}% (absent ${c("A")} of ${rows.length} days).`;
        return { text, used: "this child's attendance this month", facts: { percent: pct, days: rows.length } };
      }
    }
  }

  /** Approved messages (for example fee reminders) addressed to this family. */
  @RequirePermission("ai:family")
  @Get("family/messages")
  async messages(@Ctx() ctx: RequestCtx) {
    if (!ctx.studentIds.length) return [];
    const rows = await this.db.select().from(familyMessages).where(and(eq(familyMessages.schoolId, ctx.schoolId), inArray(familyMessages.studentId, ctx.studentIds))).orderBy(desc(familyMessages.createdAt)).limit(50);
    return rows.map(({ schoolId: _s, approvedBy: _a, draftId: _d, ...m }) => m);
  }
}

function describe(p: ReportPlan) {
  const names: Record<string, string> = {
    ATTENDANCE_BY_SECTION: "Attendance by section", FEES_OUTSTANDING_BY_GRADE: "Fees outstanding by class", FEES_COLLECTED: "Fees collected",
    ABSENT_TODAY: "Students absent today", ENROLMENT_BY_GRADE: "Enrolment by class", OVERDUE_FAMILIES: "Families with overdue fees",
  };
  return `${names[p.intent]}${p.gradeName ? ` for ${p.gradeName}` : ""}${p.from && p.to && p.intent !== "ABSENT_TODAY" && p.intent !== "ENROLMENT_BY_GRADE" && p.intent !== "FEES_OUTSTANDING_BY_GRADE" ? `, ${p.from} to ${p.to}` : ""}${p.intent === "ATTENDANCE_BY_SECTION" ? (p.order === "asc" ? ", lowest first" : ", highest first") : ""}`;
}
