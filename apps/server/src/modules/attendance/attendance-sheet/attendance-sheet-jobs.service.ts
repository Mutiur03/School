import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { headObject, uploadToR2 } from '@/config/r2.js';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import {
  PRIORITY_BACKFILL,
  defaultJobOpts,
  ensureJobQueued as ensureJobQueuedShared,
} from '@/utils/queueHelpers.js';
import logger from '@/utils/logger.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { AttendanceSheetHashService } from './attendance-sheet-hash.service.js';
import { AttendanceSheetRenderer } from './attendance-sheet.renderer.js';
import {
  ATTENDANCE_SHEET_DESIGN_VERSION,
  isAttendanceMonthEnded,
} from './attendance-sheet.constants.js';
import { ATTENDANCE_SHEET_QUEUE, attendanceSheetJobId } from './attendance-sheet.queue.js';
import type { AttendanceSheetJob, AttendanceSheetQueue } from './attendance-sheet.queue.js';

export const attendanceSheetR2Key = (
  schoolId: number,
  year: number,
  month: number,
  cls: number,
  section: string,
) => `${schoolId}/attendance/${year}/${String(month).padStart(2, '0')}/class-${cls}-${section}.pdf`;
const r2Key = attendanceSheetR2Key;

/** RabbitMQ job handlers for the monthly sheet: render + R2 upload, plus boot-time recovery and backfill. */
@Injectable()
export class AttendanceSheetJobsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ATTENDANCE_SHEET_QUEUE) private readonly queue: AttendanceSheetQueue,
    private readonly hash: AttendanceSheetHashService,
    private readonly renderer: AttendanceSheetRenderer,
  ) {}

  /** Ensure a job exists for this sheet; true when a new one was added. */
  ensureJobQueued(
    data: AttendanceSheetJob,
    id: string,
    priority: number = PRIORITY_BACKFILL,
  ): Promise<boolean> {
    return ensureJobQueuedShared(this.queue, data, id, priority);
  }

  /** Re-queue pending/failed rows after restart. */
  async recover(): Promise<void> {
    const schools = await this.prisma.school.findMany({ select: { id: true } });
    let totalRows = 0;
    let queued = 0;

    for (const { id: schoolId } of schools) {
      const counts = await runWithRlsContext(
        { schoolId, isSuperAdmin: false, inRlsTransaction: false },
        async () => {
          await this.prisma.attendance_sheets.updateMany({
            where: {
              school_id: schoolId,
              status: { in: ['generating', 'failed'] },
            },
            data: { status: 'pending', error: null },
          });

          const rows = await this.prisma.attendance_sheets.findMany({
            where: {
              school_id: schoolId,
              status: 'pending',
            },
            select: {
              year: true,
              month: true,
              class: true,
              section: true,
            },
          });

          let added = 0;
          for (const row of rows) {
            const ok = await this.ensureJobQueued(
              {
                schoolId,
                year: row.year,
                month: row.month,
                class: row.class,
                section: row.section,
              },
              attendanceSheetJobId(schoolId, row.year, row.month, row.class, row.section),
            );
            if (ok) added++;
          }
          return { rows: rows.length, added };
        },
      );
      totalRows += counts.rows;
      queued += counts.added;
    }

    if (totalRows === 0) return;
    logger.info('[attendance-sheet] recover: re-queued pending/failed', {
      rows: totalRows,
      queued,
      schools: schools.length,
    });
  }

  /**
   * On deploy/boot: enqueue sheets whose design_version is behind, but only for
   * months that have not ended yet. Past months regenerate on attendance
   * submission (or next download), not on every boot.
   */
  async applyDesignVersionBumpIfNeeded(): Promise<void> {
    // School timezone — month boundary for "month ended".
    const nowBd = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }));
    const openYear = nowBd.getFullYear();
    const openMonth = nowBd.getMonth() + 1; // 1–12

    const schools = await this.prisma.school.findMany({ select: { id: true } });
    let outdated = 0;
    let queued = 0;
    let skippedPast = 0;

    for (const { id: schoolId } of schools) {
      const counts = await runWithRlsContext(
        { schoolId, isSuperAdmin: false, inRlsTransaction: false },
        async () => {
          const rows = await this.prisma.attendance_sheets.findMany({
            where: {
              school_id: schoolId,
              OR: [
                { design_version: null },
                { design_version: { not: ATTENDANCE_SHEET_DESIGN_VERSION } },
              ],
              status: { in: ['ready', 'failed', 'pending'] },
            },
            select: {
              year: true,
              month: true,
              class: true,
              section: true,
            },
          });

          const openRows = rows.filter((r) => !isAttendanceMonthEnded(r.year, r.month));
          const past = rows.length - openRows.length;
          if (openRows.length === 0) {
            return { outdated: 0, added: 0, past };
          }

          let added = 0;
          for (const row of openRows) {
            await this.prisma.attendance_sheets.updateMany({
              where: {
                school_id: schoolId,
                year: row.year,
                month: row.month,
                class: row.class,
                section: row.section,
              },
              data: { status: 'pending', error: null },
            });
            const ok = await this.ensureJobQueued(
              {
                schoolId,
                year: row.year,
                month: row.month,
                class: row.class,
                section: row.section,
              },
              attendanceSheetJobId(schoolId, row.year, row.month, row.class, row.section),
              PRIORITY_BACKFILL,
            );
            if (ok) added++;
          }
          return { outdated: openRows.length, added, past };
        },
      );
      outdated += counts.outdated;
      queued += counts.added;
      skippedPast += counts.past;
    }

    if (outdated === 0 && skippedPast === 0) {
      logger.info('[attendance-sheet] design bump: all open caches current', {
        version: ATTENDANCE_SHEET_DESIGN_VERSION,
        openAsOf: `${openYear}-${String(openMonth).padStart(2, '0')}`,
      });
      return;
    }

    logger.info('[attendance-sheet] design bump: enqueued open-month caches', {
      version: ATTENDANCE_SHEET_DESIGN_VERSION,
      openAsOf: `${openYear}-${String(openMonth).padStart(2, '0')}`,
      outdated,
      queued,
      skippedPast,
      schools: schools.length,
    });
  }

  /**
   * On startup: discover every (year, month, class, section) that has attendance
   * and enqueue a sheet job when no ready/generating cache exists. Covers past
   * years and ended months — first deploy fills history without waiting for
   * each download.
   */
  async enqueueMissingHistorySheets(): Promise<void> {
    const schools = await this.prisma.school.findMany({ select: { id: true } });
    let scopes = 0;
    let created = 0;
    let queued = 0;

    for (const { id: schoolId } of schools) {
      const counts = await runWithRlsContext(
        { schoolId, isSuperAdmin: false, inRlsTransaction: false },
        async () => {
          const discovered = await this.prisma.$queryRaw<
            Array<{
              year: number | bigint;
              month: number | bigint;
              class: number | bigint;
              section: string;
            }>
          >`
            SELECT DISTINCT
              e.year AS year,
              CAST(SUBSTRING(a.date FROM 6 FOR 2) AS INTEGER) AS month,
              e.class AS class,
              TRIM(BOTH FROM e.section::text) AS section
            FROM attendence a
            INNER JOIN student_enrollments e
              ON e.student_id = a.student_id
             AND e.school_id = a.school_id
             AND e.year = CAST(SUBSTRING(a.date FROM 1 FOR 4) AS INTEGER)
            WHERE a.school_id = ${schoolId}
              AND LENGTH(a.date) >= 7
              AND SUBSTRING(a.date FROM 6 FOR 2) ~ '^[0-9]{2}$'
          `;

          if (discovered.length === 0) {
            return { scopes: 0, created: 0, queued: 0 };
          }

          const existing = await this.prisma.attendance_sheets.findMany({
            where: { school_id: schoolId },
            select: {
              year: true,
              month: true,
              class: true,
              section: true,
              status: true,
            },
          });
          const byKey = new Map(
            existing.map((r) => [`${r.year}|${r.month}|${r.class}|${r.section.trim()}`, r.status]),
          );

          let made = 0;
          let added = 0;
          for (const raw of discovered) {
            const year = Number(raw.year);
            const month = Number(raw.month);
            const cls = Number(raw.class);
            const section = String(raw.section ?? '').trim();
            if (
              !Number.isFinite(year) ||
              !Number.isFinite(month) ||
              month < 1 ||
              month > 12 ||
              !Number.isFinite(cls) ||
              !section
            ) {
              continue;
            }

            const key = `${year}|${month}|${cls}|${section}`;
            const status = byKey.get(key);
            if (status === 'ready' || status === 'generating') continue;

            await this.prisma.attendance_sheets.upsert({
              where: {
                attendance_sheet_scope: {
                  school_id: schoolId,
                  year,
                  month,
                  class: cls,
                  section,
                },
              },
              create: {
                school_id: schoolId,
                year,
                month,
                class: cls,
                section,
                status: 'pending',
              },
              update: { status: 'pending', error: null },
            });
            if (!status) made++;

            const ok = await this.ensureJobQueued(
              {
                schoolId,
                year,
                month,
                class: cls,
                section,
              },
              attendanceSheetJobId(schoolId, year, month, cls, section),
              PRIORITY_BACKFILL,
            );
            if (ok) added++;
          }

          return {
            scopes: discovered.length,
            created: made,
            queued: added,
          };
        },
      );
      scopes += counts.scopes;
      created += counts.created;
      queued += counts.queued;
    }

    if (scopes === 0 && created === 0) return;
    logger.info('[attendance-sheet] history backfill: enqueued missing sheets', {
      scopes,
      created,
      queued,
      schools: schools.length,
    });
  }

  /**
   * Stabilize ended-month ready caches after deploy: rewrite `input_hash` to the
   * current fingerprint (teacher omitted until a real snapshot exists) without
   * regenerating the PDF or stamping the live class teacher. That keeps the
   * existing PDF served and stops reassignment from forcing a false regen.
   */
  async pinEndedMonthSnapshots(): Promise<void> {
    const schools = await this.prisma.school.findMany({ select: { id: true } });
    let stabilized = 0;

    for (const { id: schoolId } of schools) {
      const n = await runWithRlsContext(
        { schoolId, isSuperAdmin: false, inRlsTransaction: false },
        async () => {
          const rows = await this.prisma.attendance_sheets.findMany({
            where: {
              school_id: schoolId,
              status: 'ready',
              snapshot_teacher_id: null,
            },
            select: {
              year: true,
              month: true,
              class: true,
              section: true,
              design_version: true,
              input_hash: true,
            },
          });

          const ended = rows.filter((r) => isAttendanceMonthEnded(r.year, r.month));
          let count = 0;
          for (const row of ended) {
            const design = row.design_version ?? ATTENDANCE_SHEET_DESIGN_VERSION;
            if (!row.design_version) {
              await this.prisma.attendance_sheets.updateMany({
                where: {
                  school_id: schoolId,
                  year: row.year,
                  month: row.month,
                  class: row.class,
                  section: row.section,
                },
                data: { design_version: design },
              });
            }
            const hash = await this.hash.computeInputHash(
              schoolId,
              row.year,
              row.month,
              row.class,
              row.section,
            );
            if (row.input_hash === hash) continue;
            await this.prisma.attendance_sheets.updateMany({
              where: {
                school_id: schoolId,
                year: row.year,
                month: row.month,
                class: row.class,
                section: row.section,
              },
              data: { input_hash: hash },
            });
            count++;
          }
          return count;
        },
      );
      stabilized += n;
    }

    if (stabilized > 0) {
      logger.info('[attendance-sheet] stabilized ended-month hashes (no PDF regen)', {
        stabilized,
        schools: schools.length,
      });
    }
  }

  /**
   * Re-enqueue after the current RabbitMQ job finishes. Same jobId cannot be added
   * while a handler is still active.
   */
  private deferRequeue(job: AttendanceSheetJob): void {
    setImmediate(() => {
      this.queue
        .add(job, {
          jobId: attendanceSheetJobId(job.schoolId, job.year, job.month, job.class, job.section),
          ...defaultJobOpts(PRIORITY_BACKFILL),
        })
        .catch((e) =>
          logger.warn('[attendance-sheet] requeue failed', {
            year: job.year,
            month: job.month,
            class: job.class,
            section: job.section,
            error: e instanceof Error ? e.message : String(e),
          }),
        );
    });
  }

  /**
   * Render PDF → upload R2 → mark attendance_sheets ready.
   * Used by both the RabbitMQ worker and inline serve (identical DB/R2 output).
   */
  async processJob(job: AttendanceSheetJob, opts?: { inline?: boolean }): Promise<void> {
    const { schoolId, year, month, class: cls, section } = job;
    const inline = opts?.inline === true;
    const t0 = Date.now();

    await runWithRlsContext(
      { schoolId, isSuperAdmin: false, inRlsTransaction: false },
      async () => {
        const whereKey = {
          attendance_sheet_scope: {
            school_id: schoolId,
            year,
            month,
            class: cls,
            section,
          },
        };

        const claim = await this.prisma.attendance_sheets.updateMany({
          where: {
            school_id: schoolId,
            year,
            month,
            class: cls,
            section,
            status: { in: ['pending', 'failed'] },
          },
          data: { status: 'generating', attempts: { increment: 1 } },
        });
        if (claim.count === 0) {
          // RabbitMQ retry after a crash: row stuck in generating, job still valid.
          // Reclaim so we don't no-op and leave the sheet orphaned until boot.
          const reclaim = await this.prisma.attendance_sheets.updateMany({
            where: {
              school_id: schoolId,
              year,
              month,
              class: cls,
              section,
              status: 'generating',
            },
            data: { attempts: { increment: 1 } },
          });
          if (reclaim.count === 0) {
            logger.debug('[attendance-sheet] job: not claimable, skipping', {
              year,
              month,
              class: cls,
              section,
              inline,
            });
            return;
          }
          logger.info('[attendance-sheet] job: reclaimed generating', {
            year,
            month,
            class: cls,
            section,
            inline,
          });
        }

        const deferOrRetry = () => {
          // Queue path: re-enqueue after this handler finishes.
          // Inline path: leave pending; serve() retries processJob.
          if (!inline) this.deferRequeue(job);
        };

        try {
          const monthEnded = isAttendanceMonthEnded(year, month);
          let row = await this.prisma.attendance_sheets.findUnique({
            where: whereKey,
            select: {
              input_hash: true,
              r2_key: true,
              snapshot_teacher_id: true,
              snapshot_teacher_name: true,
              design_version: true,
            },
          });

          // Pin design for ended months before hashing (teacher stays omitted
          // until a successful render writes snapshot_* — never stamp live
          // teacher onto an existing PDF here).
          if (monthEnded && !row?.design_version) {
            await this.prisma.attendance_sheets.update({
              where: whereKey,
              data: { design_version: ATTENDANCE_SHEET_DESIGN_VERSION },
            });
            row = {
              ...row!,
              design_version: ATTENDANCE_SHEET_DESIGN_VERSION,
            };
          }

          const hashAtStart = await this.hash.computeInputHash(schoolId, year, month, cls, section);

          if (
            !inline &&
            row?.input_hash === hashAtStart &&
            row.r2_key &&
            (await headObject(row.r2_key))
          ) {
            const afterSkip = await this.prisma.attendance_sheets.findUnique({
              where: whereKey,
              select: { status: true },
            });
            if (afterSkip?.status !== 'generating') {
              await this.prisma.attendance_sheets.update({
                where: whereKey,
                data: { status: 'pending', error: null },
              });
              deferOrRetry();
              logger.info('[attendance-sheet] job: DEFER after skip (concurrent edit)', {
                year,
                month,
                class: cls,
                section,
                inline,
                ms: Date.now() - t0,
              });
              return;
            }

            // Fresh PDF: keep teacher pin on ended months; always sync design.
            if (!monthEnded) {
              const seed = await this.prisma.levels.findFirst({
                where: { school_id: schoolId, class_name: cls, section, year },
                select: {
                  teacher_id: true,
                  teacher: { select: { name: true } },
                },
              });
              await this.prisma.attendance_sheets.update({
                where: whereKey,
                data: {
                  status: 'ready',
                  error: null,
                  design_version: ATTENDANCE_SHEET_DESIGN_VERSION,
                  snapshot_teacher_id: seed?.teacher_id ?? null,
                  snapshot_teacher_name: seed?.teacher?.name ?? null,
                },
              });
            } else {
              await this.prisma.attendance_sheets.update({
                where: whereKey,
                data: {
                  status: 'ready',
                  error: null,
                  design_version: ATTENDANCE_SHEET_DESIGN_VERSION,
                },
              });
            }
            logger.info('[attendance-sheet] job: hash fresh, skip render', {
              year,
              month,
              class: cls,
              section,
              inline,
              ms: Date.now() - t0,
            });
            return;
          }

          const {
            buffer,
            teacherId: usedTeacherId,
            teacherName: usedTeacherName,
          } = await this.renderer.renderPdf(schoolId, year, month, cls, section);

          const hashAtEnd = await this.hash.computeInputHash(schoolId, year, month, cls, section);
          const afterRender = await this.prisma.attendance_sheets.findUnique({
            where: whereKey,
            select: { status: true },
          });

          // Inputs changed or invalidate flipped status mid-render — do not
          // promote to ready or write the drifted hash (would skip-regen forever).
          if (hashAtEnd !== hashAtStart || afterRender?.status !== 'generating') {
            await this.prisma.attendance_sheets.update({
              where: whereKey,
              data: { status: 'pending', error: null },
            });
            deferOrRetry();
            logger.info('[attendance-sheet] job: DEFER after render (concurrent edit)', {
              year,
              month,
              class: cls,
              section,
              inline,
              bytes: buffer.length,
              ms: Date.now() - t0,
            });
            return;
          }

          // Pin teacher on ended months; design always tracks live version.
          const snapTeacherId =
            monthEnded && row?.snapshot_teacher_id != null
              ? row.snapshot_teacher_id
              : usedTeacherId;
          const snapTeacherName =
            monthEnded && row?.snapshot_teacher_id != null
              ? (row.snapshot_teacher_name ?? usedTeacherName)
              : usedTeacherName;
          const snapDesign = ATTENDANCE_SHEET_DESIGN_VERSION;

          // Persist snapshot before final hash so ended-month fingerprint
          // includes the teacher we just pinned (avoids perpetual regen).
          await this.prisma.attendance_sheets.update({
            where: whereKey,
            data: {
              snapshot_teacher_id: snapTeacherId,
              snapshot_teacher_name: snapTeacherName,
              design_version: snapDesign,
            },
          });
          const hashFinal = await this.hash.computeInputHash(schoolId, year, month, cls, section);

          const key = r2Key(schoolId, year, month, cls, section);
          await uploadToR2(key, buffer);
          await this.prisma.attendance_sheets.update({
            where: whereKey,
            data: {
              status: 'ready',
              r2_key: key,
              input_hash: hashFinal,
              generated_at: new Date(),
              error: null,
              design_version: snapDesign,
              snapshot_teacher_id: snapTeacherId,
              snapshot_teacher_name: snapTeacherName,
            },
          });

          logger.info('[attendance-sheet] job: READY', {
            year,
            month,
            class: cls,
            section,
            inline,
            bytes: buffer.length,
            ms: Date.now() - t0,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          logger.error('[attendance-sheet] job: FAILED', {
            year,
            month,
            class: cls,
            section,
            inline,
            error: msg,
          });
          await this.prisma.attendance_sheets
            .update({
              where: whereKey,
              data: { status: 'failed', error: msg.slice(0, 500) },
            })
            .catch(() => {});
          throw e; // RabbitMQ retries; inline serve surfaces as 500
        }
      },
    );
  }
}
