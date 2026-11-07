# Anekant School OS (ERP)

The school ERP for Anekant Education Society, built by AASIOM Technologies.

| Folder | What it is |
|---|---|
| [`frontend/`](frontend/README.md) | Next.js 15 web app for every role (admin, principal, teacher, accountant, office staff, parent, student) |
| [`backend/`](backend/README.md) | NestJS REST API (`/api/v1`) on PostgreSQL: auth, academics, students, staff, attendance, fees, exams, timetable, homework, notices, approvals, admissions, audit |

## Quick start (local, synthetic data)

```bash
# 1. API: http://localhost:4000 (embedded database, no install needed)
cd backend && npm install && npm run db:reset && npm run dev

# 2. Web app: http://localhost:3000
cd frontend && npm install
printf 'NEXT_PUBLIC_API_BASE_URL=http://localhost:4000\nNEXT_PUBLIC_USE_MOCK=false\n' > .env.local
npm run dev
```

Sign in as `admin@anekant.edu.in` with password `Anekant@2026`. The other demo accounts are listed in [backend/README.md](backend/README.md#demo-accounts).

All bundled data is synthetic. Read the security notes in `backend/README.md` before using real data.
