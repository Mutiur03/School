import crypto from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { headObject } from '@/config/r2.js';
import { PRISMA } from '../../../common/prisma.module.js';
import {
  ATTENDANCE_SHEET_DESIGN_VERSION,
  isAttendanceMonthEnded,
  monthRange,
} from './attendance-sheet.constants.js';

type CacheRow = { status: string; input_hash: string | null; r2_key: string | null };

/** Fingerprint of everything that changes the rendered sheet, and the cache-freshness check built on it. */
@Injectable()
export class AttendanceSheetHashService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async computeInputHash(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
  ): Promise<string> {
    const [start, end] = monthRange(year, month);
    const ended = isAttendanceMonthEnded(year, month);

    const [enrollments, attendance, school, level, sheet] = await Promise.all([
      this.prisma.student_enrollments.findMany({
        where: { school_id: schoolId, class: cls, section, year },
        select: {
          student_id: true,
          roll: true,
          student: { select: { name: true, available: true } },
        },
        orderBy: [{ roll: 'asc' }, { student_id: 'asc' }],
      }),
      this.prisma.attendence.findMany({
        where: {
          school_id: schoolId,
          date: { gte: start, lte: end },
          student: { enrollments: { some: { class: cls, section, year } } },
        },
        select: { student_id: true, date: true, status: true },
        orderBy: [{ student_id: 'asc' }, { date: 'asc' }],
      }),
      this.prisma.school.findUnique({
        where: { id: schoolId },
        select: {
          name: true,
          eiin: true,
          ownership: true,
          district: true,
          upazila: true,
          phone: true,
          customDomain: true,
          weeklyOffDays: true,
          updatedAt: true,
        },
      }),
      this.prisma.levels.findFirst({
        where: { school_id: schoolId, class_name: cls, section, year },
        select: { teacher_id: true, teacher: { select: { name: true } } },
      }),
      this.prisma.attendance_sheets.findFirst({
        where: { school_id: schoolId, year, month, class: cls, section },
        select: { snapshot_teacher_id: true, snapshot_teacher_name: true },
      }),
    ]);

    // Ended months use the pinned teacher; open months stay live.
    // Legacy ended rows with no snapshot yet omit teacher so a reassignment
    // cannot force regen (snapshot is seeded on next generate / boot pin).
    let teacher: { id: number | null; n: string | null } | undefined;
    if (!ended) {
      teacher = { id: level?.teacher_id ?? null, n: level?.teacher?.name ?? null };
    } else if (sheet?.snapshot_teacher_id != null) {
      teacher = { id: sheet.snapshot_teacher_id, n: sheet.snapshot_teacher_name ?? null };
    }

    const fingerprint = JSON.stringify({
      d: ATTENDANCE_SHEET_DESIGN_VERSION,
      e: enrollments.map((r) => [
        r.student_id,
        r.roll,
        r.student?.name ?? null,
        r.student?.available ?? null,
      ]),
      a: attendance.map((r) => [r.student_id, r.date, r.status]),
      school: {
        n: school?.name ?? null,
        e: school?.eiin ?? null,
        o: school?.ownership ?? null,
        di: school?.district ?? null,
        u: school?.upazila ?? null,
        p: school?.phone ?? null,
        w: school?.customDomain?.trim() || null,
        t: school?.updatedAt ? school.updatedAt.toISOString() : null,
        off: school?.weeklyOffDays ?? null,
      },
      ...(teacher ? { teacher } : {}),
    });
    return crypto.createHash('sha256').update(fingerprint).digest('hex');
  }

  async isCacheFresh(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
    row: CacheRow | null,
  ): Promise<boolean> {
    if (!row || row.status !== 'ready' || !row.r2_key || !row.input_hash) return false;
    const hash = await this.computeInputHash(schoolId, year, month, cls, section);
    if (row.input_hash !== hash) return false;
    return !!(await headObject(row.r2_key));
  }
}
