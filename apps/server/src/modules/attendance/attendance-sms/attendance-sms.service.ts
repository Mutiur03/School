import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { AttendanceSmsData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { SMSService } from '@/utils/sms.service.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { SmsLogsService } from '../../sms-logs/sms-logs.service.js';
import type { SmsLogInfo } from '../../sms-logs/sms-logs.service.js';
import { SmsSettingsService } from '../../sms-settings/sms-settings.service.js';
import { pickAttendanceTemplate } from '../../sms-settings/sms-templates.js';
import { senderColumns } from '../../sms-sends/sms-sender.js';
import type { SmsSender } from '../../sms-sends/sms-sends.service.js';

type Template = Record<'student_name' | 'login_id' | 'date' | 'class' | 'section' | 'roll', string>;

/** Texts guardians the day's attendance of one class: reserves balance, logs, sends, finalizes logs. */
@Injectable()
export class AttendanceSmsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async send(
    schoolId: number,
    { date, level, section, year }: AttendanceSmsData,
    sender?: SmsSender,
  ) {
    const smsSettings = await SmsSettingsService.getSettings();
    if (!smsSettings.is_active) {
      throw new BadRequestException('SMS service is currently disabled in settings.');
    }

    const schoolName = await SmsSettingsService.getSchoolName();
    const interpolate = (template: string, data: Template) =>
      template
        .replace(/{student_name}/g, data.student_name)
        .replace(/{login_id}/g, data.login_id)
        .replace(/{date}/g, data.date)
        .replace(/{class}/g, data.class)
        .replace(/{section}/g, data.section)
        .replace(/{roll}/g, data.roll)
        .replace(/{school_name}/g, schoolName);

    const enrollments = await this.prisma.student_enrollments.findMany({
      where: {
        school_id: schoolId,
        class: level,
        section,
        year,
        student: { available: true },
      },
      include: {
        student: { select: { id: true, name: true, login_id: true, father_phone: true } },
      },
    });
    if (enrollments.length === 0) {
      throw new BadRequestException('No students found for the selected class and section.');
    }

    const attendanceRecords = await this.prisma.attendence.findMany({
      where: {
        school_id: schoolId,
        date,
        student_id: { in: enrollments.map((e) => e.student_id) },
        send_msg: false,
      },
    });
    if (attendanceRecords.length === 0) {
      return { message: 'No pending attendance SMS to send for this date.' };
    }

    // One send groups this class's texts in the Sent list; dropped again if nothing goes out.
    const smsSend = await this.prisma.sms_sends.create({
      data: {
        school_id: schoolId,
        category: 'attendance',
        title: `Attendance, class ${level} ${section}`.trim(),
        attendance_date: date,
        ...senderColumns(sender),
      },
    });
    const dropSend = () =>
      this.prisma.sms_sends.deleteMany({ where: { id: smsSend.id, school_id: schoolId } });

    const recordsMap = new Map(attendanceRecords.map((r) => [r.student_id, r]));
    const smsMessages: { Number: string; Text: string }[] = [];
    const orderedBatches: SmsLogInfo[][] = [];
    let totalSegmentsNeeded = 0;

    for (const enrollment of enrollments) {
      const attendance = recordsMap.get(enrollment.student_id);
      if (!attendance) continue;

      const { status } = attendance;
      const wanted =
        (status === 'present' && smsSettings.send_to_present) ||
        (status === 'absent' && smsSettings.send_to_absent) ||
        (status === 'run-awayed' && smsSettings.send_to_run_awayed);
      if (!wanted || !enrollment.student.father_phone) continue;

      const template = pickAttendanceTemplate(smsSettings, status);

      const message = interpolate(template, {
        student_name: enrollment.student.name || '',
        login_id: enrollment.student.login_id.toString(),
        date: date.split('-').reverse().join('/'),
        class: enrollment.class.toString(),
        section: enrollment.section,
        roll: enrollment.roll.toString(),
      });

      const smsCount = SMSService.calculateSMSCount(message).count;
      totalSegmentsNeeded += smsCount;

      const smsLog = await this.prisma.sms_logs.create({
        data: {
          school_id: schoolId,
          send_id: smsSend.id,
          student_id: enrollment.student_id,
          phone_number: enrollment.student.father_phone,
          message,
          attendance_date: date,
          status: 'pending',
          sms_count: smsCount,
        },
      });

      orderedBatches.push([
        {
          smsLogId: smsLog.id,
          studentId: enrollment.student_id,
          attendanceDate: date,
          studentName: enrollment.student.name,
        },
      ]);
      smsMessages.push({
        Number: SMSService.formatPhoneNumber(enrollment.student.father_phone),
        Text: message,
      });
    }

    if (smsMessages.length === 0) {
      await dropSend();
      return { message: 'No messages to send based on current SMS settings.' };
    }

    const isReserved = await SmsSettingsService.reserveBalance(totalSegmentsNeeded);
    if (!isReserved) {
      const logIds = orderedBatches.flat().map((l) => l.smsLogId);
      await this.prisma.sms_logs.deleteMany({ where: { school_id: schoolId, id: { in: logIds } } });
      await dropSend();
      throw new BadRequestException('Insufficient SMS balance.');
    }

    let logsFinalized = false;
    try {
      const bulkSmsResponse = await SMSService.sendBulkSMS(smsMessages, {
        skipBalanceUpdate: true,
      });
      const processRes = await SmsLogsService.applyBulkSmsResponse(
        bulkSmsResponse,
        orderedBatches,
        { updateAttendance: true },
      );
      logsFinalized = true;

      if (!processRes.delivered) {
        await SmsSettingsService.updateBalance(totalSegmentsNeeded);
        throw new Error(bulkSmsResponse.message || 'Failed to send SMS');
      }

      // Give back the segments the provider did not actually use.
      const totalActualUsed = processRes.batchResults.reduce(
        (sum: number, r: { sms_count?: number }) => sum + (r.sms_count || 1),
        0,
      );
      const refund = totalSegmentsNeeded - totalActualUsed;
      if (refund > 0) await SmsSettingsService.updateBalance(refund);

      return {
        successful: processRes.successCount,
        failed: processRes.failedCount,
        total: smsMessages.length,
        send_id: smsSend.id,
      };
    } catch (error: any) {
      if (!logsFinalized) {
        await SmsSettingsService.updateBalance(totalSegmentsNeeded);
        await SmsLogsService.handleCatastrophicFailure(
          orderedBatches,
          error.message || 'Unknown SMS Error',
        );
      }
      throw error;
    }
  }
}
