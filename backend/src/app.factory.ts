import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { type INestApplication, Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { AppModule } from "./app.module";
import type { AppConfig } from "./config";
import type { Db } from "./database/db";

/** Builds the HTTP app: /api/v1 prefix, helmet, CORS allow-list, no-store, request ids, JSON logs. */
export async function createApp(db: Db, config: AppConfig, opts: { logger?: boolean } = {}): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(db, config), {
    logger: opts.logger === false ? false : ["log", "warn", "error"],
    bodyParser: true,
  });
  app.setGlobalPrefix("api/v1");
  app.set("trust proxy", "loopback");
  app.useBodyParser("json", { limit: "8mb" }); // homework uploads: up to 5 MB files sent as base64
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  });
  const log = new Logger("HTTP");
  app.use((req: Request & { id?: string }, res: Response, next: NextFunction) => {
    const header = req.headers["x-request-id"];
    req.id = typeof header === "string" && /^[\w-]{1,64}$/.test(header) ? header : randomUUID();
    res.setHeader("x-request-id", req.id);
    res.setHeader("Cache-Control", "no-store");
    const started = Date.now();
    res.on("finish", () => {
      if (opts.logger === false) return;
      log.log(JSON.stringify({ id: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - started }));
    });
    next();
  });
  return app;
}
