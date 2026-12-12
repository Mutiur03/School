import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

const settings = {
  is_active: true,
  send_to_present: false,
  send_to_absent: true,
  send_to_run_awayed: true,
  present_template: 'P {student_name}',
  absent_template:
    '{student_name} (roll {roll}, {class}-{section}) absent on {date} - {school_name}',
  run_awayed_template: 'R {student_name}',
};
const SmsSettingsService = {
  getSettings: jest.fn<Fn>(),
  getSchoolName: jest.fn<Fn>(),
  reserveBalance: jest.fn<Fn>(),
  updateBalance: jest.fn<Fn>(),
};
const SmsLogsService = {
  applyBulkSmsResponse: jest.fn<Fn>(),
  handleCatastrophicFailure: jest.fn<Fn>(),
};
const SMSService = {
  calculateSMSCount: jest.fn<(text: string) => { count: number }>(),
  formatPhoneNumber: jest.fn<(phone: string) => string>(),
  sendBulkSMS: jest.fn<Fn>(),
};

// ESM: mock the static collaborators before importing the service.
jest.unstable_mockModule('../../sms-settings/sms-settings.service.js', () => ({
  SmsSettingsService,
}));
jest.unstable_mockModule('../../sms-logs/sms-logs.service.js', () => ({ SmsLogsService }));
jest.unstable_mockModule('@/utils/sms.service.js', () => ({ SMSService }));
const { AttendanceSmsService } = await import('./attendance-sms.service.js');

const enrollments = { findMany: jest.fn<Fn>() };
const attendence = { findMany: jest.fn<Fn>() };
const smsLogs = { create: jest.fn<Fn>(), deleteMany: jest.fn<Fn>() };
const smsSends = { create: jest.fn<Fn>(), deleteMany: jest.fn<Fn>() };
const service = new AttendanceSmsService({
  student_enrollments: enrollments,
  attendence,
  sms_logs: smsLogs,
  sms_sends: smsSends,
} as unknown as PrismaClient);

const dto = { date: '2026-03-05', level: 7, section: 'A', year: 2026 };
const enrollment = (id: number, phone: string | null) => ({
  student_id: id,
  class: 7,
  section: 'A',
  roll: id,
  student: { id, name: `Kid ${id}`, login_id: BigInt(1000 + id), father_phone: phone },
});

beforeEach(() => {
  SMSService.calculateSMSCount.mockReturnValue({ count: 1 });
  SMSService.formatPhoneNumber.mockImplementation((p) => `88${p}`);
  SmsSettingsService.getSettings.mockResolvedValue(settings);
  SmsSettingsService.getSchoolName.mockResolvedValue('Demo School');
  SmsSettingsService.reserveBalance.mockResolvedValue(true);
  smsLogs.create.mockImplementation(async () => ({ id: 900 }));
  smsSends.create.mockResolvedValue({ id: 55 });
  enrollments.findMany.mockResolvedValue([enrollment(1, '01700000001'), enrollment(2, null)]);
  attendence.findMany.mockResolvedValue([
    { student_id: 1, status: 'absent' },
    { student_id: 2, status: 'absent' },
  ]);
});
afterEach(() => jest.resetAllMocks());

describe('AttendanceSmsService.send', () => {
  it('refuses when SMS is switched off', async () => {
    SmsSettingsService.getSettings.mockResolvedValue({ ...settings, is_active: false });
    await expect(service.send(1, dto)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses an empty class', async () => {
    enrollments.findMany.mockResolvedValue([]);
    await expect(service.send(1, dto)).rejects.toThrow('No students found');
  });

  it('only looks at this school, this class and the pending (send_msg=false) marks', async () => {
    attendence.findMany.mockResolvedValue([]);
    await expect(service.send(1, dto)).resolves.toEqual({
      message: 'No pending attendance SMS to send for this date.',
    });
    expect(enrollments.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { school_id: 1, class: 7, section: 'A', year: 2026, student: { available: true } },
      }),
    );
    expect(attendence.findMany).toHaveBeenCalledWith({
      where: { school_id: 1, date: '2026-03-05', student_id: { in: [1, 2] }, send_msg: false },
    });
  });

  it('skips statuses the settings do not text and students without a phone', async () => {
    attendence.findMany.mockResolvedValue([{ student_id: 1, status: 'present' }]);
    await expect(service.send(1, dto)).resolves.toEqual({
      message: 'No messages to send based on current SMS settings.',
    });
    expect(smsLogs.create).not.toHaveBeenCalled();
    expect(SmsSettingsService.reserveBalance).not.toHaveBeenCalled();
    // the empty send is removed again, only in this school
    expect(smsSends.deleteMany).toHaveBeenCalledWith({ where: { id: 55, school_id: 1 } });
  });

  it('logs with school_id, fills the template, reserves, sends and refunds unused segments', async () => {
    SmsSettingsService.reserveBalance.mockResolvedValue(true);
    SMSService.sendBulkSMS.mockResolvedValue({ message: 'ok' });
    SmsLogsService.applyBulkSmsResponse.mockResolvedValue({
      delivered: true,
      successCount: 1,
      failedCount: 0,
      batchResults: [{ sms_count: 1 }],
    });
    SMSService.calculateSMSCount.mockReturnValue({ count: 3 });

    const res = await service.send(1, dto, { role: 'teacher', id: 4, name: 'Rina' });

    expect(smsSends.create).toHaveBeenCalledWith({
      data: {
        school_id: 1,
        category: 'attendance',
        title: 'Attendance, class 7 A',
        attendance_date: '2026-03-05',
        sent_by_role: 'teacher',
        sent_by_id: 4,
        sent_by_name: 'Rina',
      },
    });
    const text = 'Kid 1 (roll 1, 7-A) absent on 05/03/2026 - Demo School';
    expect(smsLogs.create).toHaveBeenCalledWith({
      data: {
        school_id: 1,
        send_id: 55,
        student_id: 1,
        phone_number: '01700000001',
        message: text,
        attendance_date: '2026-03-05',
        status: 'pending',
        sms_count: 3,
      },
    });
    expect(SmsSettingsService.reserveBalance).toHaveBeenCalledWith(3);
    expect(SMSService.sendBulkSMS).toHaveBeenCalledWith([{ Number: '8801700000001', Text: text }], {
      skipBalanceUpdate: true,
    });
    expect(SmsSettingsService.updateBalance).toHaveBeenCalledWith(2); // reserved 3, used 1
    expect(res).toEqual({ successful: 1, failed: 0, total: 1, send_id: 55 });
  });

  it('drops the pending logs when the balance cannot be reserved', async () => {
    SmsSettingsService.reserveBalance.mockResolvedValue(false);
    await expect(service.send(1, dto)).rejects.toThrow('Insufficient SMS balance.');
    expect(smsLogs.deleteMany).toHaveBeenCalledWith({ where: { school_id: 1, id: { in: [900] } } });
    expect(smsSends.deleteMany).toHaveBeenCalledWith({ where: { id: 55, school_id: 1 } });
    expect(SMSService.sendBulkSMS).not.toHaveBeenCalled();
  });

  it('uses the Bangla template (built-in default when empty) when the school picked Bangla', async () => {
    SmsSettingsService.getSettings.mockResolvedValue({
      ...settings,
      language: 'bn',
      absent_template_bn: null,
    });
    SmsSettingsService.reserveBalance.mockResolvedValue(false);
    await expect(service.send(1, dto)).rejects.toThrow('Insufficient SMS balance.');
    const message = smsLogs.create.mock.calls[0]?.[0]?.data?.message as string;
    expect(message).toContain('অনুপস্থিত');
    expect(message).toContain('Kid 1');
    expect(message).toContain('Demo School');
  });

  it('gives the whole reservation back and fails the logs when the provider throws', async () => {
    SMSService.calculateSMSCount.mockReturnValue({ count: 2 });
    SMSService.sendBulkSMS.mockRejectedValue(new Error('gateway down'));
    await expect(service.send(1, dto)).rejects.toThrow('gateway down');
    expect(SmsSettingsService.updateBalance).toHaveBeenCalledWith(2);
    expect(SmsLogsService.handleCatastrophicFailure).toHaveBeenCalledWith(
      [[expect.objectContaining({ smsLogId: 900, studentId: 1 })]],
      'gateway down',
    );
  });
});
