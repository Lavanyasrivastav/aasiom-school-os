import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { createApp } from "./app.factory";
import { loadConfig } from "./config";
import { openDatabase } from "./database/db";

async function main() {
  const config = loadConfig();
  const handle = await openDatabase(config.databaseUrl);
  await handle.migrate();
  const app = await createApp(handle.db, config);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  new Logger("Bootstrap").log(`Anekant School OS API on http://${config.host}:${config.port}/api/v1 (db: ${config.databaseUrl.startsWith("pglite:") ? config.databaseUrl : "postgres"})`);
  const stop = async () => { await app.close(); await handle.close(); process.exit(0); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
