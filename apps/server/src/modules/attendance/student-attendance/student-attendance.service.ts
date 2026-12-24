import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { SaveAttendanceData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import logger from '@/utils/logger.js';
import { schoolDay } from '@/utils/school-day.js';
import { noteActivity } from '../../../common/activity/activity-notes.js';
import { attendanceChanges } from '../../../common/activity/values.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { AttendanceSheetService } from '../attendance-sheet/attendance-sheet.service.js';
import { AttendanceSmsService } from '../attendance-sms/attendance-sms.service.js';

type Filters = { month?: number; year?: number; level?: number; section?: string };

@Injectable()
export class StudentAttendanceService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly sheets: AttendanceSheetService,
    private readonly sms: AttendanceSmsService,
  ) {}

  /** Marks of a school, newest first. `month` is 0–11 (JS month index). */
  async findAll(schoolId: number, { month, year, level, section }: Filters) {
    const where: Record<string, any> = { school_id: schoolId };

    if (year !== undefined && month !== undefined) {
      const mm = String(month + 1).padStart(2, '0');
      const lastDay = new Date(year, month + 1, 0).getDate();
      where.date = {
        gte: `${year}-${mm}-01`,
        lte: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
      };
    } else if (year !== undefined) {
      where.date = { startsWith: `${year}-` };
    }

    if (level !== undefined || section !== undefined) {
      where.student = {
        enrollments: {
          some: {
            ...(level !== undefined ? { class: level } : {}),
            ...(section ? { section } : {}),
            ...(year !== undefined ? { year } : {}),
          },
        },
      };
    }

    const rows = await this.prisma.attendence.findMany({
      where,
      select: {
        id: true,
        student_id: true,
        date: true,
        status: true,
        send_msg: true,
        created_at: true,
        school_id: true,
      },
      orderBy: [{ date: 'desc' }, { student_id: 'asc' }],
    });

    // Normalize status whitespace so "run-awayed" comparisons never miss.
    return rows.map((r) => ({ ...r, status: r.status.trim() }));
  }

  /** Upsert the marks; with `dto.sms` the guardians are texted afterwards (a failed SMS is reported, not thrown). */
  async save(schoolId: number, dto: SaveAttendanceData) {
    const saved = await this.upsertMarks(schoolId, dto.records);
    await this.noteChanges(schoolId, saved).catch((e) =>
      logger.warn('[attendance] activity details failed', {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
    const touched = saved.processed.map(({ studentId, date }) => ({ studentId, date }));

    // Best-effort: regenerate the cached monthly sheet(s) of the affected class/month.
    await this.sheets
      .invalidateFromRecords(
        schoolId,
        touched,
        dto.sms && { level: dto.sms.level, section: dto.sms.section, year: dto.sms.year },
      )
      .catch((e) =>
        logger.warn('[attendance] sheet invalidate failed', {
          error: e instanceof Error ? e.message : String(e),
        }),
      );

    const counts = {
      processed: saved.processed.length,
      present: saved.present,
      absent: saved.absent,
    };
    if (!dto.sms) return counts;

    // Attendance is already persisted, so an SMS failure is reported back instead of thrown.
    try {
      const sms = await this.sms.send(schoolId, dto.sms);
      return { ...counts, sms, smsError: null };
    } catch (error: any) {
      return { ...counts, sms: null, smsError: error?.message || 'Failed to send attendance SMS' };
    }
  }

  /** Old and new values for the activity entry of this save. */
  private async noteChanges(
    schoolId: number,
    { processed, existingByKey }: Awaited<ReturnType<StudentAttendanceService['upsertMarks']>>,
  ) {
    const last = new Map(processed.map((p) => [`${p.studentId}|${p.date}`, p]));
    const rows = [...last.values()];
    const dates = new Set(rows.map((r) => r.date));
    const years = [...dates].map((d) => Number(d.slice(0, 4)));
    const students = await this.prisma.students.findMany({
      where: { school_id: schoolId, id: { in: rows.map((r) => r.studentId) } },
      select: {
        id: true,
        name: true,
        enrollments: { where: { year: Math.max(...years) }, select: { roll: true }, take: 1 },
      },
    });
    const byId = new Map(students.map((s) => [s.id, s]));
    noteActivity({
      changes: attendanceChanges(
        rows.map(({ studentId, date, status }) => ({
          who: byId.get(studentId)?.name ?? 'Unknown',
          roll: byId.get(studentId)?.enrollments[0]?.roll ?? undefined,
          date: dates.size > 1 ? date : undefined,
          before: existingByKey.get(`${studentId}|${date}`)?.status,
          after: status,
        })),
      ),
    });
  }

  private async upsertMarks(schoolId: number, records: SaveAttendanceData['records']) {
    return rlsTransaction(
      async (tx) => {
        const prepared = records.map(({ studentId, date, status }) => ({
          studentId,
          status,
          date: schoolDay(date),
        }));

        const studentIds = [...new Set(prepared.map((p) => p.studentId))];
        const dates = [...new Set(prepared.map((p) => p.date))];
        // FK targets bypass RLS, so make sure every student really is this school's.
        const owned = await tx.students.count({
          where: { school_id: schoolId, id: { in: studentIds } },
        });
        if (owned !== studentIds.length)
          throw new BadRequestException('Unknown student in records');

        // One query for every existing row instead of a findFirst per record.
        const existing = await tx.attendence.findMany({
          where: { school_id: schoolId, student_id: { in: studentIds }, date: { in: dates } },
        });
        const existingByKey = new Map(
          existing.map((row) => [`${row.student_id}|${row.date}`, row]),
        );

        // Batch writes: one updateMany per (status, send_msg-reset) bucket and one createMany.
        // A class of 60 students used to mean 60 sequential round trips (blew the 5s tx timeout).
        const updateBuckets = new Map<string, number[]>();
        const toCreate = new Map<string, { student_id: number; date: string; status: string }>();
        // Phones are only told about today (AbsencePushService), so only today's marks get a time.
        const now = new Date();
        const today = schoolDay(now);
        const absentAt = (status: string) => (status === 'absent' ? now : null);
        const seen = new Set<string>();
        const processed: { studentId: number; date: string; status: string }[] = [];
        let absent = 0;
        let present = 0;

        for (const { studentId, status, date } of prepared) {
          const key = `${studentId}|${date}`;
          const row = existingByKey.get(key);

          // Last write for a repeated student+date wins.
          if (seen.has(key)) {
            for (const ids of updateBuckets.values()) {
              const i = ids.indexOf(row?.id as number);
              if (i !== -1) ids.splice(i, 1);
            }
            toCreate.delete(key);
          }
          seen.add(key);

          if (row) {
            const bucket = `${status}|${row.status !== status}|${date === today}`;
            updateBuckets.set(bucket, [...(updateBuckets.get(bucket) ?? []), row.id]);
          } else {
            toCreate.set(key, { student_id: studentId, date, status });
          }

          processed.push({ studentId, date, status });
          if (status === 'absent') absent++;
          else if (status === 'present') present++;
        }

        for (const [bucket, ids] of updateBuckets) {
          if (!ids.length) continue;
          const [status, changed, isToday] = bucket.split('|') as [string, string, string];
          await tx.attendence.updateMany({
            where: { school_id: schoolId, id: { in: ids } },
            // A changed status must be texted again.
            data: {
              status,
              ...(changed === 'true' && { send_msg: false }),
              ...(changed === 'true' && isToday === 'true' && { absent_at: absentAt(status) }),
            },
          });
        }
        if (toCreate.size) {
          await tx.attendence.createMany({
            data: [...toCreate.values()].map((r) => ({
              ...r,
              school_id: schoolId,
              ...(r.date === today && { absent_at: absentAt(r.status) }),
            })),
          });
        }
        return { processed, present, absent, existingByKey };
      },
      { timeout: 15000 },
    );
  }
}
