import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const db: any = {
  student_enrollments: { findMany: jest.fn<Fn>() },
  sms_logs: { createManyAndReturn: jest.fn<Fn>(), deleteMany: jest.fn<Fn>() },
  sms_sends: { create: jest.fn<Fn>(), deleteMany: jest.fn<Fn>() },
};
const reserveBalance = jest.fn<Fn>();
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db }));
jest.unstable_mockModule('@/utils/sms.service.js', () => ({
  SMSService: {
    // Same rule as the real one: 01XXXXXXXXX → 8801XXXXXXXXX.
    formatPhoneNumber: (p: string) => {
      const n = p.replace(/\D/g, '');
      return n.length === 11 && n.startsWith('01') ? `88${n}` : n.startsWith('88') ? n : `88${n}`;
    },
    calculateSMSCount: () => ({ count: 1 }),
    sendBulkSMS: jest.fn<Fn>(),
  },
}));
jest.unstable_mockModule('../sms-settings/sms-settings.service.js', () => ({
  SmsSettingsService: { reserveBalance, updateBalance: jest.fn<Fn>() },
}));
const { SmsLogsService } = await import('./sms-logs.service.js');

const enrollment = (student_id: number, father: string | null, mother: string | null) => ({
  student_id,
  class: 6,
  section: 'A',
  student: { id: student_id, name: `S${student_id}`, father_phone: father, mother_phone: mother },
});

beforeEach(() => {
  jest.resetAllMocks();
  db.sms_logs.deleteMany.mockResolvedValue({ count: 0 });
  db.sms_sends.create.mockResolvedValue({ id: 5 });
  db.sms_sends.deleteMany.mockResolvedValue({ count: 1 });
});

describe('guardian phone choice', () => {
  const rows = [
    enrollment(1, '123', '01711111111'), // bad father number: the mother's is used
    enrollment(2, '01722222222', '01733333333'), // father's wins when both work
    enrollment(3, null, null), // no phone at all
    enrollment(4, '01722222222', null), // sibling of 2: same phone
  ];

  it('counts students whose father number is bad but mother number works', async () => {
    db.student_enrollments.findMany.mockResolvedValue(rows);
    const out = await SmsLogsService.getStudentCountByClasses([6]);
    expect(out.withPhone).toBe(2); // 01711111111 and 01722222222 (shared by the siblings)
  });

  it('logs every texted student in one insert and reserves credits per phone', async () => {
    db.student_enrollments.findMany.mockResolvedValue(rows);
    db.sms_logs.createManyAndReturn.mockResolvedValue([
      { id: 11, student_id: 1 },
      { id: 12, student_id: 2 },
      { id: 14, student_id: 4 },
    ]);
    reserveBalance.mockResolvedValue(false); // stop after the logs are written

    await expect(SmsLogsService.sendBulkSmsByClass([6], 'Hi', undefined, 9)).rejects.toThrow(
      'Insufficient SMS balance.',
    );

    expect(db.sms_logs.createManyAndReturn).toHaveBeenCalledTimes(1);
    const { data } = db.sms_logs.createManyAndReturn.mock.calls[0][0];
    expect(data.map((d: any) => [d.student_id, d.phone_number, d.notice_id, d.category])).toEqual([
      [1, '01711111111', 9, 'bulk'],
      [2, '01722222222', 9, 'bulk'],
      [4, '01722222222', 9, 'bulk'],
    ]);
    expect(reserveBalance).toHaveBeenCalledWith(2); // two distinct phones
    expect(db.sms_logs.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [11, 12, 14] } } });
    expect(db.sms_sends.deleteMany).toHaveBeenCalledWith({ where: { id: 5 } }); // empty send dropped
  });

  it('only the picked sections of a class, the whole class otherwise', async () => {
    db.student_enrollments.findMany.mockResolvedValue([]);
    await expect(
      SmsLogsService.sendBulkSmsByClass([6, 7], 'Hi', [{ class: 6, section: 'A' }]),
    ).rejects.toThrow('No students found in the selected classes.');
    expect(db.student_enrollments.findMany.mock.calls[0][0].where.OR).toEqual([
      { class: 6, section: { in: ['A'] } },
      { class: 7 },
    ]);
  });

  it('says so when nobody has a usable number', async () => {
    db.student_enrollments.findMany.mockResolvedValue([enrollment(3, null, '999')]);
    await expect(SmsLogsService.sendBulkSmsByClass([6], 'Hi')).rejects.toThrow(
      'No valid phone numbers found for the selected students.',
    );
    expect(db.sms_logs.createManyAndReturn).not.toHaveBeenCalled();
  });
});
