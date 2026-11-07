/**
 * Database CLI:  migrate | seed | reset
 *   npm run db:migrate   apply migrations
 *   npm run db:seed      migrate, then load the synthetic demo school (empty database only)
 *   npm run db:reset     drop everything, migrate and seed again
 */
import { rmSync } from "node:fs";
import { sql } from "drizzle-orm";
import { loadConfig } from "../config";
import { openDatabase } from "./db";
import { seed } from "./seed/seed";

async function main() {
  const cmd = process.argv[2];
  const config = loadConfig();
  if (!["migrate", "seed", "reset"].includes(cmd)) throw new Error("usage: cli.ts migrate|seed|reset");
  if (cmd === "reset" && config.nodeEnv === "production") throw new Error("Refusing to reset a production database");

  if (cmd === "reset" && config.databaseUrl.startsWith("pglite:") && config.databaseUrl !== "pglite:memory") {
    rmSync(config.databaseUrl.slice("pglite:".length), { recursive: true, force: true });
  }
  const handle = await openDatabase(config.databaseUrl);
  try {
    if (cmd === "reset" && !config.databaseUrl.startsWith("pglite:")) {
      await handle.db.execute(sql`drop schema if exists drizzle cascade`);
      await handle.db.execute(sql`drop schema public cascade`);
      await handle.db.execute(sql`create schema public`);
    }
    await handle.migrate();
    console.log("Migrations applied.");
    if (cmd === "seed" || cmd === "reset") {
      const password = process.env.SEED_DEMO_PASSWORD || "Anekant@2026";
      const t = Date.now();
      const r = await seed(handle.db, { password });
      console.log(`Seeded ${r.students} students, ${r.staff} staff, ${r.attendanceRows} attendance rows in ${((Date.now() - t) / 1000).toFixed(1)}s.`);
      console.log(`Demo accounts (password from SEED_DEMO_PASSWORD${process.env.SEED_DEMO_PASSWORD ? "" : ", default Anekant@2026"}):\n  ${r.accounts.join("\n  ")}`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
