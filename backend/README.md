# IOS School OS — Backend

The REST API for the Shivar Education Society School ERP. Built with NestJS, PostgreSQL (Drizzle ORM) and Zod, following the consolidated SRS (CD1, 7 Nov 2026). It serves everything the frontend in `../frontend` calls, under `/api/v1`, using the same response shapes as the frontend's contract (`frontend/src/lib/api/mock.ts`).

All data shipped with it is **synthetic**. Do not load real student, guardian or staff data until the SRS gates are closed: production sign-in policy (SD-008), legal review (DPDP) and hosting/backup decisions.

## Run it

You need Node 22 or newer. PostgreSQL is optional: without `DATABASE_URL` the API uses **PGlite**, Postgres compiled to WebAssembly and stored in `./.data`, so it runs with no database install.

```bash
cd backend
npm install
cp .env.example .env        # optional; defaults work for local use
npm run db:reset            # create tables + load the demo school (~1 min)
npm run dev                 # http://127.0.0.1:4000/api/v1
```

Then point the frontend at it in `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
NEXT_PUBLIC_USE_MOCK=false
```

The frontend's origin must be listed in `CORS_ORIGINS` (default `http://localhost:3000`).

### Demo accounts

`npm run db:seed` / `db:reset` create one account per role. The password is `SEED_DEMO_PASSWORD` (default `Ios@2026`). Change it before anyone else can reach the server.

| Role | Email | Linked to |
|---|---|---|
| School admin | admin@iosjaysingpur.in | — |
| Principal | principal@iosjaysingpur.in | staff st-001 |
| Teacher | rakesh.joshi@iosjaysingpur.in | staff st-004 |
| Accountant | accounts@iosjaysingpur.in | staff st-022 |
| Office staff | office@iosjaysingpur.in | staff st-024 |
| Parent | parent@mail.com | two children |
| Student | student@iosjaysingpur.in | own record |

### Using real PostgreSQL

```env
DATABASE_URL=postgres://erp:erp@localhost:5432/school_os
```

Use PostgreSQL 16 or 17. `npm run db:migrate` applies migrations, and `npm start` also applies them on boot. Use `npm run build && npm start` for production.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API with reload (ts-node-dev) |
| `npm run build` / `npm start` | Compile to `dist/` and run |
| `npm run db:migrate` | Apply migrations in `drizzle/` |
| `npm run db:seed` | Load the demo school into an empty database |
| `npm run db:reset` | Drop everything, migrate, seed (refused when `NODE_ENV=production`) |
| `npm run db:generate` | Generate a migration after changing `src/database/schema.ts` |
| `npm test` | End-to-end API tests on an in-memory database (~2 min) |
| `npm run typecheck` | TypeScript check |

## Layout

```
src/
  main.ts, app.factory.ts, app.module.ts   bootstrap: /api/v1, helmet, CORS, no-store, request ids
  config.ts                                env settings
  common/
    auth.guard.ts        global, deny-by-default guard: session → Origin check → permission
    permissions.ts       role → permission matrix (the one place to change access)
    scope.service.ts     record-level access (own children, own sections)
    audit.service.ts     audit rows written in the same transaction as the change
    errors.ts            Zod validation pipe + error filter → { statusCode, code, message }
  database/
    schema.ts            all tables and enums
    db.ts                PostgreSQL or PGlite
    seed/                synthetic demo school (same data as the frontend's demo mode)
  modules/               auth, academics, students, staff, attendance, fees, exams,
                         timetable, homework, engagement (notices/calendar/approvals/admissions),
                         operations (dashboard/library/transport/audit/health), users
drizzle/                 SQL migrations (0001 = integrity triggers)
test/api.e2e.test.ts     end-to-end tests
```

## Security model

- **Sign-in:** email + password (scrypt hashes). Five failures in 15 minutes lock the account for 15 minutes. Every failure returns the same message.
- **Sessions:** a random 256-bit token sent as an `httpOnly; SameSite=Strict` cookie (`Secure` in production). Only its SHA-256 hash is stored. Sessions end after 30 minutes idle or 12 hours absolute (configurable). Changing a user's password, role or status ends that user's sessions. `Authorization: Bearer` is accepted for non-browser clients.
- **CSRF:** cookie-authenticated writes must carry an `Origin` (or `Referer`) from `CORS_ORIGINS`.
- **Authorisation:** every route declares `@Public()`, `@RequireSession()` or `@RequirePermission(...)`. A route that declares nothing is refused.
- **Record scoping:** parents see only linked children, students only themselves, and teachers only the sections they are assigned to. Teachers enter marks and homework only for subjects they teach. Salaries are hidden from roles without `staff:salary`.
- **Tenancy:** every table carries `school_id`, and every query filters on the caller's school.
- **Integrity in the database:** unique admission/enrollment numbers, one active enrollment per student, one class teacher per section, valid amounts and marks, and enrollment dates inside the academic year. A student who is still enrolled cannot be inactivated. Academic-year dates lock once enrollments exist. The audit table is append-only (a trigger blocks UPDATE and DELETE).
- **Audit:** every change, sign-in and sign-out writes an audit row in the same transaction. Summaries carry identifiers, not admission or enrollment numbers (SRS NEW-PRIV-02).
- **Data minimisation:** caste/category and religion are **not stored** (SRS 3.3). The API returns `"—"` for those fields.

## Role permissions (proposed — not school-approved)

Only `SCHOOL_ADMIN` is verified in the SRS. The other rows implement the SRS's *proposed* matrix (Ch. 4.2) and match the screens the frontend shows each role. Edit `src/common/permissions.ts` once the school decides G08, G09/Q4, Q5 and SD-033.

| Role | Can |
|---|---|
| School admin | everything |
| Principal | read everything; decide approvals; attendance, marks, homework, notices, calendar, admissions; audit log |
| Teacher | own sections: roster, attendance, marks, homework, results; timetable; staff directory without salaries |
| Accountant | fees (collect, receipts, summary), student list, salary report, dashboard |
| Office staff | admissions pipeline, new students and guardians, library, transport |
| Parent | linked children: profile, attendance, results, fees (pay online), homework, timetable, transport |
| Student | own profile, attendance, results, homework (mark submitted), timetable, library |

## API

All paths are under `/api/v1`. Lists take `page` and `pageSize` and return `{ items, total, page, pageSize }`.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/session` · `GET /auth/me` · `DELETE /auth/session` |
| Academics | `GET /academics/structure` · `GET/POST /academics/years` · `GET/PATCH /academics/years/:id` · same for `grades`, `sections` · `GET/POST /subjects` · `PATCH /subjects/:id` |
| Students | `GET/POST /students` · `GET/PATCH /students/:id` · `GET /students/:id/profile` · `GET /students/:id/enrollment(s)` · `POST /students/:id/enrollments` (enroll or atomic transfer) · `PATCH /students/:id/enrollments/:eid` (close) · `POST /students/:id/guardians` · `PATCH /students/:id/guardians/:gid` · `GET /guardians` · `GET/PATCH /guardians/:id` |
| Staff | `GET/POST /staff` · `GET/PATCH /staff/:id` · `GET/POST /staff/leaves` · `GET/POST /departments`, `/designations` + `PATCH /:id` · `GET/POST /teaching-assignments` · `PATCH /teaching-assignments/:id` · `GET /teaching-assignments/:id/roster` |
| Attendance | `GET/POST /attendance/sections/:id?date=` · `GET /attendance/overview` |
| Fees | `GET /fees/summary` · `GET /fees/invoices` · `GET/POST /fees/payments` · `GET /fees/components` |
| Exams | `GET/POST /exams` · `PATCH /exams/:id` (status) · `GET/PATCH /exams/:id/marks` · `GET /exams/:id/results?sectionId=` |
| Timetable | `GET /timetable/sections/:id` · `GET /timetable/staff/:id` · `PUT /timetable/sections/:id/:day/:period` (rejects double-booking) |
| Homework | `GET/POST /homework` · `POST /homework/:id/submissions` |
| Communication | `GET/POST /notices` (filtered by audience) · `GET/POST /calendar/events` |
| Workflow | `GET /approvals` · `POST /approvals/:id/decision` · `GET/POST /admissions` · `PATCH /admissions/:id` |
| Other | `GET /dashboard/summary` · `GET /library/books` · `GET /library/issues` · `GET /transport/routes` · `GET /audit-events` · `GET/POST /users` · `PATCH /users/:id` · `GET /health` |

Errors look like `{ "statusCode": 409, "code": "CONFLICT", "message": "Admission number already exists in this school", "requestId": "…" }`. The codes are `VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RULE_VIOLATION` and `RATE_LIMITED`.

## Not done yet (waiting on decisions or integrations)

- Payment gateway (SD-033): online parent payments are recorded as reported, with no gateway verification.
- SMS/WhatsApp/email delivery, document/certificate storage, and Saral/APAAR exports.
- MFA and identity-provider sign-in (SD-008). The sign-in lockout is in-memory, so a multi-instance deployment needs Redis or a database table.
- Stale-write detection (version columns, NEW-STU-02) and composite `(school_id, id)` foreign keys.
- Backups, monitoring and hosting (NEW-OPS-01/02).
