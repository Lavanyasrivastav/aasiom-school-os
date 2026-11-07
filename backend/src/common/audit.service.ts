import { Injectable } from "@nestjs/common";
import type { Db, Tx } from "../database/db";
import { auditEvents } from "../database/schema";
import type { RequestCtx } from "./context";
import { newId } from "./util";

type Action = (typeof auditEvents.$inferInsert)["action"];

/**
 * Writes audit rows. Call it with the same transaction as the change so the
 * change and its audit row commit (or roll back) together. Summaries hold
 * identifiers, not admission/enrollment numbers (SRS NEW-PRIV-02).
 */
@Injectable()
export class AuditService {
  async record(tx: Db | Tx, ctx: Pick<RequestCtx, "schoolId" | "userId" | "name" | "ip">, action: Action, entity: string, entityId: string | null, summary: string) {
    await tx.insert(auditEvents).values({
      id: newId("au"), schoolId: ctx.schoolId, actorUserId: ctx.userId, actor: ctx.name,
      action, entity, entityId, summary, ip: ctx.ip ?? null,
    });
  }
}
