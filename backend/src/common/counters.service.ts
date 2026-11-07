import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { Tx } from "../database/db";
import { counters } from "../database/schema";

/** Gap-free per-school sequences (receipt numbers, enrollment numbers). Must run inside the caller's transaction. */
@Injectable()
export class CountersService {
  async next(tx: Tx, schoolId: string, key: string): Promise<number> {
    const [row] = await tx.insert(counters).values({ schoolId, key, value: 1 })
      .onConflictDoUpdate({ target: [counters.schoolId, counters.key], set: { value: sql`${counters.value} + 1` } })
      .returning({ value: counters.value });
    return row.value;
  }
}
