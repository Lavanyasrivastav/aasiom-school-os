# Backend integration guide

This guide is for the developer building the NestJS backend. The frontend never calls `fetch` from a page. **All data goes through one object, `api`, in `src/lib/api/`.** To connect the backend, you only change files in that folder.

## 1. Switch from demo data to the API

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000   # your NestJS origin, no trailing slash
NEXT_PUBLIC_USE_MOCK=false
```

Restart `npm run dev`. `src/lib/api/index.ts` then uses `httpApi` (`http.ts`) instead of `mockApi` (`mock.ts`).

The HTTP client:

- calls `${BASE}/api/v1/...` with `credentials: "include"`, so the httpOnly `SameSite=Strict` session cookie is sent.
- sends JSON bodies with `Content-Type: application/json`.
- on **401**, redirects to `/login?expired=1`.
- on any other non-2xx response, throws `ApiError(status, message)`. The `message` field from the NestJS error body is shown in the UI.

**CORS:** add the frontend origin to the backend allow-list. Cookie-based writes are already checked against it by the Origin check.

## 2. The contract

`mock.ts` is the contract. `export type Api = typeof mockApi`, and `httpApi` must satisfy the same type. If you change a response shape, TypeScript will show every screen that needs updating (`npm run typecheck`).

Field names follow the backend schema: `fullName`, `admissionNumber`, `dateOfBirth`, `status: ACTIVE|INACTIVE`, guardian `relationship: MOTHER|FATHER|GUARDIAN|OTHER`, enrollment `status: ACTIVE|COMPLETED|WITHDRAWN`, `staffCode`, `canTeach`, `responsibility: CLASS_TEACHER|SUBJECT_TEACHER`, and so on. See `src/lib/types.ts`.

### View models

Some screens need joined data, for example a student row with class name, primary guardian, attendance % and fee due (`StudentRow`). You have two options:

- **(a)** return it from the endpoint (recommended for lists, because it avoids N+1 calls), or
- **(b)** compose it inside `http.ts` from several calls.

### Pagination

List calls take `{ page, pageSize, q, ...filters }` and expect `{ items, total, page, pageSize }`.

## 3. Endpoint map

✔ = exists in the backend today (SRS, commit 59a227d). ✚ = proposed path for a module that is not built yet. You can rename these paths; only `http.ts` changes.

| Frontend call | Method & path | Status |
|---|---|---|
| `auth.signIn` | `POST /auth/session` `{email,password,role}` | ✔ session exists; credential sign-in pending (SD-008) |
| `academics.structure` | `GET /academics/structure` → `{years, grades, sections(+label,strength,classTeacher), subjects}` | ✔ (+ counts) |
| `students.list` | `GET /students?q&gradeId&sectionId&status&page&pageSize` | ✔ (+ view fields) |
| `students.get` | `GET /students/:id/profile` (+ guardians, enrollments, invoices, payments, results, attendanceDays, homework, timetable) | ✔ / ✚ |
| `students.create` | `POST /students` → `POST /students/:id/guardians` → `POST /students/:id/enrollments` | ✔ |
| `staff.list / get` | `GET /staff`, `GET /staff/:id` (+ assignments, timetable, leaves) | ✔ / ✚ |
| `staff.departments / designations` | `GET /departments`, `GET /designations` | ✔ |
| `staff.leaves` | `GET /staff/leaves` | ✚ |
| `attendance.roster / save / overview` | `GET/POST /attendance/sections/:id?date`, `GET /attendance/overview` | ✚ (G04/G05) |
| `fees.*` | `/fees/summary`, `/fees/invoices`, `/fees/payments` (GET/POST), `/fees/components` | ✚ (G01–G03) |
| `exams.*` | `/exams`, `/exams/:id/marks` (GET/PATCH), `/exams/:id/results` | ✚ (G06/G07) |
| `timetable.*` | `/timetable/sections/:id`, `/timetable/staff/:id` | ✚ |
| `homework.*` | `GET/POST /homework` | ✚ |
| `notices.*` | `GET/POST /notices` | ✚ |
| `approvals.*` | `GET /approvals`, `POST /approvals/:id/decision` | ✚ |
| `admissions.*` | `GET/POST /admissions`, `PATCH /admissions/:id` | ✚ |
| `calendar.events` | `GET /calendar/events` | ✚ (NEW-ADM-02) |
| `library.*`, `transport.*` | `/library/books`, `/library/issues`, `/transport/routes` | ✚ |
| `audit.list` | `GET /audit-events` | ✔ audit:read |
| `dashboard.summary` | `GET /dashboard/summary` | ✚ |

## 4. Roles and access

- Roles used by the UI: `SCHOOL_ADMIN`, `PRINCIPAL`, `TEACHER`, `ACCOUNTANT`, `STAFF`, `PARENT`, `STUDENT`. The backend has only the first three today. The others are proposals that need school approval.
- `src/lib/nav.ts` sets which menu items and routes each role sees. It is only a UX guard. **The backend must still enforce permissions** (PermissionGuard, fail-closed).
- The session user's `linkedIds` holds the staff id for a teacher, the linked students for a parent, and the student's own id for a student. The UI uses it to scope "my" data. The backend must scope the same way.

## 5. Mock-only pieces to replace

These currently work only in demo mode:

- `auth.demoUsers` and the "Preview as role" switcher (hidden automatically when the mock is off).
- The notification bell, message threads and broadcast send (static demo content in `AppShell.tsx` and `communication/page.tsx`).
- Settings forms (master data, permissions, users, integrations) and the staff, section and calendar "Add" modals. They show a toast but are not wired to the API yet. Add endpoints and call them from those components.
