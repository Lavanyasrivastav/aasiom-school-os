import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from "@nestjs/common";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { AuditService } from "../../common/audit.service";
import { Ctx, type RequestCtx, RequirePermission } from "../../common/context";
import { notFound, ZodPipe } from "../../common/errors";
import { LookupsService } from "../../common/lookups.service";
import { newId } from "../../common/util";
import { clean, zDate, zId, zLifecycle, zName, zOpt } from "../../common/validation";
import { DB, type Db } from "../../database/db";
import { academicYears, enrollments, grades, sections, staff, subjects, teachingAssignments } from "../../database/schema";

const YearCreate = z.object({ label: z.string().trim().min(1).max(20), startDate: zDate, endDate: zDate, isCurrent: z.boolean().optional() }).strict();
const YearPatch = YearCreate.partial().extend({ status: zLifecycle.optional() }).strict();
const GradeCreate = z.object({ academicYearId: zId, name: zName, displayOrder: z.number().int().min(0) }).strict();
const GradePatch = z.object({ name: zName.optional(), displayOrder: z.number().int().min(0).optional(), status: zLifecycle.optional() }).strict();
const SectionCreate = z.object({ gradeId: zId, name: z.string().trim().min(1).max(20), room: z.string().trim().max(40).optional(), capacity: z.number().int().min(1).max(200).optional() }).strict();
const SectionPatch = z.object({ name: z.string().trim().min(1).max(20).optional(), room: z.string().trim().max(40).optional(), capacity: z.number().int().min(1).max(200).optional(), status: zLifecycle.optional() }).strict();
const SubjectCreate = z.object({ academicYearId: zId, code: z.string().trim().min(1).max(12), name: zName, kind: z.enum(["CORE", "LANGUAGE", "ELECTIVE", "ACTIVITY"]).optional() }).strict();
const SubjectPatch = z.object({ code: z.string().trim().min(1).max(12).optional(), name: zName.optional(), kind: z.enum(["CORE", "LANGUAGE", "ELECTIVE", "ACTIVITY"]).optional(), status: zLifecycle.optional() }).strict();
const YearFilter = z.object({ academicYearId: zOpt(zId) });

@Controller()
export class AcademicsController {
  constructor(@Inject(DB) private readonly db: Db, private readonly audit: AuditService, private readonly lookups: LookupsService) {}

  /** Years, grades, sections (with label, strength and class teacher) and subjects in one call. */
  @RequirePermission("academics:read")
  @Get("academics/structure")
  async structure(@Ctx() ctx: RequestCtx) {
    const sid = ctx.schoolId;
    const [years, g, s, sub, strength, cts, lk] = await Promise.all([
      this.db.select().from(academicYears).where(eq(academicYears.schoolId, sid)).orderBy(asc(academicYears.startDate)),
      this.db.select().from(grades).where(eq(grades.schoolId, sid)).orderBy(asc(grades.displayOrder)),
      this.db.select().from(sections).where(eq(sections.schoolId, sid)),
      this.db.select().from(subjects).where(eq(subjects.schoolId, sid)).orderBy(asc(subjects.code)),
      this.db.select({ sectionId: enrollments.sectionId, n: count() }).from(enrollments)
        .where(and(eq(enrollments.schoolId, sid), eq(enrollments.status, "ACTIVE"))).groupBy(enrollments.sectionId),
      this.db.select({ sectionId: teachingAssignments.sectionId, name: staff.fullName }).from(teachingAssignments)
        .innerJoin(staff, eq(staff.id, teachingAssignments.staffId))
        .where(and(eq(teachingAssignments.schoolId, sid), eq(teachingAssignments.responsibility, "CLASS_TEACHER"), eq(teachingAssignments.status, "ACTIVE"))),
      this.lookups.load(sid),
    ]);
    const strengthBy = new Map(strength.map((r) => [r.sectionId, Number(r.n)]));
    const ctBy = new Map(cts.map((r) => [r.sectionId, r.name]));
    const order = new Map(g.map((x) => [x.id, x.displayOrder]));
    return {
      years: years.map((y) => ({ ...clean(y), ...(y.isCurrent ? { isCurrent: true } : { isCurrent: undefined }) })),
      grades: g.map(clean),
      sections: s
        .sort((a, b) => (order.get(a.gradeId)! - order.get(b.gradeId)!) || a.name.localeCompare(b.name))
        .map((x) => ({ ...clean(x), label: lk.label(x.id), strength: strengthBy.get(x.id) ?? 0, classTeacher: ctBy.get(x.id) })),
      subjects: sub.map(clean),
    };
  }

  /* ----- academic years ----- */
  @RequirePermission("academics:read")
  @Get("academics/years")
  async years(@Ctx() ctx: RequestCtx) {
    return (await this.db.select().from(academicYears).where(eq(academicYears.schoolId, ctx.schoolId)).orderBy(asc(academicYears.startDate))).map(clean);
  }

  @RequirePermission("academics:read")
  @Get("academics/years/:id")
  async year(@Ctx() ctx: RequestCtx, @Param("id") id: string) {
    const [y] = await this.db.select().from(academicYears).where(and(eq(academicYears.id, id), eq(academicYears.schoolId, ctx.schoolId)));
    if (!y) throw notFound("Academic year");
    return clean(y);
  }

  @RequirePermission("academics:write")
  @Post("academics/years")
  async createYear(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(YearCreate)) b: z.infer<typeof YearCreate>) {
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.schoolId, ctx.schoolId));
      const [y] = await tx.insert(academicYears).values({ id: newId("ay"), schoolId: ctx.schoolId, ...b, isCurrent: !!b.isCurrent }).returning();
      await this.audit.record(tx, ctx, "CREATE", "academic_year", y.id, `Created academic year ${y.label}`);
      return clean(y);
    });
  }

  @RequirePermission("academics:write")
  @Patch("academics/years/:id")
  async patchYear(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(YearPatch)) b: z.infer<typeof YearPatch>) {
    return this.db.transaction(async (tx) => {
      if (b.isCurrent) await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.schoolId, ctx.schoolId));
      const [y] = await tx.update(academicYears).set(b).where(and(eq(academicYears.id, id), eq(academicYears.schoolId, ctx.schoolId))).returning();
      if (!y) throw notFound("Academic year");
      await this.audit.record(tx, ctx, b.status === "INACTIVE" ? "ARCHIVE" : "UPDATE", "academic_year", id, `Updated academic year ${y.label}`);
      return clean(y);
    });
  }

  /* ----- grades ----- */
  @RequirePermission("academics:read")
  @Get("academics/grades")
  async grades(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(YearFilter)) q: z.infer<typeof YearFilter>) {
    const where = and(eq(grades.schoolId, ctx.schoolId), q.academicYearId ? eq(grades.academicYearId, q.academicYearId) : undefined);
    return (await this.db.select().from(grades).where(where).orderBy(asc(grades.displayOrder))).map(clean);
  }

  @RequirePermission("academics:read")
  @Get("academics/grades/:id")
  async grade(@Ctx() ctx: RequestCtx, @Param("id") id: string) {
    const [g] = await this.db.select().from(grades).where(and(eq(grades.id, id), eq(grades.schoolId, ctx.schoolId)));
    if (!g) throw notFound("Grade");
    return clean(g);
  }

  @RequirePermission("academics:write")
  @Post("academics/grades")
  async createGrade(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(GradeCreate)) b: z.infer<typeof GradeCreate>) {
    await this.year(ctx, b.academicYearId);
    return this.db.transaction(async (tx) => {
      const [g] = await tx.insert(grades).values({ id: newId("g"), schoolId: ctx.schoolId, ...b }).returning();
      await this.audit.record(tx, ctx, "CREATE", "grade", g.id, `Created grade ${g.name}`);
      return clean(g);
    });
  }

  @RequirePermission("academics:write")
  @Patch("academics/grades/:id")
  async patchGrade(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(GradePatch)) b: z.infer<typeof GradePatch>) {
    return this.db.transaction(async (tx) => {
      const [g] = await tx.update(grades).set(b).where(and(eq(grades.id, id), eq(grades.schoolId, ctx.schoolId))).returning();
      if (!g) throw notFound("Grade");
      await this.audit.record(tx, ctx, b.status === "INACTIVE" ? "ARCHIVE" : "UPDATE", "grade", id, `Updated grade ${g.name}`);
      return clean(g);
    });
  }

  /* ----- sections ----- */
  @RequirePermission("academics:read")
  @Get("academics/sections")
  async sections(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(YearFilter)) q: z.infer<typeof YearFilter>) {
    const where = and(eq(sections.schoolId, ctx.schoolId), q.academicYearId ? eq(sections.academicYearId, q.academicYearId) : undefined);
    return (await this.db.select().from(sections).where(where)).map(clean);
  }

  @RequirePermission("academics:read")
  @Get("academics/sections/:id")
  async section(@Ctx() ctx: RequestCtx, @Param("id") id: string) {
    const [s] = await this.db.select().from(sections).where(and(eq(sections.id, id), eq(sections.schoolId, ctx.schoolId)));
    if (!s) throw notFound("Section");
    return clean(s);
  }

  @RequirePermission("academics:write")
  @Post("academics/sections")
  async createSection(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(SectionCreate)) b: z.infer<typeof SectionCreate>) {
    const g = await this.grade(ctx, b.gradeId);
    return this.db.transaction(async (tx) => {
      const [s] = await tx.insert(sections).values({ id: newId("sec"), schoolId: ctx.schoolId, academicYearId: g.academicYearId, ...b }).returning();
      await this.audit.record(tx, ctx, "CREATE", "section", s.id, `Created section ${g.name} - ${s.name}`);
      return clean(s);
    });
  }

  @RequirePermission("academics:write")
  @Patch("academics/sections/:id")
  async patchSection(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(SectionPatch)) b: z.infer<typeof SectionPatch>) {
    return this.db.transaction(async (tx) => {
      const [s] = await tx.update(sections).set(b).where(and(eq(sections.id, id), eq(sections.schoolId, ctx.schoolId))).returning();
      if (!s) throw notFound("Section");
      await this.audit.record(tx, ctx, b.status === "INACTIVE" ? "ARCHIVE" : "UPDATE", "section", id, `Updated section ${id}`);
      return clean(s);
    });
  }

  /* ----- subjects ----- */
  @RequirePermission("subjects:read")
  @Get("subjects")
  async subjects(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(YearFilter)) q: z.infer<typeof YearFilter>) {
    const where = and(eq(subjects.schoolId, ctx.schoolId), q.academicYearId ? eq(subjects.academicYearId, q.academicYearId) : undefined);
    return (await this.db.select().from(subjects).where(where).orderBy(asc(subjects.code))).map(clean);
  }

  @RequirePermission("subjects:write")
  @Post("subjects")
  async createSubject(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(SubjectCreate)) b: z.infer<typeof SubjectCreate>) {
    await this.year(ctx, b.academicYearId);
    return this.db.transaction(async (tx) => {
      const [s] = await tx.insert(subjects).values({ id: newId("sub"), schoolId: ctx.schoolId, ...b, code: b.code.toUpperCase() }).returning();
      await this.audit.record(tx, ctx, "CREATE", "subject", s.id, `Created subject ${s.code}`);
      return clean(s);
    });
  }

  @RequirePermission("subjects:write")
  @Patch("subjects/:id")
  async patchSubject(@Ctx() ctx: RequestCtx, @Param("id") id: string, @Body(new ZodPipe(SubjectPatch)) b: z.infer<typeof SubjectPatch>) {
    return this.db.transaction(async (tx) => {
      const [s] = await tx.update(subjects).set({ ...b, ...(b.code ? { code: b.code.toUpperCase() } : {}) })
        .where(and(eq(subjects.id, id), eq(subjects.schoolId, ctx.schoolId))).returning();
      if (!s) throw notFound("Subject");
      await this.audit.record(tx, ctx, b.status === "INACTIVE" ? "ARCHIVE" : "UPDATE", "subject", id, `Updated subject ${s.code}`);
      return clean(s);
    });
  }
}
