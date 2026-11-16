# Aasiom School OS — Frontend

The web frontend for Aasiom School ERP, a general-purpose school management system. It is built with Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS, and supports light and dark themes. Every page fits phone, tablet and desktop screens.

Until the backend is ready, the app runs on a built-in **demo dataset**: about 940 students, 34 staff and 31 sections. None of it is real personal data.

## Run it

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
```

On the sign-in page, pick a role (Admin, Principal, Teacher, Accounts, Parent or Student) and click **Sign in**. In demo mode you can switch roles at any time from the user menu (top right → *Preview as role*).

Other commands:

```bash
npm run build && npm start   # production build
npm run typecheck            # TypeScript check
```

## What's included

| Area | Pages / features |
|---|---|
| Dashboards | One per role: admin, principal, teacher, accountant, parent (with a child switcher) and student |
| Approvals | Leave, fee concessions, teacher movement, certificates, result publishing and user access, with approve/reject and notes |
| Admissions | Drag-and-drop pipeline (inquiry → application → document check → decision → enrolled) with a funnel and checklists |
| Students | Search, filters, table/grid views, bulk select, CSV export, 3-step admission form and a full profile (guardians, academics, attendance register, fees, enrollment history) |
| Teachers & Staff | Directory, departments, leave requests and a profile with timetable, assignments and salary |
| Attendance | Fast P/A/L/H roll call, "all present", SMS to parents of absent students, 75% watchlist, trends; calendar view for parents and students |
| Classes & Subjects | Academic years → grades → sections (seat use, class teacher), subjects |
| Timetable | Weekly grid by class or by teacher, period editing and substitution, print |
| Homework | Assign with due date, track submissions; students mark work as submitted |
| Examinations | Exam schedule, keyboard-friendly marks entry with validation, results analysis, merit list, printable report card |
| Fees | Collection overview, dues and collection desk, printable receipts, fee structure; parents pay online |
| Documents | ID card (front and back), bonafide, 75% attendance, leaving and character certificates, fee demand letter. All have a live preview and print |
| Communication | Notice board, chat-style messages, SMS/WhatsApp/email broadcast with templates and credit estimate |
| Reports | Analytics dashboard and a report library (CSV/Excel export) |
| Extras | School calendar, library, transport routes, audit log, settings (school profile, master data, roles & permissions matrix, users, integrations, backup & security), profile and theme preference |
| Usability | Ctrl/⌘ + K command palette (search people and pages), notifications, toasts, skeleton loaders, empty and error states, role-based navigation and route guard |

## Project structure

```
src/
  app/
    login/                 sign-in
    (app)/                 everything behind sign-in (layout = auth guard + shell)
      dashboard/ students/ staff/ attendance/ academics/ timetable/ homework/
      examinations/ fees/ admissions/ approvals/ communication/ documents/
      reports/ calendar/ library/ transport/ settings/ audit/ profile/
  components/
    ui/                    design-system components (Button, Card, Modal, Tabs, …)
    charts/                chart wrappers (Recharts) using the theme palette
    layout/                AppShell, sidebar, command palette, theme toggle
    dashboards/            role dashboards
  lib/
    api/                   ← the only place that talks to data (see INTEGRATION.md)
      index.ts             picks mock or HTTP
      mock.ts              demo implementation + the API contract (types)
      http.ts              real backend client (/api/v1)
    mock/data.ts           demo dataset
    types.ts               domain types (mirror the backend schema)
    nav.ts                 menu + which roles can open which page
    auth.tsx               session context
```

## Theming

Colours are CSS variables in `src/app/globals.css`: `:root` holds the light theme and `.dark` holds the dark theme. To change the brand, edit `--primary` and `--brand`. Chart colours (`--series-1…8`) use a palette that has been checked for colour-blind readability, with separate steps for light and dark.

## Connecting the backend

See **[INTEGRATION.md](./INTEGRATION.md)**.
