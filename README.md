# School Management System

A multi-tenant school management platform: public website, role-based dashboards (admin, teacher, student, super admin), and a Node.js API backed by PostgreSQL. The system covers exams, marks, automated merit lists, marksheet PDFs, attendance SMS, admissions, registration, notices, gallery, and more.

---

## Monorepo layout

Built with **pnpm workspaces**. Shared packages keep validation and UI consistent across apps.

```
School/
├── apps/server/            # NestJS API, Prisma, background workers
├── apps/dashboard-expo/    # Expo (web + Android + iOS) dashboard (admin / teacher / student / super_admin)
├── client-next/            # Next.js public school website
├── client/                 # Legacy public client (Vite)
├── workers/
│   └── edge/               # Cloudflare Worker — tenant routing + auth BFF
├── packages/
│   ├── shared-schemas/     # Zod schemas (frontend + backend)
│   └── common-ui/          # Shared UI primitives
├── docker-proxy/           # Local dev reverse proxy
└── apps/server/docs/       # Deep-dive technical docs (e.g. marksheets)
```

### Applications

| App              | Purpose                                            | Default dev port    |
| ---------------- | -------------------------------------------------- | ------------------- |
| **server**       | REST API, Prisma, RabbitMQ workers, PDF generation | `5000` (see `PORT`) |
| **client-next**  | Public institutional website                       | `3000`              |
| **workers/edge** | Tenant routing + cookie/session edge worker        | `8787`              |

---

## Architecture

```mermaid
flowchart LR
  subgraph clients [Clients]
    WEB[client-next Public site]
    APP[dashboard-expo Web + Native]
  end

  subgraph edge [Cloudflare Workers]
    EDGE[edge worker]
  end

  subgraph backend [Server]
    API[Express API]
    W[Marksheet Worker in-process]
    Q[RabbitMQ background jobs]
  end

  subgraph data [Data]
    PG[(PostgreSQL + RLS)]
    R2[(Cloudflare R2)]
    RD[(Redis)]
  end

  WEB --> EDGE
  APP --> EDGE
  EDGE --> API
  API --> PG
  API --> Q
  Q --> RD
  W --> Q
  W --> R2
  W --> PG
```

- **Multi-tenant:** Schools are isolated via subdomain routing and Postgres **row-level security (RLS)** (`school_id` context on each request).
- **Source of truth:** Postgres (`marks`, enrollments, exams). R2 and cache tables are disposable PDF cache.
- **Background jobs:** **RabbitMQ** — marksheet and attendance-sheet PDF queues. Redis stores small queue deduplication and priority metadata and also serves cache, throttling, and tenant-resolution needs.

---

## Features

### Academic & results

- **Exams** — create exams, assign classes, upload exam routine PDFs, publish/unpublish (`visible`).
- **Mark entry** — TOTAL or BREAKDOWN (CQ / MCQ / Practical) with validation; teachers limited to assigned sections.
- **View marks** — class grid sorted by subject **priority**; per-student details; download exam PDFs.
- **Merit & promotion** — class merit lists, `final_merit`, auto-promotion fields (`next_year_roll`, `next_year_section`).
- **Public results** — login with student ID + parent phone; **published exams only**.

### Marksheet PDF system (current)

All exam marksheets are rendered **only in a background worker** (PDFKit). HTTP handlers never render inline. Cached PDFs live in **Cloudflare R2** with hash-verified staleness.

| PDF type             | Who downloads                    | Auto background?                                                                              |
| -------------------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| **Per-student exam** | Student, teacher, admin, public  | Yes on publish, mark save (**if published**), teacher/head/level change, progress UI gap-fill |
| **Class bundle**     | Admin (`ALL`), teacher (section) | On download; auto only on teacher/head/level change                                           |
| **Session student**  | Student, teacher, admin          | On download only                                                                              |
| **Session year**     | Admin                            | On download only                                                                              |

**Publish vs hidden exams**

| Exam state                     | Save marks                         | PDF generation                        |
| ------------------------------ | ---------------------------------- | ------------------------------------- |
| **Hidden** (`visible = false`) | Saves to DB only                   | **On download** (any authorized role) |
| **Published**                  | Auto-invalidates per-student cache | Normal background + on download       |

**Progress UI** — View Marks and Exam PDF Routine poll `GET /api/marksheets/exams/:examId/status`, show generation progress, and list **outdated bundles** (`bundles.staleItems`) before download.

Full specification: [`apps/server/docs/marksheet-regeneration.md`](apps/server/docs/marksheet-regeneration.md)

### Students & admissions

- Online admission, merit/waiting lists, class 6 / 8 / 9 registration forms (Puppeteer PDFs for form output).
- Student CRUD, photos, fourth subject, alumni transition.

### Operations

- Teachers — profiles, signatures (used on marksheets), class assignments (`levels`).
- Head of institution message and signature on marksheets.
- Syllabus, holidays, citizen charter, class & exam routines.
- Notices with PDF attachments.

### Communication

- SMS — attendance alerts, templates, delivery logs (Bulk SMS API).
- Email — Brevo integration.

### Media

- Events and gallery with student upload + admin approval workflow.

---

## Role-based access

| Capability              | Admin |    Teacher    | Student  |       Public        |
| ----------------------- | :---: | :-----------: | :------: | :-----------------: |
| Manage exams / levels   |  ✅   |      ❌       |    ❌    |         ❌          |
| Enter / edit marks      |  ✅   | ✅ (assigned) |    ❌    |         ❌          |
| View class marks        |  ✅   | ✅ (assigned) |    ❌    |         ❌          |
| Download exam marksheet |  ✅   |      ✅       | ✅ (own) | ✅ (published only) |
| Download class bundle   |  ✅   | ✅ (section)  |    ❌    |         ❌          |
| Session year PDF        |  ✅   |      ❌       |    ❌    |         ❌          |
| Publish results         |  ✅   |      ❌       |    ❌    |         ❌          |
| Attendance / SMS        |  ✅   |      ✅       |    ❌    |         ❌          |
| Gallery approval        |  ✅   |      ❌       |    ❌    |         ❌          |

---

## Tech stack

| Layer              | Technology                                                      |
| ------------------ | --------------------------------------------------------------- |
| **Dashboard**      | Expo (React Native + web), React 19, TanStack Query, NativeWind |
| **Public site**    | Next.js 16, React 19, Tailwind 4                                |
| **API**            | Node.js, Express (ESM), TypeScript, Zod                         |
| **Database**       | PostgreSQL, Prisma, RLS per school                              |
| **Queue**          | RabbitMQ (amqplib), Redis (ioredis) for queue metadata          |
| **Marksheet PDFs** | PDFKit, pdf-to-img rasterization, hash cache on R2              |
| **Other PDFs**     | Puppeteer (admission / registration forms)                      |
| **Storage**        | Cloudflare R2 (primary), Cloudinary (images)                    |
| **Edge**           | Cloudflare Workers (tenant routing, auth BFF)                   |
| **Observability**  | Winston, Sentry (optional)                                      |

---

## Getting started

### Prerequisites

- Node.js 20+
- PostgreSQL
- Redis (cache, throttling, tenant resolution, and RabbitMQ queue metadata)
- RabbitMQ (required for marksheet and attendance-sheet workers)
- Cloudflare R2 credentials (for file storage and marksheet cache)

### Install

```bash
git clone https://github.com/Mutiur03/School.git
cd School
pnpm install
```

### Environment

Create env files from samples in each app:

| Path               | Purpose                                      |
| ------------------ | -------------------------------------------- |
| `apps/server/.env` | Database, JWT, Redis, R2, SMS, Brevo, Sentry |
| `client-next/.env` | Public site API / analytics                  |

**Server — required**

```env
DATABASE_URL=postgresql://...
JWT_SECRET=...
```

**Server — auth (optional)**

```env
TENANT_HOST_SUFFIX=-dashboard.torongo.dev   # optional, school-code lookup hosts
PLATFORM_ACCESS_CODE=XXX-XXXX                     # optional, opens super-admin sign-in in the app
```

See [apps/server/docs/native-auth.md](apps/server/docs/native-auth.md) for school codes, native token
transport and the rollout order.

**Server — marksheets & files**

```env
REDIS_HOST=127.0.0.1
RABBITMQ_URL=amqp://school_app:rabbitmq@127.0.0.1:5672
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=...
R2_PUBLIC_URL=https://...
```

**Server — optional tuning**

```env
MARKSHEET_WORKER_CONCURRENCY=1
MARKSHEET_SERVE_TIMEOUT_MS=180000
MARKSHEET_SERVE_POLL_MS=500
```

### Database

```bash
cd server
pnpm exec prisma generate
pnpm exec prisma migrate dev
pnpm run db:seed
```

### Run development

**All services (recommended on Linux/macOS):**

```bash
./run-all.sh
```

Starts server, client-next, shared package watchers and edge worker.

**Minimal (root package.json):**

```bash
pnpm run dev
```

**Individual:**

```bash
pnpm run dev:server
pnpm run dev:dashboard-expo
pnpm run dev:client-next
```

Ensure **Redis is running** before starting the server — the marksheet worker registers on boot.

### Production build

```bash
pnpm run build
# or separately:
pnpm run build:server
pnpm run build:client:core
```

---

## API overview (marks)

| Method  | Path                                                         | Auth                    | Description                                                                                    |
| ------- | ------------------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------- |
| `PUT`   | `/api/marks`                                                 | admin, teacher          | Save marks (bulk upsert)                                                                       |
| `GET`   | `/api/marks/roster?class&year[&section]`                     | admin, teacher          | Students for marks entry                                                                       |
| `GET`   | `/api/marks?class&year&exam`                                 | admin, teacher          | Class mark grid                                                                                |
| `GET`   | `/api/marks/students/:studentId?year&exam`                   | admin, teacher, student | One student's exam marks                                                                       |
| `GET`   | `/api/marks/students/:studentId/session?year`                | admin, teacher, student | Session marksheet preview                                                                      |
| `PATCH` | `/api/marks/students/:studentId/fourth-subject`              | admin, teacher          | Set/clear 4th subject                                                                          |
| `PATCH` | `/api/marks/fourth-subjects`                                 | admin                   | Bulk 4th subject (9/10)                                                                        |
| `GET`   | `/api/marksheets/students/:studentId?year&exam`              | admin, teacher, student | Per-student exam PDF                                                                           |
| `GET`   | `/api/marksheets/students/:studentId/session?year`           | admin, teacher, student | Session student PDF                                                                            |
| `GET`   | `/api/marksheets/session?year`                               | admin                   | Session year PDF                                                                               |
| `GET`   | `/api/marksheets/classes/:class/bundle?year&exam[&section]`  | admin, teacher          | Class bundle (`{ url }`)                                                                       |
| `GET`   | `/api/marksheets/classes/:class/summary?year&exam[&section]` | admin, teacher          | Class tabulation PDF                                                                           |
| `GET`   | `/api/marksheets/exams/:examId/status`                       | admin, teacher          | Progress + stale bundles                                                                       |
| `GET`   | `/api/public-results/exams?year&class`                       | public                  | Published exams                                                                                |
| `POST`  | `/api/public-results/verification`                           | public                  | Public result login (token)                                                                    |
| `GET`   | `/api/public-results?year&exam`                              | public token            | Published exam result                                                                          |
| `GET`   | `/api/public-results/marksheet?year&exam`                    | public token            | Generated marksheet PDF; uploaded final-result PDFs use their CDN key from the result response |

---

## Documentation

| Document                                                                                   | Contents                                              |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| [`apps/server/docs/marksheet-regeneration.md`](apps/server/docs/marksheet-regeneration.md) | PDF types, triggers, hashes, worker flow, progress UI |
| [`apps/dashboard-expo/README.md`](apps/dashboard-expo/README.md)                           | Expo dashboard: setup, API client, tenant branding    |
| [`client-next/README.md`](client-next/README.md)                                           | Public site notes                                     |

---

## Project structure (server highlights)

```
apps/server/src/
├── nest/modules/marks/       # Marks CRUD (Nest)
├── nest/modules/marksheets/  # Marksheet PDFs: pdf/ (renderer, draw), cache/ (serve, hash), jobs/ (queue, worker)
├── nest/modules/public-results/ # No-login public result lookup
├── nest/modules/promotion/   # Promotions + graduations
├── modules/level/            # Class–teacher assignments
├── modules/teacher/          # Teacher + head signatures
├── controllers/examController.js
├── middlewares/              # Auth, tenant, RLS
└── config/                   # Prisma, R2, Redis, env
```

---

## Demos & contact

- **Live demo:** [Panchbibi School](https://www.mutiurrahman.com/projects/school-management-system)
- **Video walkthrough:** [YouTube](https://www.youtube.com/watch?v=EIk6t_aUbpY)

Developed by **[Mutiur Rahman](https://github.com/Mutiur03)**.
