import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Loads backend/.env (if present) without overriding real environment variables. */
function loadDotEnv() {
  const file = join(__dirname, "..", ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadDotEnv();

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);
const env = process.env;

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  databaseUrl: string;
  corsOrigins: string[];
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  cookieSecure: boolean;
  loginMaxFailures: number;
  loginWindowMinutes: number;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  return {
    port: num(env.PORT, 4000),
    host: env.HOST || "127.0.0.1",
    nodeEnv,
    databaseUrl: env.DATABASE_URL || "pglite:./.data/pglite",
    corsOrigins: (env.CORS_ORIGINS ?? "http://localhost:3000").split(",").map((s) => s.trim()).filter(Boolean),
    sessionIdleMinutes: num(env.SESSION_IDLE_MINUTES, 30),
    sessionAbsoluteHours: num(env.SESSION_ABSOLUTE_HOURS, 12),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : nodeEnv === "production",
    loginMaxFailures: num(env.LOGIN_MAX_FAILURES, 5),
    loginWindowMinutes: num(env.LOGIN_WINDOW_MINUTES, 15),
    ...overrides,
  };
}

export const SESSION_COOKIE = "sos_session";
