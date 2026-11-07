import { Body, Controller, Get, Inject, Post, Query } from "@nestjs/common";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { AuditService } from "../../common/audit.service";
import { Ctx, type RequestCtx, RequirePermission } from "../../common/context";
import { badRequest, conflict, forbidden, notFound, ZodPipe } from "../../common/errors";
import { CountersService } from "../../common/counters.service";
import { LookupsService } from "../../common/lookups.service";
import { can } from "../../common/permissions";
import { ScopeService } from "../../common/scope.service";
import { newId, pageOf, sum, todayIn } from "../../common/util";
import { zId, zOpt, zPage } from "../../common/validation";
import { DB, type Db } from "../../database/db";
import { academicYears, enrollments, feeComponents, feeInvoices, payments, students } from "../../database/schema";
import { invoiceOut, invoiceStatus, paymentOut } from "../students/students.service";

const zMode = z.enum(["CASH", "UPI", "CARD", "CHEQUE", "NET_BANKING"]);
const InvoiceQuery = z.object({ status: zOpt(z.enum(["PAID", "PARTIAL", "PENDING", "OVERDUE"])), q: zOpt(z.string().max(100)), studentId: zOpt(zId), ...zPage });
const PaymentQuery = z.object({ studentId: zOpt(zId), ...zPage });
const Collect = z.object({ invoiceId: zId, amount: z.number().int().positive().max(10_000_000), mode: zMode }).strict();
const ONLINE = new Set(["UPI", "CARD", "NET_BANKING"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

@Controller("fees")
export class FeesController {
  constructor(
    @Inject(DB) private readonly db: Db, private readonly audit: AuditService, private readonly scope: ScopeService,
    private readonly lookups: LookupsService, private readonly counters: CountersService,
  ) {}

  /** Student name, admission number and class label for each student id. */
  private async studentInfo(schoolId: string, ids?: string[]) {
    const [st, ens, lk] = await Promise.all([
      this.db.select({ id: students.id, fullName: students.fullName, admissionNumber: students.admissionNumber }).from(students)
        .where(and(eq(students.schoolId, schoolId), ids ? inArray(students.id, ids.length ? ids : ["-"]) : undefined)),
      this.db.select({ studentId: enrollments.studentId, sectionId: enrollments.sectionId, gradeId: enrollments.gradeId, status: enrollments.status }).from(enrollments)
        .where(and(eq(enrollments.schoolId, schoolId), ids ? inArray(enrollments.studentId, ids.length ? ids : ["-"]) : undefined)).orderBy(asc(enrollments.startDate)),
      this.lookups.load(schoolId),
    ]);
    const enr = new Map<string, (typeof ens)[number]>();
    for (const e of ens) if (!enr.has(e.studentId) || e.status === "ACTIVE" || enr.get(e.studentId)!.status !== "ACTIVE") enr.set(e.studentId, e);
    return new Map(st.map((s) => [s.id, { studentName: s.fullName, admissionNumber: s.admissionNumber, className: lk.label(enr.get(s.id)?.sectionId), gradeId: enr.get(s.id)?.gradeId }]));
  }

  @RequirePermission("fees:summary")
  @Get("summary")
  async summary(@Ctx() ctx: RequestCtx) {
    const sid = ctx.schoolId, today = todayIn();
    const [inv, pays, info, lk, [year]] = await Promise.all([
      this.db.select().from(feeInvoices).where(eq(feeInvoices.schoolId, sid)),
      this.db.select().from(payments).where(eq(payments.schoolId, sid)),
      this.studentInfo(sid),
      this.lookups.load(sid),
      this.db.select().from(academicYears).where(and(eq(academicYears.schoolId, sid), eq(academicYears.isCurrent, true))),
    ]);
    const net = (i: (typeof inv)[number]) => i.amount - i.concession;
    const overdue = sum(inv.filter((i) => i.dueDate < today).map((i) => Math.max(0, net(i) - i.paid)));
    // Months from the academic year's start to this month.
    const months: { month: string; collected: number }[] = [];
    if (year) {
      for (let d = new Date(year.startDate.slice(0, 7) + "-01T00:00:00Z"); d.toISOString().slice(0, 7) <= today.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
        const ym = d.toISOString().slice(0, 7);
        months.push({ month: MONTHS[d.getUTCMonth()], collected: sum(pays.filter((p) => p.date.startsWith(ym)).map((p) => p.amount)) });
      }
    }
    const modeTotals = new Map<string, number>();
    for (const p of pays) modeTotals.set(p.mode, (modeTotals.get(p.mode) ?? 0) + p.amount);
    const grades = [...lk.grade.values()].filter((g) => g.academicYearId === year?.id).sort((a, b) => a.displayOrder - b.displayOrder);
    return {
      billed: sum(inv.map(net)),
      collected: sum(inv.map((i) => i.paid)),
      overdue,
      concessions: sum(inv.map((i) => i.concession)),
      today: sum(pays.filter((p) => p.date === today).map((p) => p.amount)),
      months,
      modes: [...modeTotals].map(([mode, amount]) => ({ mode, amount })).sort((a, b) => b.amount - a.amount),
      byGrade: grades.map((g) => {
        const gi = inv.filter((i) => info.get(i.studentId)?.gradeId === g.id);
        return { grade: g.name.replace("Class ", ""), billed: sum(gi.map(net)), collected: sum(gi.map((i) => i.paid)) };
      }),
      defaulters: new Set(inv.filter((i) => invoiceStatus(i, today) === "OVERDUE").map((i) => i.studentId)).size,
    };
  }

  @RequirePermission("fees:read")
  @Get("invoices")
  async invoices(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(InvoiceQuery)) p: z.infer<typeof InvoiceQuery>) {
    const only = this.scope.studentIds(ctx);
    const ids = only ?? (p.studentId ? [p.studentId] : undefined);
    const [inv, info] = await Promise.all([
      this.db.select().from(feeInvoices).where(and(eq(feeInvoices.schoolId, ctx.schoolId), ids ? inArray(feeInvoices.studentId, ids.length ? ids : ["-"]) : undefined)),
      this.studentInfo(ctx.schoolId, ids),
    ]);
    const today = todayIn();
    let rows = inv.map((i) => {
      const s = info.get(i.studentId);
      return { ...invoiceOut(i, today), studentName: s?.studentName ?? "", admissionNumber: s?.admissionNumber ?? "", className: s?.className ?? "—", balance: i.amount - i.concession - i.paid };
    });
    if (p.status) rows = rows.filter((r) => r.status === p.status);
    if (p.q) { const q = p.q.toLowerCase(); rows = rows.filter((r) => r.studentName.toLowerCase().includes(q) || r.admissionNumber.toLowerCase().includes(q)); }
    rows.sort((a, b) => b.balance - a.balance || a.dueDate.localeCompare(b.dueDate));
    return pageOf(rows, p.page, p.pageSize);
  }

  @RequirePermission("fees:read")
  @Get("payments")
  async payments(@Ctx() ctx: RequestCtx, @Query(new ZodPipe(PaymentQuery)) p: z.infer<typeof PaymentQuery>) {
    const only = this.scope.studentIds(ctx);
    const ids = only ?? (p.studentId ? [p.studentId] : undefined);
    const [rows, info] = await Promise.all([
      this.db.select().from(payments).where(and(eq(payments.schoolId, ctx.schoolId), ids ? inArray(payments.studentId, ids.length ? ids : ["-"]) : undefined))
        .orderBy(desc(payments.date), desc(payments.createdAt)),
      this.studentInfo(ctx.schoolId, ids),
    ]);
    return pageOf(rows.map((x) => {
      const s = info.get(x.studentId);
      return { ...paymentOut(x), studentName: s?.studentName ?? "", admissionNumber: s?.admissionNumber ?? "", className: s?.className ?? "—" };
    }), p.page, p.pageSize);
  }

  @RequirePermission("fees:read")
  @Get("components")
  async components(@Ctx() ctx: RequestCtx) {
    const rows = await this.db.select().from(feeComponents).where(eq(feeComponents.schoolId, ctx.schoolId)).orderBy(asc(feeComponents.id));
    return rows.map(({ schoolId: _s, ...c }) => c);
  }

  /**
   * Records a payment against an invoice. Office roles collect any mode;
   * parents pay their own children's invoices with an online mode.
   * Payment gateway integration is pending (SD-033) — the payment is recorded as reported.
   */
  @RequirePermission("fees:read")
  @Post("payments")
  async collect(@Ctx() ctx: RequestCtx, @Body(new ZodPipe(Collect)) b: z.infer<typeof Collect>) {
    const office = can(ctx.role, "fees:collect");
    if (!office && !can(ctx.role, "fees:pay")) throw forbidden();
    if (!office && !ONLINE.has(b.mode)) throw badRequest("Online payments must use UPI, card or net banking");
    const today = todayIn();

    return this.db.transaction(async (tx) => {
      const [inv] = await tx.select().from(feeInvoices).where(and(eq(feeInvoices.id, b.invoiceId), eq(feeInvoices.schoolId, ctx.schoolId))).for("update");
      if (!inv) throw notFound("Invoice");
      if (!office && !ctx.studentIds.includes(inv.studentId)) throw forbidden("You can only pay your own children's fees");
      const balance = inv.amount - inv.concession - inv.paid;
      if (balance <= 0) throw conflict("This invoice is already paid");
      if (b.amount > balance) throw badRequest(`Amount is more than the balance of ₹${balance.toLocaleString("en-IN")}`);

      const paid = inv.paid + b.amount;
      await tx.update(feeInvoices).set({ paid, status: invoiceStatus({ ...inv, paid }, today) }).where(eq(feeInvoices.id, inv.id));
      const n = await this.counters.next(tx, ctx.schoolId, "receipt");
      const [p] = await tx.insert(payments).values({
        id: newId("pay"), schoolId: ctx.schoolId, receiptNo: `RCPT/${today.slice(2, 4)}/${String(n).padStart(5, "0")}`,
        studentId: inv.studentId, invoiceId: inv.id, amount: b.amount, mode: b.mode, date: today,
        collectedBy: office ? ctx.name : `Online (${ctx.name})`, collectedByUserId: ctx.userId,
      }).returning();
      await this.audit.record(tx, ctx, "PAYMENT", "fee_payment", p.id, `Recorded ₹${b.amount.toLocaleString("en-IN")} via ${b.mode} on invoice ${inv.id} (receipt ${p.receiptNo})`);
      return paymentOut(p);
    });
  }
}
