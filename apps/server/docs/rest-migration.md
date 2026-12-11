# REST migration of the Express-era modules

Twelve modules moved from Express routers to Nest (`apps/server/src/modules/*`) and now follow
the conventions in `AGENTS.md`: noun paths, `GET/POST/PATCH/PUT/DELETE`, class-validator DTOs
(global `ValidationPipe`, `whitelist` + `forbidNonWhitelisted`), the `{ success, data }`
envelope from `ResponseInterceptor`, built-in Nest exceptions, and `@SchoolId()`.

`school` (with the billing routes it mounted) moved too. Its super-admin routes must run without
a school, see "Pre-tenant super-admin routes" below. Like the other modules, every old
`/api/schools*` path is gone (404 on a tenant host, 400 "no school" on the super-admin host), and
the dashboard, dashboard-expo and client-next call only the paths in the right-hand column.

## Old → new (old paths removed)

| Module          | Old path (removed)                                              | REST path                                                                                              |
| --------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| level           | `GET /api/level/getLevels`                                      | `GET /api/levels`                                                                                      |
|                 | `POST /api/level/addLevel`                                      | `POST /api/levels` (201)                                                                               |
|                 | `PUT /api/level/updateLevel/:id`                                | `PATCH /api/levels/:id` (partial)                                                                      |
|                 | `DELETE /api/level/deleteLevel/:id`                             | `DELETE /api/levels/:id`                                                                               |
| dashboard       | `GET /api/dashboard`                                            | `GET /api/dashboard/overview`                                                                          |
|                 | `GET /api/dashboard/attendance?attendanceDays=`                 | `GET /api/dashboard/attendance-summary?days=7\|15\|30`                                                 |
| notice          | `GET /api/notices/getNotices?limit`                             | `GET /api/notices?limit`                                                                               |
|                 | `GET /api/notices/presigned-url`                                | `GET /api/notices/upload-url?filename&contentType`                                                     |
|                 | `POST /api/notices/addNotice`                                   | `POST /api/notices` (201)                                                                              |
|                 | `PUT /api/notices/updateNotice/:id`                             | `PATCH /api/notices/:id`                                                                               |
|                 | `DELETE /api/notices/deleteNotice/:id`                          | `DELETE /api/notices/:id`                                                                              |
| events          | `GET /api/events/getEvents`                                     | `GET /api/events`                                                                                      |
|                 | `GET /api/events/presigned-url?type=`                           | `GET /api/events/upload-url?type=image\|file&filename&contentType`                                     |
|                 | `POST /api/events/addEvent`                                     | `POST /api/events` (201)                                                                               |
|                 | `PUT /api/events/updateEvent/:id`                               | `PATCH /api/events/:id`                                                                                |
|                 | `DELETE /api/events/deleteEvent/:id`                            | `DELETE /api/events/:id`                                                                               |
| citizen-charter | `GET /api/citizen-charter` (raw row)                            | `GET /api/citizen-charter/document` (404 when none)                                                    |
|                 | `GET /api/citizen-charter/presigned-url`                        | `GET /api/citizen-charter/upload-url`                                                                  |
|                 | `POST /api/citizen-charter {key}`                               | `PUT /api/citizen-charter/document {key}` (create or replace)                                          |
| syllabus        | `GET /api/syllabus?class&year`                                  | `GET /api/syllabuses?class&year`                                                                       |
|                 | `GET /api/syllabus/presigned-url`                               | `GET /api/syllabuses/upload-url`                                                                       |
|                 | `POST /api/syllabus/upload`                                     | `POST /api/syllabuses` (201)                                                                           |
|                 | `PUT /api/syllabus/:id`                                         | `PATCH /api/syllabuses/:id`                                                                            |
|                 | `DELETE /api/syllabus/:id`                                      | `DELETE /api/syllabuses/:id`                                                                           |
| class-routine   | `GET /api/class-routine/pdf`                                    | `GET /api/class-routines`                                                                              |
|                 | `GET /api/class-routine/presigned-url`                          | `GET /api/class-routines/upload-url`                                                                   |
|                 | `POST /api/class-routine/pdf {key}`                             | `POST /api/class-routines {key}` (201)                                                                 |
|                 | `PUT /api/class-routine/pdf/:id {key}`                          | `PATCH /api/class-routines/:id {key}`                                                                  |
|                 | `DELETE /api/class-routine/pdf/:id`                             | `DELETE /api/class-routines/:id`                                                                       |
| staff           | `GET /api/staffs?page&limit&search`                             | `GET /api/staff?page&limit(≤200)&search` (optional auth; admins get full rows)                         |
|                 | `POST /api/staffs {staff:[…]}`                                  | `POST /api/staff {staff:[…]}` (201)                                                                    |
|                 | `PUT /api/staffs/:id`                                           | `PATCH /api/staff/:id`                                                                                 |
|                 | `DELETE /api/staffs/:id`                                        | `DELETE /api/staff/:id`                                                                                |
|                 | `GET /api/staffs/presigned-url?id=`                             | `GET /api/staff/:id/image/upload-url`                                                                  |
|                 | `PUT /api/staffs/:id/image {key}`                               | `PUT /api/staff/:id/image {key}`                                                                       |
|                 | `DELETE /api/staffs/:id/image`                                  | `DELETE /api/staff/:id/image`                                                                          |
| gallery         | `GET /api/gallery/getGalleries` (raw)                           | `GET /api/gallery`                                                                                     |
|                 | `GET /api/gallery/getCategories` (raw)                          | `GET /api/gallery/categories`                                                                          |
|                 | `POST /api/gallery/addCategory` (raw)                           | `POST /api/gallery/categories` (201)                                                                   |
|                 | `GET /api/gallery/presigned-url`                                | `GET /api/gallery/upload-url`                                                                          |
|                 | `POST /api/gallery/upload {keys, eventId, category, status}`    | `POST /api/gallery/images {keys, caption?, eventId? \| categoryId?}` — status set by the server        |
|                 | `GET /api/gallery/pending`, `/rejected` (raw)                   | `GET /api/gallery/images?status=pending\|rejected` (admin)                                             |
|                 | `GET /api/gallery/{approved,pending,rejected}Students` (raw)    | `GET /api/gallery/my-images?status=` (student)                                                         |
|                 | `PUT /api/gallery/updateGallery/:id`                            | `PATCH /api/gallery/images/:id`                                                                        |
|                 | `PATCH /api/gallery/approve/:id`, `/reject/:id`                 | `PATCH /api/gallery/images/:id/status {status}`                                                        |
|                 | `POST /api/gallery/rejectMultiple {ids}`                        | `PATCH /api/gallery/images {ids, status:'rejected'}`                                                   |
|                 | `POST /api/gallery/deleteMultiple {ids}`                        | `DELETE /api/gallery/images {ids}`                                                                     |
|                 | `DELETE /api/gallery/deleteGallery/:id`                         | `DELETE /api/gallery/images/:id`                                                                       |
|                 | `GET /api/gallery/getGalleries/campus/:id` (raw)                | `GET /api/gallery/categories/:id/images`                                                               |
|                 | `GET /api/gallery/getGalleries/event/:id` (raw)                 | `GET /api/gallery/events/:id/images`                                                                   |
|                 | `DELETE /api/gallery/deleteCategoryGallery/:id`                 | `PATCH /api/gallery/categories/:id/images {status:'rejected'}`                                         |
|                 | `DELETE /api/gallery/deleteEventGallery/:id`                    | `DELETE /api/gallery/events/:id/images`                                                                |
|                 | `PUT /api/gallery/setCategoryThumbnail/:c/:i`                   | `PUT /api/gallery/categories/:id/thumbnail {imageId}`                                                  |
|                 | `PUT /api/gallery/setEventThumbnail/:e/:i`                      | `PUT /api/gallery/events/:id/thumbnail {imageId}`                                                      |
| sms-settings    | `GET /api/sms-settings`                                         | `GET /api/sms/settings`                                                                                |
|                 | `PATCH /api/sms-settings` (any key)                             | `PATCH /api/sms/settings` (DTO; credential keys → 400)                                                 |
|                 | `GET /api/sms-settings/public`                                  | `GET /api/sms/settings/public` (admin, teacher; not rate limited)                                      |
|                 | `GET /api/sms-settings/balance`                                 | `GET /api/sms/balance`                                                                                 |
|                 | `POST /api/sms-settings/test`                                   | `POST /api/sms/test-messages {phoneNumber, message}` (201)                                             |
|                 | `GET /api/sms-settings/calculate-count?text=`                   | `GET /api/sms/message-count?text=`                                                                     |
| sms-logs        | `GET /api/sms/sms-logs` (raw)                                   | `GET /api/sms/logs?status&date&category&page&limit(≤100)`                                              |
|                 | `DELETE /api/sms/sms-logs {smsLogIds}` (raw)                    | `DELETE /api/sms/logs {ids}`                                                                           |
|                 | `POST /api/sms/retry-sms {smsLogIds}` (raw)                     | `POST /api/sms/logs/retries {ids}` (201)                                                               |
|                 | `GET /api/sms/usage-stats?days` (raw)                           | `GET /api/sms/usage?days(1–365)`                                                                       |
|                 | `POST /api/sms/bulk-sms` (raw; bad input → 500)                 | `POST /api/sms/bulk-messages {classNames, message}` (201; bad input → 400)                             |
|                 | `GET /api/sms/student-count?classes=` (raw)                     | `GET /api/sms/recipient-counts?classes=6,7`                                                            |
| school (tenant) | `GET /api/schools/public`                                       | `GET /api/school` (public, the host's school)                                                          |
|                 | `GET /api/schools/subscription-access`                          | `GET /api/school/subscription-access` (admin/teacher/student; open while locked)                       |
|                 | `GET /api/schools/billing`                                      | `GET /api/school/billing` (admin; open while locked)                                                   |
|                 | `PUT /api/schools/:id` (tenant router; unreachable)             | removed: the super-admin route always answered first                                                   |
| school (super)  | `GET /api/schools`                                              | `GET /api/platform/schools`                                                                            |
|                 | `POST /api/schools`                                             | `POST /api/platform/schools` (201; `createSchoolSchema`)                                               |
|                 | `PUT /api/schools/:id`                                          | `PUT /api/platform/schools/:id` (full replace; `updateSchoolSchema`)                                   |
|                 | `POST /api/schools/logo-upload-url {fileName,contentType,kind}` | `GET /api/platform/schools/upload-url?filename&contentType=image/*&kind=logo\|header\|banner\|hotline` |
|                 | `GET /api/schools/:id/billing`                                  | `GET /api/platform/schools/:id/billing`                                                                |
|                 | `PUT /api/schools/:id/billing`                                  | `PUT /api/platform/schools/:id/billing` (`updateSubscriptionSchema`)                                   |
|                 | `POST /api/schools/:id/rotate-student-passwords` (xlsx)         | `POST /api/platform/schools/:id/student-password-rotations` (201, xlsx)                                |
|                 | `GET /api/schools/:id/students/export` (xlsx)                   | `GET /api/platform/schools/:id/student-export` (xlsx)                                                  |
|                 | `GET /api/schools/sms-overview`                                 | `GET /api/platform/sms-overview`                                                                       |
|                 | `GET /api/schools/:id/sms-credentials`                          | `GET /api/platform/schools/:id/sms-credentials`                                                        |
|                 | `PUT /api/schools/:id/sms-credentials`                          | `PATCH /api/platform/schools/:id/sms-credentials` (unknown fields → 400)                               |
|                 | `POST /api/schools/:id/sms-balance {amount}` (unvalidated)      | `POST /api/platform/schools/:id/sms-balance-topups {amount: int 1..10000000}` (201)                    |

"raw" means the old body had no envelope. Every REST body is `{ success: true, data }`;
`DELETE` returns `{ success: true }` with no data when there is nothing to return. Errors are
`{ success: false, error, message, errors }` with the right status (400 validation, 401, 403,
404 unknown/cross-tenant id, 409 unique conflict).

School bodies keep the zod schemas from `@school/shared-schemas` (`ZodBodyPipe`, same 400 as the
old `validate()` middleware) instead of class-validator DTOs: the dashboard and Expo forms
validate with the same schemas, and a second copy would drift. Query strings and the small SMS
bodies use class-validator DTOs. Zod via `ZodBodyPipe` is now the Nest standard for request bodies (see `AGENTS.md`); the
class-validator DTOs of the other modules are legacy and move over gradually, not in bulk.

## Request pipeline and pre-tenant routes

Tenant resolution, the subscription lock and auth are Nest guards (`common/core.module.ts`),
not Express middleware. Global guards run in this order, before any controller guard:
rate limit → `TenantGuard` → `SubscriptionGuard` → the controller's `Auth(...)`.

- `TenantGuard` resolves the school from the host (`TenantResolver`, Redis-cached) into
  `req.schoolId` and the RLS context, and answers 404 (unknown school) or 400 (no school).
- `@PreTenant()` on a controller or handler skips it: `/api/platform/*` controllers and
  `POST /api/school-code-lookups`. These requests carry no `req.schoolId`; the RLS context is
  the one `initRlsContextMiddleware` set (super admin only with a verified super-admin access
  token). Their `Auth('super_admin')` also enforces the super-admin host.
- `@SchoolOrSuperAdminHost()` (`/auth/sessions/refresh`, `DELETE /auth/sessions`): the school is
  resolved on a school host, and a missing school is accepted only on a super-admin host.
- `SubscriptionGuard` answers 402 `{ success:false, message, data:{access_state,...}, errors:[] }`
  for locked schools. Allowed while locked: `/api/auth/*`, `GET /api/school/billing`,
  `GET /api/school/subscription-access`.
- The old `GET /api/resetLimit` (any school admin could reset the global rate limit) is removed.

## Old paths are gone

There are no aliases: the old paths in the left column now get `404 Route not found`. Server,
dashboard, client-next and the dashboard-expo app switch together. Installed Expo builds keep
calling the old paths until the dashboard-expo OTA is published (needs separate approval), so
deploy the server and publish the OTA together.

## Security fixes in the REST routes

- `POST /api/gallery/images` sets the status on the server (admin → approved, others →
  pending) and rejects a client `status`. The old upload route trusted the client value.
- `PATCH /api/sms/settings` accepts only the seven editable fields (DTO, unknown keys → 400), and
  `SmsSettingsService.updateSettings` keeps only `TENANT_EDITABLE_SMS_FIELDS` as a second line.
  The old route forwarded every non-credential key (`id`, `school_id`, …) to `prisma.update`.

## Tests

Each module has `<module>.http.spec.ts` next to it (real app, test DB, two seeded schools via
`src/common/http-world.ts`, fake R2/SMS server from `scripts/test/fake-r2-sms.mjs`, started by `scripts/test/http-global-setup.mjs`): happy path
and envelope, 401/403 per role, cross-school isolation, DTO validation and unknown fields, 404,
and presigned uploads. Service logic has `*.service.spec.ts` unit tests. CI runs both (unit step
and the `http\.spec` step in `deploy-server.yml`).

## Known gaps

- There is no unique constraint on levels (class, section, year), so duplicates are accepted.
  Same as before.
- `sms-settings`, `sms-logs` and `school` services stay static because Express modules
  (attendance) share them.

## Second wave: auth, exam, exam-type, subject, teacher, student, attendance, admission, registration

All legacy Express routers are gone (`apps/server/src/modules/` keeps only `billing/`). Old paths are
removed, no aliases; Expo and client-next call only the paths below. Request bodies use zod
schemas from `@school/shared-schemas` via `ZodBodyPipe`.

| Module       | Old path (removed)                                                                                     | REST path                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| auth         | `POST /api/auth/super_admin/setup`                                                                     | `POST /api/platform/super-admins`                                                                                                          |
|              | `POST /api/auth/super_admin/sessions`                                                                  | `POST /api/platform/sessions`                                                                                                              |
|              | `GET /api/auth/super_admin/platform-code`                                                              | `GET /api/platform/access-code`                                                                                                            |
|              | `/api/auth/super_admin/schools/:id/admins[/:adminId]`                                                  | `/api/platform/schools/:id/admins[/:adminId]`                                                                                              |
|              | tenant `admin\|teacher\|student/sessions`, `sessions/refresh`, `DELETE sessions`, `*/password-reset/*` | unchanged paths                                                                                                                            |
| exam         | `GET /api/exams/getExams`                                                                              | `GET /api/exams` (public)                                                                                                                  |
|              | `POST /api/exams/addExam`                                                                              | `POST /api/exams`                                                                                                                          |
|              | `PUT /api/exams/updateExam/:id`                                                                        | `PATCH /api/exams/:id` (partial)                                                                                                           |
|              | `PUT /api/exams/updateVisibility/:id`                                                                  | `PATCH /api/exams/:id/visibility` (`data: {exam, queued}`)                                                                                 |
|              | `DELETE /api/exams/deleteExam/:id`                                                                     | `DELETE /api/exams/:id`                                                                                                                    |
|              | `GET /api/exams/presigned-url`                                                                         | `GET /api/exams/upload-url`                                                                                                                |
|              | `POST /uploadRoutinePDF/:id`, `DELETE /removeRoutinePDF/:id`                                           | `PUT /api/exams/:id/routine {key}`, `DELETE /api/exams/:id/routine`                                                                        |
| exam-type    | `GET /api/exam-types/assigned`                                                                         | `GET /api/exam-types`                                                                                                                      |
|              | super-admin `/api/exam-types[/:id]`                                                                    | `/api/platform/exam-types[/:id]`                                                                                                           |
|              | `PUT /api/exam-types/school/:id`                                                                       | `PUT /api/platform/schools/:id/exam-types`                                                                                                 |
| subject      | `/api/sub/getSubjects`, `addSubject`, `updateSubject/:id`, `deleteSubject/:id`                         | `GET/POST /api/subjects`, `PATCH/DELETE /api/subjects/:id`                                                                                 |
|              | `POST /api/sub/clone`                                                                                  | `POST /api/subjects/clones` (201)                                                                                                          |
| teacher      | `PUT /api/teachers/:id`                                                                                | `PATCH /api/teachers/:id`                                                                                                                  |
|              | `POST /api/teachers/{image,signature}/upload-url`                                                      | `GET /api/teachers/:id/{image,signature}/upload-url`                                                                                       |
|              | `POST /api/teachers/change-password`                                                                   | `PUT /api/teachers/me/password`                                                                                                            |
|              | `GET/POST /api/teachers/head-message`                                                                  | `GET/PUT /api/head-message`                                                                                                                |
| student      | `POST /api/students/bulk`                                                                              | `POST /api/students` (201, xlsx)                                                                                                           |
|              | `PUT /api/students/:id`                                                                                | `PATCH /api/students/:id`                                                                                                                  |
|              | `POST /:id/tc`, `POST /:id/reactivate`                                                                 | `PATCH /api/students/:id {available: false\|true}`                                                                                         |
|              | `POST /:id/image/upload-url`                                                                           | `GET /api/students/:id/image/upload-url`                                                                                                   |
|              | `PUT /:id/image {key: null}`                                                                           | `DELETE /api/students/:id/image`                                                                                                           |
|              | `POST /api/students/me/password`                                                                       | `PUT /api/students/me/password`                                                                                                            |
| attendance   | `GET /api/attendance/getAttendence`                                                                    | `GET /api/attendance`                                                                                                                      |
|              | `POST /addAttendence`, `POST /save-and-send`                                                           | `POST /api/attendance {records, sms?}` (201)                                                                                               |
|              | `GET /api/attendance/getStats`                                                                         | `GET /api/attendance/stats`                                                                                                                |
|              | `POST /api/attendance/send-sms`                                                                        | `POST /api/attendance/sms`                                                                                                                 |
|              | `GET /api/attendance/sheet/download`                                                                   | `GET /api/attendance/sheets?year&month(1-12)&level&section`                                                                                |
| admission    | `/api/admission` (+`/upload-url`, `DELETE`)                                                            | `/api/admission-settings` (+`/upload-url`, `DELETE /notice`)                                                                               |
|              | `/api/admission/form[...]`                                                                             | `/api/admission-forms[...]`; approve/pending → `PATCH /:id/status {status}`; images-export → `/photos`                                     |
|              | `/api/admission-result[...]`                                                                           | `/api/admission-results[...]` (`upload-urls`, `multipart/part-urls`, `multipart/completions`)                                              |
| registration | `/api/reg/<program>` (settings)                                                                        | `/api/registration-settings/<program>` (`PUT`, `/years`, `DELETE /notice`, `POST /notice-upload-url`)                                      |
|              | `/api/reg/<program>/form[...]`                                                                         | `/api/registrations/<program>[...]` (`/lookup`, `/export`, `/export/photos`, `/photo-upload-url`, `/:id`, `/:id/pdf`, `PATCH /:id/status`) |

`<program>` is `class-6`, `class-8`, `class-9` or `junior-scholarship`; an unknown value is a 404.
Adding a program = one strategy file under `modules/registration/programs/` plus one line in the registry.

## Cutover (final)

- `app.ts` only boots Nest; `server.ts` listens through `nest.listen()`. `ApiError`/`ApiResponse` and the Express middleware directory are deleted; errors are built-in exceptions mapped by `LegacyErrorFilter` (`{ message, errors }` bodies keep `errors`).
- `GET /api/health` is now `@PreTenant` and wrapped as `{ success, data: { message, timestamp, database } }`.
- Jest is the only test runner (the old `node:test` util tests were ported to `*.spec.ts`). Rate limiting is `@nestjs/throttler`; logger + RLS context are Nest middleware.

## node:http (no Express)

- Nest runs on `@nestjs/platform-node`'s `NodeAdapter` (Nest 12.6). `express`, `@nestjs/platform-express` and `cookie-parser` are gone; `compression` stays (plain connect middleware).
- Request/response types are `NodeRequest`/`NodeResponse` from `@nestjs/platform-node` (`schoolId`/`user` are added in `src/types/node-request.d.ts`). Refresh cookie is read with Nest's `@Cookies('refreshToken')`, written with `res.cookie()` (maxAge in ms, same as before).
- `TRUST_PROXY=N` is applied as a hop-count function `(address, hop) => hop < N` (the adapter has no numeric hop option), same trust as Express' number.
- http specs get the server from `createApp()` (`getHttpServer()`).
