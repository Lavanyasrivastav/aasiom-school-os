/**
 * The approval screen's API: every AI draft lands here, a person reads and edits the exact text,
 * approves or rejects it, and only an approved draft has any effect (SRS: "AI drafts, a person decides").
 */
import { Body, Controller, Get, Inject, Param, Post, Query } from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { AuditService } from "../../common/audit.service";
import { Ctx, type RequestCtx, RequirePermission } from "../../common/context";
import { badRequest, conflict, forbidden, notFound, ZodPipe } from "../../common/errors";
import { can } from "../../common/permissions";
import { ScopeService } from "../../common/scope.service";
import { newId, todayIn } from "../../common/util";
import { zDate, zOpt } from "../../common/validation";
import { DB, type Db, type Tx } from "../../database/db";
import { admissions, aiDrafts, aiInbox, aiUsageLog, familyMessages, hpcCards, homework, notices, timetableSlots } from "../../database/schema";
import { AiService, type Feature } from "./ai.service";

const Approve = z.object({
  text: z.string().trim().min(1).max(8000).optional(),
  textMr: z.string().trim().max(8000).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  acknowledgeFlags: z.boolean().default(false),
  /** LESSON drafts: also post the text as homework for the section */
  dueDate: zDate.optional(),
  /** ADMISSION_DOC drafts: the fields staff confirmed from the document */
  fields: z.object({ dateOfBirth: zDate.optional(), ageProof: z.string().trim().max(100).optional() }).strict().optional(),
}).strict();
const Reject = z.object({ reason: z.string().trim().max(500).optional() }).strict();
const ListQ = z.object({ status: zOpt(z.enum(["DRAFT", "APPROVED", "REJECTED"])), feature: zOpt(z.string().max(40)) });

export const FEATURES: { key: string; name: string; group: string; roles: string[]; approver: string }[] = [
  { key: "NOTICE", name: "Notice writing and Marathi translation", group: "Quick wins", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "STAFF", "TEACHER"], approver: "Principal" },
  { key: "COVERAGE", name: "Coverage nudges", group: "Quick wins", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER"], approver: "Not needed: staff-only alert" },
  { key: "ATTENDANCE", name: "Attendance insight", group: "Quick wins", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER"], approver: "Not needed: staff-only alert" },
  { key: "REPORTS", name: "Reports in plain questions", group: "Quick wins", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "ACCOUNTANT"], approver: "Not needed: read-only" },
  { key: "NARRATIVE", name: "Progress card narratives", group: "Teacher time savers", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER"], approver: "Class teacher, then card moderation" },
  { key: "OBSERVATION", name: "Quick observation capture (voice and competency match)", group: "Teacher time savers", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER"], approver: "Teacher confirms the competency" },
  { key: "LESSON", name: "Homework and lesson help", group: "Teacher time savers", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "TEACHER"], approver: "Teacher" },
  { key: "PARENT", name: "Parent assistant (Marathi and English)", group: "Family and office", roles: ["PARENT", "STUDENT"], approver: "Not needed: parent's own data only" },
  { key: "ADMISSION", name: "Admissions desk", group: "Family and office", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "STAFF"], approver: "Office staff confirm each field" },
  { key: "FEES", name: "Fee follow-up", group: "Family and office", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "ACCOUNTANT"], approver: "Principal or accountant" },
  { key: "TIMETABLE", name: "Timetable builder", group: "Larger projects", roles: ["SCHOOL_ADMIN", "PRINCIPAL"], approver: "Principal" },
  { key: "LIBRARY", name: "Library recommendations", group: "Larger projects", roles: ["SCHOOL_ADMIN", "PRINCIPAL", "STAFF", "STUDENT"], approver: "Not needed: suggestions" },
];

@Controller("ai")
export class AiController {
  constructor(
    @Inject(DB) private readonly db: Db, private readonly ai: AiService, private readonly audit: AuditService, private readonly scope: ScopeService,
  ) {}

  @RequirePermission("ai:read")
  @Get("status")
  async status(@Ctx() ctx: RequestCtx) {
    return {
      enabled: this.ai.enabled, provider: this.ai.enabled ? "anthropic" : "none", model: this.ai.enabled ? this.ai.config.aiModel : null,
      usageThisMonth: await this.ai.usageThisMonth(ctx.schoolId), monthlyLimit: this.ai.config.aiMonthlyCallLimit,
      features: FEATURES.filter((f) => f.roles.includes(ctx.role)),
      rules: [
        "AI drafts, a person decides: nothing reaches a family until someone approves it.",
        "AI never sets or changes a competency level, mark or grade.",
        "AI never guesses a medical, behavioural or psychological condition.",
        "Prompts hold only the minimum data, with names replaced by codes. No admission numbers, no fee or bank details.",
        "Uploaded files are treated as untrusted. Every draft is logged with who asked, what data was used and who approved it.",
        "If the AI service is down, every screen still works and you write the text by hand.",
      ],
    };
  }

  /* ------------------------------------------------------------ drafts */

  private seesAll(ctx: RequestCtx) { return can(ctx.role, "ai:approve"); }
  /** The accountant sees fee reminders only; everyone else sees their own drafts. Management sees all. */
  private visible(ctx: RequestCtx) {
    return this.seesAll(ctx) ? undefined : ctx.role === "ACCOUNTANT" ? eq(aiDrafts.feature, "FEE_REMINDER") : eq(aiDrafts.requestedBy, ctx.userId);
  }

  @RequirePermission("ai:read")
  @Get("drafts")
  async drafts(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(ListQ)) q: z.infer<typeof ListQ>) {
    const rows = await this.db.select().from(aiDrafts).where(and(
      eq(aiDrafts.schoolId, ctx.schoolId), q.status ? eq(aiDrafts.status, q.status) : undefined, q.feature ? eq(aiDrafts.feature, q.feature as Feature) : undefined,
      this.visible(ctx),
    )).orderBy(desc(aiDrafts.createdAt)).limit(200);
    return rows.map(({ schoolId: _s, ...d }) => d);
  }

  private async load(ctx: RequestCtx, id: string) {
    const [d] = await this.db.select().from(aiDrafts).where(and(eq(aiDrafts.id, id), eq(aiDrafts.schoolId, ctx.schoolId)));
    if (!d) throw notFound("Draft");
    if (!this.seesAll(ctx) && d.requestedBy !== ctx.userId && !(ctx.role === "ACCOUNTANT" && d.feature === "FEE_REMINDER")) throw notFound("Draft");
    return d;
  }

  @RequirePermission("ai:read")
  @Get("drafts/:id")
  async draft(@Ctx() ctx: RequestCtx, @Param("id") id: string) { const { schoolId: _s, ...d } = await this.load(ctx, id); return d; }

  /** Who may approve which kind of draft. The school can change this table (survey question 4 in the PDF). */
  private mayDecide(ctx: RequestCtx, d: typeof aiDrafts.$inferSelect): boolean {
    if (can(ctx.role, "ai:approve")) return true;
    const own = d.requestedBy === ctx.userId;
    switch (d.feature) {
      case "NARRATIVE": case "LESSON": return own && can(ctx.role, "ai:teach");
      case "ADMISSION_DOC": return can(ctx.role, "ai:office");
      case "FEE_REMINDER": return ctx.role === "ACCOUNTANT";
      default: return false;
    }
  }

  @RequirePermission("ai:read")
  @Post("drafts/:id/approve")
  async approve(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(Approve)) b: z.infer<typeof Approve>) {
    const d = await this.load(ctx, id);
    if (!this.mayDecide(ctx, d)) throw forbidden("You cannot approve this kind of draft");
    if (d.status !== "DRAFT") throw conflict(`This draft is already ${d.status.toLowerCase()}`);
    if (d.flags.length && !b.acknowledgeFlags) throw badRequest("This draft has warnings. Read them, fix the text, then confirm you have checked them.", { flags: d.flags });
    const text = b.text ?? d.originalText;
    // Scope checks use the main connection, so they run before the transaction opens.
    if (d.feature === "LESSON" && b.dueDate && ctx.role === "TEACHER") await this.scope.assertTeaches(ctx, String(d.payload.sectionId ?? ""), String(d.payload.subjectId ?? ""));
    return this.db.transaction(async (tx) => {
      const [u] = await tx.update(aiDrafts).set({ status: "APPROVED", finalText: text, title: b.title ?? d.title, decidedBy: ctx.userId, decidedByName: ctx.name, decidedAt: new Date() })
        .where(and(eq(aiDrafts.id, id), eq(aiDrafts.status, "DRAFT"))).returning();
      if (!u) throw conflict("This draft was decided by someone else a moment ago");
      const effect = await this.apply(tx, ctx, u, text, b);
      await this.audit.record(tx, ctx, "APPROVE", "ai_draft", id, `${u.feature} draft approved; ${effect}`);
      const { schoolId: _s, ...out } = u;
      return { ...out, effect };
    });
  }

  @RequirePermission("ai:read")
  @Post("drafts/:id/reject")
  async reject(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(Reject)) b: z.infer<typeof Reject>) {
    const d = await this.load(ctx, id);
    if (!this.mayDecide(ctx, d) && d.requestedBy !== ctx.userId) throw forbidden("You cannot reject this kind of draft");
    if (d.status !== "DRAFT") throw conflict(`This draft is already ${d.status.toLowerCase()}`);
    await this.db.transaction(async (tx) => {
      await tx.update(aiDrafts).set({ status: "REJECTED", decidedBy: ctx.userId, decidedByName: ctx.name, decidedAt: new Date() }).where(and(eq(aiDrafts.id, id), eq(aiDrafts.status, "DRAFT")));
      await this.audit.record(tx, ctx, "REJECT", "ai_draft", id, `${d.feature} draft rejected${b.reason ? `: ${b.reason}` : ""}`);
    });
    return { ok: true };
  }

  /** What approval actually does, per feature. Runs in the approval transaction. */
  private async apply(tx: Tx, ctx: RequestCtx, d: typeof aiDrafts.$inferSelect, text: string, b: z.infer<typeof Approve>): Promise<string> {
    const p = d.payload as Record<string, unknown>;
    switch (d.feature) {
      case "NOTICE": {
        const body = b.textMr ?? (p.textMr as string | undefined);
        const [n] = await tx.insert(notices).values({
          id: newId("not"), schoolId: ctx.schoolId, title: b.title ?? d.title, body: body ? `${text}\n\n${body}` : text,
          category: (p.category as (typeof notices.$inferInsert)["category"]) ?? "GENERAL", audience: (p.audience as ("ALL" | "PARENTS" | "STUDENTS" | "STAFF")[]) ?? ["ALL"],
          date: todayIn(), author: ctx.name, pinned: false, createdBy: ctx.userId,
        }).returning();
        await this.audit.record(tx, ctx, "CREATE", "notice", n.id, "Notice published from an approved AI draft");
        return "notice published";
      }
      case "FEE_REMINDER": {
        const studentId = String(p.studentId ?? "");
        if (!studentId) throw badRequest("Draft has no student");
        const mr = b.textMr ?? (p.textMr as string | undefined);
        await tx.insert(familyMessages).values({
          id: newId("fm"), schoolId: ctx.schoolId, studentId, kind: "FEE_REMINDER", title: b.title ?? d.title, body: mr ? `${text}\n\n${mr}` : text,
          language: mr ? "en+mr" : d.language, draftId: d.id, approvedBy: ctx.userId,
        });
        return "reminder sent to the family";
      }
      case "NARRATIVE": {
        const [c] = await tx.select().from(hpcCards).where(and(eq(hpcCards.studentId, String(p.studentId)), eq(hpcCards.term, String(p.term)))).orderBy(desc(hpcCards.version)).limit(1);
        if (c?.state === "DRAFT") { await tx.update(hpcCards).set({ teacherSummary: text.slice(0, 4000) }).where(eq(hpcCards.id, c.id)); return "profile summary saved on the draft card"; }
        return "saved; it fills the profile summary when the card is compiled";
      }
      case "LESSON": {
        if (b.dueDate) {
          if (!ctx.staffId) throw badRequest("Only a teacher with a staff record can post homework");
          const sectionId = String(p.sectionId ?? ""), subjectId = String(p.subjectId ?? "");
          const today = todayIn();
          if (b.dueDate < today) throw badRequest("The due date is in the past");
          const [h] = await tx.insert(homework).values({ id: newId("hw"), schoolId: ctx.schoolId, sectionId, subjectId, title: (b.title ?? d.title).slice(0, 200), description: text.slice(0, 2000), assignedOn: today, dueDate: b.dueDate, assignedBy: ctx.staffId }).returning();
          await this.audit.record(tx, ctx, "CREATE", "homework", h.id, "Homework posted from an approved AI draft");
          return "homework posted";
        }
        return "saved to your drafts";
      }
      case "TIMETABLE": {
        const slots = (p.slots as { sectionId: string; day: number; period: number; subjectId: string; staffId: string | null }[]) ?? [];
        const sections = [...new Set(slots.map((s) => s.sectionId).concat((p.sectionIds as string[]) ?? []))];
        if (!sections.length) throw badRequest("Draft has no timetable");
        await tx.delete(timetableSlots).where(and(eq(timetableSlots.schoolId, ctx.schoolId), inArray(timetableSlots.sectionId, sections)));
        if (slots.length) await tx.insert(timetableSlots).values(slots.map((s) => ({ id: newId("tt"), schoolId: ctx.schoolId, ...s })));
        await this.audit.record(tx, ctx, "UPDATE", "timetable", null, `Timetable replaced for ${sections.length} section(s) from an approved AI draft`);
        return `timetable applied to ${sections.length} section(s)`;
      }
      case "ADMISSION_DOC": {
        const id = String(p.admissionId ?? "");
        const set: Partial<typeof admissions.$inferInsert> = {};
        if (b.fields?.dateOfBirth) set.dateOfBirth = b.fields.dateOfBirth;
        if (b.fields?.ageProof) set.ageProof = b.fields.ageProof;
        if (Object.keys(set).length) {
          const r = await tx.update(admissions).set(set).where(and(eq(admissions.id, id), eq(admissions.schoolId, ctx.schoolId))).returning({ id: admissions.id });
          if (!r.length) throw notFound("Admission");
          await this.audit.record(tx, ctx, "UPDATE", "admission", id, `Admission fields confirmed from document: ${Object.keys(set).join(", ")}`);
          return `confirmed ${Object.keys(set).join(" and ")}`;
        }
        return "nothing was changed on the admission";
      }
    }
    return "saved";
  }

  /* ------------------------------------------------------------ staff alerts */

  @RequirePermission("ai:read")
  @Get("inbox")
  async inbox(@Ctx() ctx: RequestCtx) {
    const rows = await this.db.select().from(aiInbox).where(and(eq(aiInbox.schoolId, ctx.schoolId), eq(aiInbox.userId, ctx.userId))).orderBy(desc(aiInbox.createdAt)).limit(100);
    return rows.map(({ schoolId: _s, userId: _u, ...r }) => r);
  }

  @RequirePermission("ai:read")
  @Post("inbox/:id/read")
  async markRead(@Ctx() ctx: RequestCtx, @Param("id") id: string) {
    await this.db.update(aiInbox).set({ readAt: new Date() }).where(and(eq(aiInbox.id, id), eq(aiInbox.userId, ctx.userId)));
    return { ok: true };
  }

  /* ------------------------------------------------------------ usage log (principal) */

  @RequirePermission("ai:approve")
  @Get("usage")
  async usage(@Ctx() ctx: RequestCtx) {
    const rows = await this.db.select().from(aiUsageLog).where(eq(aiUsageLog.schoolId, ctx.schoolId)).orderBy(desc(aiUsageLog.createdAt)).limit(100);
    return rows.map(({ schoolId: _s, ...r }) => r);
  }
}
