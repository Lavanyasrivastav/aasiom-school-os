import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { AuditService } from "../../common/audit.service";
import { Ctx, type RequestCtx, RequirePermission } from "../../common/context";
import { badRequest, forbidden, notFound, ZodPipe } from "../../common/errors";
import { LookupsService } from "../../common/lookups.service";
import { ScopeService } from "../../common/scope.service";
import { newId, todayIn } from "../../common/util";
import { zDate, zId, zOpt } from "../../common/validation";
import { DB, type Db } from "../../database/db";
import { enrollments, homework, homeworkSubmissions } from "../../database/schema";
import { homeworkOut, StudentsService } from "../students/students.service";

const ListQuery = z.object({ sectionId: zOpt(zId) });
const Create = z.object({
  sectionId: zId, subjectId: zId, title: z.string().trim().min(1).max(200), description: z.string().trim().max(2000).default(""),
  dueDate: zDate, assignedBy: zId.optional(),
}).strict();

@Controller("homework")
export class HomeworkController {
  constructor(
    @Inject(DB) private readonly db: Db, private readonly audit: AuditService, private readonly scope: ScopeService,
    private readonly lookups: LookupsService, private readonly students: StudentsService,
  ) {}

  @RequirePermission("homework:read")
  @Get()
  async list(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    const allowed = await this.scope.sectionIds(ctx);
    if (q.sectionId && allowed && !allowed.includes(q.sectionId)) throw forbidden("This section is not yours");
    const secs = q.sectionId ? [q.sectionId] : allowed;
    const lk = await this.lookups.load(ctx.schoolId);
    const rows = await this.db.select().from(homework)
      .where(and(eq(homework.schoolId, ctx.schoolId), secs ? inArray(homework.sectionId, secs.length ? secs : ["-"]) : undefined))
      .orderBy(desc(homework.assignedOn), desc(homework.createdAt));
    const counts = await this.students.homeworkCounts(rows.map((r) => r.id));
    return rows.map((h) => ({ ...homeworkOut(h, counts.get(h.id)), subject: lk.subject.get(h.subjectId)?.name ?? "", section: lk.label(h.sectionId), teacher: lk.staffName.get(h.assignedBy) ?? "" }));
  }

  @RequirePermission("homework:write")
  @Post()
  async create(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(Create)) b: z.infer<typeof Create>) {
    const lk = await this.lookups.load(ctx.schoolId);
    if (!lk.section.has(b.sectionId)) throw notFound("Section");
    if (!lk.subject.has(b.subjectId)) throw notFound("Subject");
    // Teachers always assign as themselves, and only where they teach.
    const assignedBy = ctx.role === "TEACHER" ? ctx.staffId : b.assignedBy ?? ctx.staffId;
    if (!assignedBy || !lk.staffName.has(assignedBy)) throw badRequest("assignedBy must be a staff member");
    await this.scope.assertTeaches(ctx, b.sectionId, b.subjectId);
    const today = todayIn();
    if (b.dueDate < today) throw badRequest("Due date cannot be in the past");
    const id = await this.db.transaction(async (tx) => {
      const [h] = await tx.insert(homework).values({ id: newId("hw"), schoolId: ctx.schoolId, sectionId: b.sectionId, subjectId: b.subjectId, title: b.title, description: b.description, assignedOn: today, dueDate: b.dueDate, assignedBy }).returning();
      await this.audit.record(tx, ctx, "CREATE", "homework", h.id, `Assigned homework to ${lk.label(b.sectionId)} (${b.subjectId})`);
      return h.id;
    });
    const [h] = await this.db.select().from(homework).where(eq(homework.id, id));
    return homeworkOut(h, (await this.students.homeworkCounts([id])).get(id));
  }

  /** A student marks their own homework as submitted. */
  @RequirePermission("homework:submit")
  @Post(":id/submissions")
  @HttpCode(204)
  async submit(@Ctx() ctx: RequestCtx, @Param("id") id: string) {
    const studentId = ctx.studentIds[0];
    const [h] = await this.db.select().from(homework).where(and(eq(homework.id, id), eq(homework.schoolId, ctx.schoolId)));
    if (!h || !studentId) throw notFound("Homework");
    const [e] = await this.db.select({ id: enrollments.id }).from(enrollments)
      .where(and(eq(enrollments.studentId, studentId), eq(enrollments.sectionId, h.sectionId), eq(enrollments.status, "ACTIVE")));
    if (!e) throw forbidden("This homework is not for your class");
    await this.db.insert(homeworkSubmissions).values({ homeworkId: id, studentId }).onConflictDoNothing();
  }
}
