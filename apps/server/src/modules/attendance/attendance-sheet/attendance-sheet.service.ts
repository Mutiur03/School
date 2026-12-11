import { BadRequestException, GatewayTimeoutException, Inject, Injectable, InternalServerErrorException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getFileBuffer } from '@/config/r2.js';
import {
  PRIORITY_BACKFILL,
  PRIORITY_USER,
  enqueueUserPriority,
} from '@/utils/bullQueue.js';
import logger from '@/utils/logger.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { AttendanceSheetHashService } from './attendance-sheet-hash.service.js';
import { AttendanceSheetJobsService } from './attendance-sheet-jobs.service.js';
import { ATTENDANCE_SHEET_DESIGN_VERSION } from './attendance-sheet.constants.js';
import { ATTENDANCE_SHEET_QUEUE, attendanceSheetJobId } from './attendance-sheet.queue.js';
import type { AttendanceSheetJob, AttendanceSheetQueue } from './attendance-sheet.queue.js';

const SERVE_TIMEOUT_MS = Number(process.env.ATTENDANCE_SHEET_SERVE_TIMEOUT_MS || '120000');
const SERVE_POLL_MS = Number(process.env.ATTENDANCE_SHEET_SERVE_POLL_MS || '500');
/** Default serve mode: render in the request (true) or via the Bull queue + poll (false). */
const ATTENDANCE_SHEET_INLINE = true;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SheetServeResult = { buffer: Buffer; filename: string };

/** Serves the monthly attendance sheet from the hash-verified R2 cache, and marks it stale when marks change. */
@Injectable()
export class AttendanceSheetService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ATTENDANCE_SHEET_QUEUE) private readonly queue: AttendanceSheetQueue,
    private readonly hash: AttendanceSheetHashService,
    private readonly jobs: AttendanceSheetJobsService,
  ) {}

  /** Mark the sheet stale and re-enqueue it after attendance changed. month is 1–12. */
  async invalidate(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
  ): Promise<void> {
    logger.info('[attendance-sheet] invalidate: flagging stale + re-queue', {
      year,
      month,
      class: cls,
      section,
    });

    await this.prisma.attendance_sheets.upsert({
      where: {
        attendance_sheet_scope: { school_id: schoolId, year, month, class: cls, section },
      },
      create: { school_id: schoolId, year, month, class: cls, section, status: 'pending' },
      update: { status: 'pending', error: null },
    });

    await this.jobs.ensureJobQueued(
      { schoolId, year, month, class: cls, section },
      attendanceSheetJobId(schoolId, year, month, cls, section),
      PRIORITY_BACKFILL,
    );
  }

  /**
   * Invalidate from a batch of saved attendance records (may span dates).
   * Resolves class/section/year from enrollments when no class hint is given.
   */
  async invalidateFromRecords(
    schoolId: number,
    records: { studentId: number; date: string }[],
    hint?: { level: number; section: string; year: number },
  ): Promise<void> {
    if (records.length === 0) return;

    const scopes = new Map<
      string,
      { year: number; month: number; class: number; section: string }
    >();

    if (hint) {
      for (const r of records) {
        const m = /^(\d{4})-(\d{2})-/.exec(r.date);
        if (!m) continue;
        const year = parseInt(m[1], 10);
        const month = parseInt(m[2], 10);
        scopes.set(`${year}|${month}`, { year, month, class: hint.level, section: hint.section });
      }
    } else {
      const studentIds = [...new Set(records.map((r) => r.studentId))];
      const years = [
        ...new Set(records.map((r) => parseInt(r.date.slice(0, 4), 10)).filter(Number.isFinite)),
      ];
      const enrollments = await this.prisma.student_enrollments.findMany({
        where: { school_id: schoolId, student_id: { in: studentIds }, year: { in: years } },
        select: { student_id: true, year: true, class: true, section: true },
      });
      const byStudentYear = new Map(enrollments.map((e) => [`${e.student_id}|${e.year}`, e]));
      for (const r of records) {
        const year = parseInt(r.date.slice(0, 4), 10);
        const month = parseInt(r.date.slice(5, 7), 10);
        if (!Number.isFinite(year) || !Number.isFinite(month)) continue;
        const enr = byStudentYear.get(`${r.studentId}|${year}`);
        if (!enr) continue;
        scopes.set(`${year}|${month}|${enr.class}|${enr.section}`, {
          year,
          month,
          class: enr.class,
          section: enr.section,
        });
      }
    }

    for (const scope of scopes.values()) {
      await this.invalidate(schoolId, scope.year, scope.month, scope.class, scope.section);
    }
  }

  /**
   * Serve the monthly attendance sheet via worker + hash-verified R2 cache. month is 1–12.
   * Inline (default) renders in the request on every download (still updates DB + R2);
   * queue mode serves the cache when fresh and otherwise waits on the worker.
   */
  async serve(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
    opts?: { inline?: boolean },
  ): Promise<SheetServeResult> {
    if (!Number.isFinite(year) || month < 1 || month > 12 || !Number.isFinite(cls) || !section) {
      throw new BadRequestException('Invalid year, month, class, or section');
    }

    const inline = opts?.inline ?? ATTENDANCE_SHEET_INLINE;
    const t0 = Date.now();
    const whereKey = {
      attendance_sheet_scope: { school_id: schoolId, year, month, class: cls, section },
    };
    const jobId = attendanceSheetJobId(schoolId, year, month, cls, section);

    const tryServeFresh = async (): Promise<SheetServeResult | null> => {
      const row = await this.prisma.attendance_sheets.findUnique({
        where: whereKey,
        select: { status: true, input_hash: true, r2_key: true, design_version: true },
      });
      // Stale layout (design bump) must not be treated as fresh.
      if (row?.design_version && row.design_version !== ATTENDANCE_SHEET_DESIGN_VERSION) {
        return null;
      }
      if (!(await this.hash.isCacheFresh(schoolId, year, month, cls, section, row))) return null;
      const buf = await getFileBuffer(row!.r2_key!);
      if (!buf) return null;
      const mm = String(month).padStart(2, '0');
      return { buffer: buf, filename: `attendance_${year}-${mm}_class-${cls}-${section}.pdf` };
    };

    // Queue path: serve cached PDF when hash+design match.
    // Inline path: always re-render below (still writes same DB + R2).
    let fresh = inline ? null : await tryServeFresh();
    if (fresh) {
      logger.info('[attendance-sheet] serve: cache fresh', {
        year,
        month,
        class: cls,
        section,
        inline,
        bytes: fresh.buffer.length,
        ms: Date.now() - t0,
      });
      return fresh;
    }

    await this.prisma.attendance_sheets.upsert({
      where: whereKey,
      create: { school_id: schoolId, year, month, class: cls, section, status: 'pending' },
      update: { status: 'pending', error: null, attempts: 0 },
    });

    const job: AttendanceSheetJob = { schoolId, year, month, class: cls, section };

    if (inline) {
      // Same processJob as the Bull worker → same R2 upload + DB ready row.
      // Only the trigger differs (this request vs queue). Retry if a mid-render
      // hash drift left the row pending (queue would deferRequeue instead).
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) {
          await this.prisma.attendance_sheets.update({
            where: whereKey,
            data: { status: 'pending', error: null },
          });
        }
        await this.jobs.processJob(job, { inline: true });

        const row = await this.prisma.attendance_sheets.findUnique({
          where: whereKey,
          select: { status: true, error: true },
        });
        if (row?.status === 'failed') {
          throw new InternalServerErrorException(
            row.error ?? 'Attendance sheet generation failed',
          );
        }

        fresh = await tryServeFresh();
        if (fresh) {
          logger.info('[attendance-sheet] serve: inline ready', {
            year,
            month,
            class: cls,
            section,
            bytes: fresh.buffer.length,
            ms: Date.now() - t0,
            attempt: attempt + 1,
          });
          return fresh;
        }
      }
      throw new InternalServerErrorException('Attendance sheet generation failed');
    }

    await enqueueUserPriority(this.queue, job, jobId).catch(() => {});

    const deadline = Date.now() + SERVE_TIMEOUT_MS;
    let lastNudge = Date.now();
    while (Date.now() < deadline) {
      const row = await this.prisma.attendance_sheets.findUnique({
        where: whereKey,
        select: { status: true, error: true },
      });
      if (row?.status === 'failed') {
        throw new InternalServerErrorException(row.error ?? 'Attendance sheet generation failed');
      }

      fresh = await tryServeFresh();
      if (fresh) {
        logger.info('[attendance-sheet] serve: worker ready', {
          year,
          month,
          class: cls,
          section,
          bytes: fresh.buffer.length,
          ms: Date.now() - t0,
        });
        return fresh;
      }

      // Re-nudge every 10s in case the Redis job was completed/orphaned or the
      // queue was paused at the first enqueue.
      if (Date.now() - lastNudge > 10_000) {
        lastNudge = Date.now();
        await this.jobs.ensureJobQueued(job, jobId, PRIORITY_USER).catch(() => {});
        await enqueueUserPriority(this.queue, job, jobId).catch(() => {});
      }
      await sleep(SERVE_POLL_MS);
    }

    throw new GatewayTimeoutException('Attendance sheet generation timed out. Please try again.');
  }
}
