import { prisma } from '@/config/prisma.js';
import { senderColumns } from '../sms-sends/sms-sender.js';
import type { SmsSender } from '../sms-sends/sms-sends.service.js';
import { SMSService } from '@/utils/sms.service.js';
import { SmsSettingsService } from '../sms-settings/sms-settings.service.js';

type UserContext = {
  role?: string;
  levels?: { class_name: number; section: string; year: number }[];
};

type LogFilters = {
  status?: string;
  date?: string;
  /** 'attendance' | 'password_reset' | 'test' | 'bulk' | 'all'. Defaults to 'attendance' for backward compat. */
  category?: string;
  page?: number;
  limit?: number;
};

type ProcessBatchOptions = {
  updateAttendance?: boolean;
};

export type SmsLogInfo = {
  smsLogId: number;
  studentId: number;
  attendanceDate: string;
  studentName?: string;
};

const getLocalDateKey = (date: Date = new Date()): string =>
  date.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

const getBulkResults = (data: any): any[] | null => {
  if (!Array.isArray(data?.results) || data.results.length === 0) {
    return null;
  }
  return data.results;
};

const isSmsResultSuccessful = (result: any): boolean => {
  const status = String(result?.status ?? '').toLowerCase();
  return status === 'sent' || status === 'success' || status === 'delivered';
};

const buildTeacherStudentFilter = async (user?: UserContext) => {
  if (!user || user.role !== 'teacher') return null;

  if (!user.levels || user.levels.length === 0) {
    return { in: [] as number[] };
  }

  const levelConditions = user.levels.map((level) => ({
    class: level.class_name,
    section: level.section,
    year: level.year,
  }));

  const allowedEnrollments = await prisma.student_enrollments.findMany({
    where: { OR: levelConditions },
    select: { student_id: true },
  });

  const allowedStudentIds = allowedEnrollments.map((e) => e.student_id);
  return { in: allowedStudentIds };
};

const finalizeBulkSend = async (
  bulkSmsResponse: { success: boolean; data?: any; message?: string },
  orderedBatches: SmsLogInfo[][],
  totalSegmentsNeeded: number,
  options?: ProcessBatchOptions,
) => {
  const processRes = await SmsLogsService.applyBulkSmsResponse(
    bulkSmsResponse,
    orderedBatches,
    options,
  );

  if (!processRes.delivered) {
    await SmsSettingsService.updateBalance(totalSegmentsNeeded);
    return processRes;
  }

  let totalActualUsed = 0;
  for (const res of processRes.batchResults ?? []) {
    totalActualUsed += res.sms_count || 1;
  }
  const refund = totalSegmentsNeeded - totalActualUsed;
  if (refund > 0) {
    await SmsSettingsService.updateBalance(refund);
  }

  return processRes;
};

/**
 * category / status: one value, a comma list ("attendance,bulk"), or 'all'.
 * category defaults to 'attendance' so existing clients/behavior are unchanged.
 */
const buildLogsWhere = ({ status, date, category = 'attendance' }: LogFilters) => {
  const toList = (v?: string) =>
    !v || v === 'all'
      ? []
      : v
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
  const categories = toList(category);
  const statuses = toList(status);

  const whereClause: any = {};
  if (statuses.length) whereClause.status = { in: statuses };

  if (date) {
    // Attendance rows are filed by attendance_date; password_reset/test/bulk rows have none,
    // so they're matched by the day they were sent (Asia/Dhaka, fixed UTC+6, no DST).
    const start = new Date(`${date}T00:00:00+06:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const wantsAttendance = !categories.length || categories.includes('attendance');
    const others = categories.filter((c) => c !== 'attendance');
    const byDay: any[] = [];
    if (wantsAttendance) byDay.push({ category: 'attendance', attendance_date: date });
    if (!categories.length || others.length) {
      byDay.push({
        category: others.length ? { in: others } : { not: 'attendance' },
        created_at: { gte: start, lt: end },
      });
    }
    whereClause.OR = byDay;
  } else if (categories.length) {
    whereClause.category = { in: categories };
  }
  return whereClause;
};

/**
 * The guardian number a student's text goes to: the father's, else the mother's, whichever can
 * actually receive an SMS (a malformed father number no longer hides a good mother number).
 */
function guardianPhone(student: { father_phone: string | null; mother_phone: string | null }) {
  for (const raw of [student.father_phone, student.mother_phone]) {
    const phone = (raw ?? '').trim();
    if (!phone) continue;
    const formatted = SMSService.formatPhoneNumber(phone);
    if (formatted.length >= 10) return { phone, formatted };
  }
  return null;
}

/** Business-rule failures `sendBulkSmsByClass` reports as plain Errors (callers answer 400). */
export const BULK_RULE_ERRORS = [
  'Please select at least one class.',
  'Message content cannot be empty.',
  'No students found in the selected classes.',
  'No valid phone numbers found for the selected students.',
  'Insufficient SMS balance.',
];

export class SmsLogsService {
  static async getSmsLogs(filters: LogFilters, user?: UserContext) {
    const { status, date, category = 'attendance', page = 1, limit = 50 } = filters;
    const safePage = Math.max(1, Number.isFinite(page) ? Number(page) : 1);
    const safeLimit = Math.min(100, Math.max(1, Number.isFinite(limit) ? Number(limit) : 50));
    const offset = (safePage - 1) * safeLimit;

    const whereClause = buildLogsWhere({ status, date, category });

    const studentFilter = await buildTeacherStudentFilter(user);
    if (studentFilter) {
      whereClause.student_id = studentFilter;
    }

    const [smsLogs, totalCount] = await Promise.all([
      prisma.sms_logs.findMany({
        where: whereClause,
        include: {
          student: {
            select: {
              id: true,
              login_id: true,
              name: true,
              batch: true,
              enrollments: {
                select: {
                  class: true,
                  section: true,
                  year: true,
                  roll: true,
                },
              },
            },
          },
        },
        orderBy: [{ created_at: 'desc' }],
        skip: offset,
        take: safeLimit,
      }),
      prisma.sms_logs.count({ where: whereClause }),
    ]);

    const stats = await prisma.sms_logs.groupBy({
      by: ['status'],
      where: whereClause,
      _count: {
        status: true,
      },
    });

    const statsObject = stats.reduce((acc: any, stat) => {
      acc[stat.status] = stat._count.status;
      return acc;
    }, {});

    return {
      smsLogs,
      totalCount,
      totalPages: Math.ceil(totalCount / safeLimit),
      currentPage: safePage,
      stats: statsObject,
    };
  }

  /**
   * Match results by index — result[i] corresponds to orderedBatches[i].
   * This avoids relying on result.to which is not returned by the SMS API.
   */
  static async processBatchResults(
    batchResults: any[],
    orderedBatches: SmsLogInfo[][],
    options?: ProcessBatchOptions,
  ) {
    const updateAttendance = options?.updateAttendance ?? false;
    let successCount = 0;
    let failedCount = 0;
    const results: any[] = [];

    const pairedCount = Math.min(batchResults.length, orderedBatches.length);

    for (let i = 0; i < pairedCount; i++) {
      const result = batchResults[i];
      const smsDataArray = orderedBatches[i];

      for (let j = 0; j < smsDataArray.length; j++) {
        const smsData = smsDataArray[j];
        const { smsLogId, studentId, attendanceDate, studentName } = smsData;
        // Only the first log in a deduped batch carries billable segments
        const billedSegments = j === 0 ? result.sms_count || 1 : 0;

        if (isSmsResultSuccessful(result)) {
          successCount++;

          await prisma.sms_logs.update({
            where: { id: smsLogId },
            data: {
              status: 'sent',
              sms_count: billedSegments,
              message_id: result.message_id,
              error_reason: null,
              updated_at: new Date(),
            },
          });

          if (updateAttendance) {
            await prisma.attendence.updateMany({
              where: {
                student_id: studentId,
                date: attendanceDate,
              },
              data: { send_msg: true },
            });
          }

          results.push({
            smsLogId,
            status: 'success',
            message: 'SMS sent successfully',
            studentName,
          });
        } else {
          failedCount++;
          const errorReason = `API Error: ${result?.code || result?.status || 'Unknown error'}`;

          await prisma.sms_logs.update({
            where: { id: smsLogId },
            data: {
              status: 'failed',
              error_reason: errorReason,
              updated_at: new Date(),
            },
          });

          results.push({
            smsLogId,
            status: 'failed',
            message: errorReason,
            studentName,
          });
        }
      }
    }

    for (let i = pairedCount; i < orderedBatches.length; i++) {
      for (const smsData of orderedBatches[i]) {
        const { smsLogId, studentName } = smsData;
        failedCount++;
        const errorReason = 'No matching API result returned';

        await prisma.sms_logs.update({
          where: { id: smsLogId },
          data: {
            status: 'failed',
            error_reason: errorReason,
            updated_at: new Date(),
          },
        });

        results.push({
          smsLogId,
          status: 'failed',
          message: errorReason,
          studentName,
        });
      }
    }

    return { successCount, failedCount, results };
  }

  static async applyBulkSmsResponse(
    bulkSmsResponse: { success: boolean; data?: any; message?: string },
    orderedBatches: SmsLogInfo[][],
    options?: ProcessBatchOptions,
  ) {
    const batchResults = bulkSmsResponse.success ? getBulkResults(bulkSmsResponse.data) : null;

    if (!batchResults) {
      const errorReason = bulkSmsResponse.message || 'Bulk SMS delivery failed';
      const failRes = await this.handleCatastrophicFailure(orderedBatches, errorReason);
      return {
        successCount: 0,
        failedCount: failRes.failedCount,
        results: failRes.results,
        delivered: false as const,
      };
    }

    const processRes = await this.processBatchResults(batchResults, orderedBatches, options);
    return {
      ...processRes,
      delivered: true as const,
      batchResults,
    };
  }

  static async handleCatastrophicFailure(orderedBatches: SmsLogInfo[][], errorReason: string) {
    let failedCount = 0;
    const results: any[] = [];

    for (const smsDataArray of orderedBatches) {
      for (const smsData of smsDataArray) {
        const { smsLogId, studentName } = smsData;
        failedCount++;

        await prisma.sms_logs.update({
          where: { id: smsLogId },
          data: {
            status: 'failed',
            error_reason: errorReason,
            updated_at: new Date(),
          },
        });

        results.push({
          smsLogId,
          status: 'failed',
          message: errorReason,
          studentName,
        });
      }
    }
    return { failedCount, results };
  }

  static async retrySms(smsLogIds: number[]) {
    if (!smsLogIds || !Array.isArray(smsLogIds)) {
      return {
        status: 400,
        body: { error: 'Invalid SMS log IDs format' },
      };
    }

    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    const results: any[] = [];
    const smsMessages: { Number: string; Text: string }[] = [];
    const orderedBatches: SmsLogInfo[][] = [];

    for (const smsLogId of smsLogIds) {
      try {
        const smsLog = await prisma.sms_logs.findUnique({
          where: { id: smsLogId },
          include: {
            student: {
              select: {
                name: true,
              },
            },
          },
        });

        // Bulk logs have no attendance_date; retry doesn't touch attendance, so that's fine.
        if (!smsLog || !smsLog.student || smsLog.student_id === null) {
          results.push({
            smsLogId,
            status: 'error',
            message: 'SMS log not found',
          });
          failedCount++;
          continue;
        }

        if (smsLog.status === 'sent') {
          results.push({
            smsLogId,
            status: 'skipped',
            message: 'SMS already sent successfully',
            studentName: smsLog.student.name,
          });
          skippedCount++;
          continue;
        }

        await prisma.sms_logs.update({
          where: { id: smsLogId },
          data: {
            retry_count: { increment: 1 },
            status: 'pending',
            updated_at: new Date(),
          },
        });

        const phoneNumber = SMSService.formatPhoneNumber(smsLog.phone_number);

        smsMessages.push({ Number: phoneNumber, Text: smsLog.message });
        orderedBatches.push([
          {
            smsLogId,
            studentId: smsLog.student_id,
            attendanceDate: smsLog.attendance_date ?? '',
            studentName: smsLog.student.name,
          },
        ]);
      } catch (error: any) {
        results.push({
          smsLogId,
          status: 'failed',
          message: error.message,
        });
        failedCount++;
      }
    }

    if (smsMessages.length > 0) {
      let totalSegmentsNeeded = 0;
      for (const msg of smsMessages) {
        totalSegmentsNeeded += SMSService.calculateSMSCount(msg.Text).count;
      }

      const isReserved = await SmsSettingsService.reserveBalance(totalSegmentsNeeded);

      if (!isReserved) {
        const errorReason = 'Insufficient SMS balance';
        for (const batch of orderedBatches) {
          for (const { smsLogId, studentName } of batch) {
            await prisma.sms_logs.update({
              where: { id: smsLogId },
              data: {
                status: 'failed',
                error_reason: errorReason,
                updated_at: new Date(),
              },
            });
            results.push({
              smsLogId,
              status: 'failed',
              message: errorReason,
              studentName,
            });
            failedCount++;
          }
        }
      } else {
        try {
          const bulkSmsResponse = await SMSService.sendBulkSMS(smsMessages, {
            skipBalanceUpdate: true,
          });
          const processRes = await finalizeBulkSend(
            bulkSmsResponse,
            orderedBatches,
            totalSegmentsNeeded,
          );
          successCount += processRes.successCount;
          failedCount += processRes.failedCount;
          results.push(...processRes.results);
        } catch (smsError: any) {
          await SmsSettingsService.updateBalance(totalSegmentsNeeded);
          const failRes = await this.handleCatastrophicFailure(orderedBatches, smsError.message);
          failedCount += failRes.failedCount;
          results.push(...failRes.results);
        }
      }
    }

    return {
      status: 200,
      body: {
        message: `Retry completed: ${successCount} successful, ${failedCount} failed, ${skippedCount} skipped`,
        results,
        stats: {
          total: smsLogIds.length,
          successful: successCount,
          failed: failedCount,
          skipped: skippedCount,
        },
      },
    };
  }

  /** Retry every failed log matching the filters, across all pages. */
  static async retryAllFailed(filters: Pick<LogFilters, 'date' | 'category'>) {
    const logs = await prisma.sms_logs.findMany({
      where: buildLogsWhere({ ...filters, status: 'failed' }),
      select: { id: true },
    });
    if (logs.length === 0) {
      return {
        status: 200,
        body: {
          message: 'No failed messages to retry',
          results: [],
          stats: { total: 0, successful: 0, failed: 0, skipped: 0 },
        },
      };
    }
    return this.retrySms(logs.map((l) => l.id));
  }

  static async deleteSmsLogs(smsLogIds: number[]) {
    if (!smsLogIds || !Array.isArray(smsLogIds)) {
      return {
        status: 400,
        body: { error: 'Invalid SMS log IDs format' },
      };
    }

    const deletedCount = await prisma.sms_logs.deleteMany({
      where: {
        id: { in: smsLogIds },
      },
    });

    return {
      status: 200,
      body: {
        message: `${deletedCount.count} SMS logs deleted successfully`,
        deletedCount: deletedCount.count,
      },
    };
  }

  static async getSmsUsageStats(days: number = 30) {
    const safeDays = Math.min(365, Math.max(1, Number.isFinite(days) ? Math.floor(days) : 30));
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - safeDays);

    const logs = await prisma.sms_logs.findMany({
      where: {
        status: 'sent',
        created_at: {
          gte: startDate,
        },
      },
      select: {
        sms_count: true,
        created_at: true,
        category: true,
      },
      orderBy: {
        created_at: 'asc',
      },
    });

    // Per day: the total (`count`, kept for older app builds) and its split into attendance
    // texts, messages to classes ('bulk', shown as notices) and everything else.
    type Day = { date: string; count: number; attendance: number; notices: number; other: number };
    const usageMap = new Map<string, Day>();

    for (let i = 0; i <= safeDays; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = getLocalDateKey(d);
      usageMap.set(date, { date, count: 0, attendance: 0, notices: 0, other: 0 });
    }

    logs.forEach((log) => {
      const day = usageMap.get(getLocalDateKey(log.created_at));
      if (!day) return;
      const n = log.sms_count ?? 1;
      day.count += n;
      if (log.category === 'attendance') day.attendance += n;
      else if (log.category === 'bulk') day.notices += n;
      else day.other += n;
    });

    const stats = Array.from(usageMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    return {
      status: 200,
      body: { stats },
    };
  }

  /** `sections` narrows to those sections of the classes; empty means every section. */
  static async getStudentCountByClasses(classNames: number[], sections?: string[]) {
    if (!classNames || classNames.length === 0)
      return { totalStudents: 0, withPhone: 0, classBreakdown: {}, sectionBreakdown: {} };

    const currentYear = new Date().getFullYear();
    const enrollments = await prisma.student_enrollments.findMany({
      where: {
        year: currentYear,
        class: { in: classNames },
        ...(sections?.length ? { section: { in: sections } } : {}),
        student: { available: true },
      },
      include: {
        student: {
          select: {
            father_phone: true,
            mother_phone: true,
          },
        },
      },
    });

    const uniqueGlobalPhones = new Set<string>();
    const classPhones = new Map<number, Set<string>>();
    const classBreakdown: Record<number, { total: number; withPhone: number }> = {};
    /** Per class, per section: students and distinct guardian phones (for section chips). */
    const sectionBreakdown: Record<
      number,
      Record<string, { total: number; withPhone: number }>
    > = {};
    const sectionPhones = new Map<string, Set<string>>();

    for (const e of enrollments) {
      if (!classBreakdown[e.class]) {
        classBreakdown[e.class] = { total: 0, withPhone: 0 };
      }
      classBreakdown[e.class].total++;
      const section = (e.section || '').trim();
      const bySection = (sectionBreakdown[e.class] ??= {});
      (bySection[section] ??= { total: 0, withPhone: 0 }).total++;

      const guardian = guardianPhone(e.student);
      if (guardian) {
        const { formatted } = guardian;
        uniqueGlobalPhones.add(formatted);
        if (!classPhones.has(e.class)) {
          classPhones.set(e.class, new Set());
        }
        classPhones.get(e.class)!.add(formatted);
        const sk = `${e.class}:${section}`;
        if (!sectionPhones.has(sk)) sectionPhones.set(sk, new Set());
        sectionPhones.get(sk)!.add(formatted);
      }
    }

    for (const [classNum, phones] of classPhones) {
      if (classBreakdown[classNum]) {
        classBreakdown[classNum].withPhone = phones.size;
      }
    }

    for (const [sk, phones] of sectionPhones) {
      const at = sk.indexOf(':');
      const classNum = sk.slice(0, at);
      const section = sk.slice(at + 1);
      const row = sectionBreakdown[Number(classNum)]?.[section];
      if (row) row.withPhone = phones.size;
    }

    return {
      totalStudents: enrollments.length,
      withPhone: uniqueGlobalPhones.size,
      classBreakdown,
      sectionBreakdown,
    };
  }

  /**
   * Text the guardians of `classNames`. A class with sections listed only goes to those; one
   * without goes to every section.
   */
  static async sendBulkSmsByClass(
    classNames: number[],
    message: string,
    sections?: { class: number; section: string }[],
    noticeId?: number,
    sender?: SmsSender,
  ) {
    if (!classNames || !Array.isArray(classNames) || classNames.length === 0) {
      throw new Error('Please select at least one class.');
    }
    if (!message || message.trim().length === 0) {
      throw new Error('Message content cannot be empty.');
    }

    const currentYear = new Date().getFullYear();
    const where: any = {
      year: currentYear,
      OR: classNames.map((cls) => {
        const picked = sections?.filter((s) => s.class === cls).map((s) => s.section) ?? [];
        return picked.length ? { class: cls, section: { in: picked } } : { class: cls };
      }),
      student: { available: true },
    };

    const enrollments = await prisma.student_enrollments.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            father_phone: true,
            mother_phone: true,
          },
        },
      },
    });

    if (enrollments.length === 0) {
      throw new Error('No students found in the selected classes.');
    }

    const smsMessages: { Number: string; Text: string }[] = [];
    const orderedBatches: SmsLogInfo[][] = [];
    // Track deduped phones so same phone → same index in smsMessages
    const phoneIndexMap = new Map<string, number>();
    const todayStr = getLocalDateKey();
    let totalSegmentsNeeded = 0;

    const smsCountPerMsg = SMSService.calculateSMSCount(message).count;

    const recipients = enrollments.flatMap((enrollment) => {
      const guardian = guardianPhone(enrollment.student);
      return guardian ? [{ enrollment, ...guardian }] : [];
    });
    if (recipients.length === 0) {
      throw new Error('No valid phone numbers found for the selected students.');
    }

    // One send for the Sent list; removed again if nothing goes out.
    const sortedClasses = [...classNames].sort((a, b) => a - b);
    const smsSend = await prisma.sms_sends.create({
      data: {
        category: 'bulk',
        title: `Message to class${sortedClasses.length > 1 ? 'es' : ''} ${sortedClasses.join(', ')}`,
        message,
        ...senderColumns(sender),
      },
    });
    const dropSend = () => prisma.sms_sends.deleteMany({ where: { id: smsSend.id } });

    // One insert for every log (a class is hundreds of students), then match them back by student.
    const logs = await prisma.sms_logs.createManyAndReturn({
      data: recipients.map((r) => ({
        student_id: r.enrollment.student_id,
        phone_number: r.phone,
        message,
        // Own type, no attendance_date: bulk sends must not count as attendance SMS.
        category: 'bulk',
        send_id: smsSend.id,
        status: 'pending',
        sms_count: smsCountPerMsg,
        notice_id: noticeId ?? null,
      })),
      select: { id: true, student_id: true },
    });
    const logIdByStudent = new Map(logs.map((l) => [l.student_id, l.id]));

    for (const { enrollment, formatted: formattedPhone } of recipients) {
      if (!phoneIndexMap.has(formattedPhone)) {
        phoneIndexMap.set(formattedPhone, smsMessages.length);
        smsMessages.push({ Number: formattedPhone, Text: message });
        orderedBatches.push([]);
        totalSegmentsNeeded += smsCountPerMsg;
      }

      const idx = phoneIndexMap.get(formattedPhone)!;
      orderedBatches[idx].push({
        smsLogId: logIdByStudent.get(enrollment.student_id)!,
        studentId: enrollment.student_id,
        attendanceDate: todayStr,
        studentName: enrollment.student.name,
      });
    }

    const isReserved = await SmsSettingsService.reserveBalance(totalSegmentsNeeded);
    if (!isReserved) {
      const logIds = orderedBatches.flat().map((l) => l.smsLogId);
      await prisma.sms_logs.deleteMany({ where: { id: { in: logIds } } });
      await dropSend();
      throw new Error('Insufficient SMS balance.');
    }

    try {
      const bulkSmsResponse = await SMSService.sendBulkSMS(smsMessages, {
        skipBalanceUpdate: true,
      });
      const done = await finalizeBulkSend(bulkSmsResponse, orderedBatches, totalSegmentsNeeded);
      return { ...done, send_id: smsSend.id };
    } catch (error: any) {
      await SmsSettingsService.updateBalance(totalSegmentsNeeded);
      const failed = await this.handleCatastrophicFailure(
        orderedBatches,
        error.message || 'Unknown SMS Error',
      );
      return { ...failed, send_id: smsSend.id };
    }
  }
}
