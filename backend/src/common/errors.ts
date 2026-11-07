import {
  type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger, type PipeTransform,
} from "@nestjs/common";
import type { Response } from "express";
import { ZodError, type ZodType } from "zod";

/** Errors carry a stable machine code plus a human message the UI can show. */
export class ApiException extends HttpException {
  constructor(status: number, public readonly code: string, message: string, public readonly details?: unknown) {
    super({ statusCode: status, code, message, details }, status);
  }
}
export const badRequest = (message: string, details?: unknown) => new ApiException(400, "VALIDATION_FAILED", message, details);
export const unauthorized = (message = "Sign in required") => new ApiException(401, "UNAUTHENTICATED", message);
export const forbidden = (message = "You do not have access to this") => new ApiException(403, "FORBIDDEN", message);
export const notFound = (what: string) => new ApiException(404, "NOT_FOUND", `${what} not found`);
export const conflict = (message: string) => new ApiException(409, "CONFLICT", message);
export const tooMany = (message: string) => new ApiException(429, "RATE_LIMITED", message);

/** Validates and strips a body/query with a Zod schema (unknown keys rejected when the schema is strict). */
export class ZodPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value ?? {});
    if (!r.success) {
      const issues = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
      throw badRequest(issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join("; "), issues);
    }
    return r.data;
  }
}

const PG_CODES: Record<string, [number, string, string]> = {
  "23505": [409, "CONFLICT", "A record with these details already exists"],
  "23503": [409, "CONFLICT", "This change refers to a record that does not exist or is still in use"],
  "23514": [400, "VALIDATION_FAILED", "The values break a data rule"],
  "23502": [400, "VALIDATION_FAILED", "A required value is missing"],
  "22P02": [400, "VALIDATION_FAILED", "A value has the wrong format"],
  "22007": [400, "VALIDATION_FAILED", "A date has the wrong format"],
  "22008": [400, "VALIDATION_FAILED", "A date is out of range"],
};

/** Maps every error to { statusCode, code, message } — never leaks stack traces or SQL. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger("Api");

  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<{ method: string; url: string; id?: string }>();
    let status = 500, code = "INTERNAL", message = "Something went wrong", details: unknown;

    const pg = findPgError(err);
    if (err instanceof ApiException) {
      status = err.getStatus(); code = err.code; message = err.message; details = err.details;
    } else if (err instanceof HttpException) {
      status = err.getStatus();
      const body = err.getResponse();
      message = typeof body === "string" ? body : ((body as { message?: string | string[] }).message?.toString() ?? err.message);
      code = status === 404 ? "NOT_FOUND" : status === 400 ? "VALIDATION_FAILED" : status === 403 ? "FORBIDDEN" : "HTTP_ERROR";
    } else if (err instanceof ZodError) {
      status = 400; code = "VALIDATION_FAILED"; message = err.issues.map((i) => i.message).join("; ");
    } else if (pg) {
      if (pg.code === "P0001") { status = 409; code = "RULE_VIOLATION"; message = pg.message; }
      else if (PG_CODES[pg.code]) [status, code, message] = PG_CODES[pg.code];
    }
    if (status >= 500) this.log.error(`${req.method} ${req.url} [${req.id ?? "-"}] ${err instanceof Error ? err.stack : String(err)}`);
    res.status(status).json({ statusCode: status, code, message, ...(details ? { details } : {}), requestId: req.id });
  }
}

/** Drizzle wraps driver errors; walk the cause chain to find the Postgres one. */
function findPgError(err: unknown): { code: string; message: string } | undefined {
  for (let e = err as { code?: unknown; message?: string; cause?: unknown } | undefined, i = 0; e && i < 5; e = e.cause as typeof e, i++) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return { code: e.code, message: e.message ?? "" };
  }
  return undefined;
}

export { HttpStatus };
