import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const db: any = {
  notices: {
    findMany: jest.fn<Fn>(),
    findFirst: jest.fn<Fn>(),
    create: jest.fn<Fn>(),
    update: jest.fn<Fn>(),
    delete: jest.fn<Fn>(),
  },
  student_enrollments: { findFirst: jest.fn<Fn>() },
  sms_logs: { findMany: jest.fn<Fn>() },
};
const cache: any = {
  get: jest.fn<Fn>(),
  set: jest.fn<Fn>(),
  del: jest.fn<Fn>(),
};
const r2 = {
  assertTenantR2Key: jest.fn(),
  deleteFromR2IfPresent: jest.fn<Fn>(),
  swapR2Key: jest.fn<Fn>(),
};
const sendBulkSmsByClass = jest.fn<Fn>();
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db }));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis: cache }));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({
  ...r2,
  presignTenantUpload: async () => ({ uploadUrl: 'u', key: 'k' }),
  fileDocFields: (key: string) => ({ file: key, download_url: key, public_id: key }),
}));
jest.unstable_mockModule('../sms-logs/sms-logs.service.js', () => ({
  BULK_RULE_ERRORS: ['No students found in the selected classes.', 'Insufficient SMS balance.'],
  SmsLogsService: { sendBulkSmsByClass },
}));
const { NoticeService, canSee } = await import('./notice.service.js');
const service = new NoticeService();

const PAST = new Date('2026-12-01T00:00:00Z');
const FUTURE = new Date(Date.now() + 86_400_000);
const notice = (over: Record<string, unknown> = {}) => ({
  id: 1,
  title: 'Exam',
  body: null,
  public_id: '7/notices/a.pdf',
  is_public: true,
  for_teachers: false,
  for_classes: [] as number[],
  created_at: PAST,
  school_id: 7,
  ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  cache.get.mockResolvedValue(null);
  cache.set.mockResolvedValue('OK');
  cache.del.mockResolvedValue(1);
  db.notices.update.mockImplementation(async ({ data }: any) => ({ ...notice(), ...data }));
});

describe('canSee', () => {
  const now = new Date('2026-12-12T00:00:00Z');
  const appOnly = notice({ is_public: false, for_teachers: true, for_classes: [6] });
  it('admins see everything, scheduled too', () => {
    expect(canSee(notice({ created_at: FUTURE }), { role: 'admin', id: 1 }, null, now)).toBe(true);
    expect(canSee(appOnly, { role: 'admin', id: 1 }, null, now)).toBe(true);
  });
  it('nobody else sees a scheduled notice', () => {
    expect(canSee(notice({ created_at: FUTURE }), null, null, now)).toBe(false);
    expect(canSee(notice({ created_at: FUTURE }), { role: 'student', id: 2 }, 6, now)).toBe(false);
  });
  it('the website sees public notices only', () => {
    expect(canSee(notice(), null, null, now)).toBe(true);
    expect(canSee(appOnly, null, null, now)).toBe(false);
  });
  it('teachers and students see app-only notices meant for them', () => {
    expect(canSee(appOnly, { role: 'teacher', id: 3 }, null, now)).toBe(true);
    expect(canSee(appOnly, { role: 'student', id: 2 }, 6, now)).toBe(true);
    expect(canSee(appOnly, { role: 'student', id: 2 }, 7, now)).toBe(false);
    expect(canSee(appOnly, { role: 'student', id: 2 }, null, now)).toBe(false);
    const classesOnly = notice({ is_public: false, for_classes: [9] });
    expect(canSee(classesOnly, { role: 'teacher', id: 3 }, null, now)).toBe(false);
  });
});

describe('getNotices', () => {
  it('reads the school list once, filters per reader after the cache, then limits', async () => {
    db.notices.findMany.mockResolvedValue([
      notice({ id: 1, created_at: FUTURE }),
      notice({ id: 2, is_public: false, for_classes: [6] }),
      notice({ id: 3 }),
      notice({ id: 4 }),
    ]);
    db.student_enrollments.findFirst.mockResolvedValue({ class: 6 });
    const out = await service.getNotices(2, 7, { role: 'student', id: 5 });
    expect(out.map((n: any) => n.id)).toEqual([2, 3]);
    expect(db.notices.findMany).toHaveBeenCalledWith({
      where: { school_id: 7 },
      orderBy: { created_at: 'desc' },
    });
    expect(db.student_enrollments.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { student_id: 5, school_id: 7 } }),
    );
    expect(cache.set).toHaveBeenCalledWith('notices:7', expect.any(String), 'EX', 120);
  });

  it('anonymous readers get published public notices; no enrollment lookup', async () => {
    cache.get.mockResolvedValue(
      JSON.stringify([notice({ id: 1, created_at: FUTURE }), notice({ id: 2 })]),
    );
    const out = await service.getNotices(undefined, 7, null);
    expect(out.map((n: any) => n.id)).toEqual([2]);
    expect(db.notices.findMany).not.toHaveBeenCalled();
    expect(db.student_enrollments.findFirst).not.toHaveBeenCalled();
  });
});

describe('createNotice', () => {
  it('stores message, PDF fields, audience and school; clears the cache', async () => {
    db.notices.create.mockImplementation(async ({ data }: any) => data);
    await service.createNotice(
      {
        title: 'Trip',
        body: 'Bring lunch',
        key: '7/notices/a.pdf',
        is_public: false,
        for_classes: [6, 7],
        created_at: '2026-12-28',
      },
      7,
    );
    expect(r2.assertTenantR2Key).toHaveBeenCalledWith('7/notices/a.pdf');
    expect(db.notices.create.mock.calls[0][0].data).toEqual({
      title: 'Trip',
      body: 'Bring lunch',
      file: '7/notices/a.pdf',
      download_url: '7/notices/a.pdf',
      public_id: '7/notices/a.pdf',
      is_public: false,
      for_teachers: false,
      for_classes: [6, 7],
      school_id: 7,
      created_at: new Date('2026-12-28'),
    });
    expect(cache.del).toHaveBeenCalledWith('notices:7');
  });

  it('a public notice drops any app audience; message-only needs no key', async () => {
    db.notices.create.mockImplementation(async ({ data }: any) => data);
    await service.createNotice({ title: 'Hi', body: 'x', for_classes: [6] }, 7);
    expect(r2.assertTenantR2Key).not.toHaveBeenCalled();
    expect(db.notices.create.mock.calls[0][0].data).toMatchObject({
      is_public: true,
      for_teachers: false,
      for_classes: [],
    });
    expect(db.notices.create.mock.calls[0][0].data).not.toHaveProperty('file');
  });
});

describe('updateNotice', () => {
  it('404 outside the school', async () => {
    db.notices.findFirst.mockResolvedValue(null);
    await expect(service.updateNotice(1, { title: 'x' }, 7)).rejects.toMatchObject({
      status: 404,
    });
    expect(db.notices.findFirst).toHaveBeenCalledWith({ where: { id: 1, school_id: 7 } });
  });

  it('removing the PDF needs a message, then deletes the object', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    await expect(service.updateNotice(1, { key: null }, 7)).rejects.toMatchObject({
      status: 400,
    });
    expect(db.notices.update).not.toHaveBeenCalled();

    await service.updateNotice(1, { key: null, body: 'Now a message' }, 7);
    expect(db.notices.update).toHaveBeenCalledWith({
      where: { id: 1, school_id: 7 },
      data: { body: 'Now a message', file: null, download_url: null, public_id: null },
    });
    expect(r2.deleteFromR2IfPresent).toHaveBeenCalledWith('7/notices/a.pdf');
  });

  it('switching to app-only keeps a valid audience', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    await expect(service.updateNotice(1, { is_public: false }, 7)).rejects.toMatchObject({
      status: 400,
    });
    await service.updateNotice(1, { is_public: false, for_teachers: true }, 7);
    expect(db.notices.update.mock.calls[0][0].data).toEqual({
      is_public: false,
      for_teachers: true,
      for_classes: [],
    });
  });

  it('a new PDF swaps the old object', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    await service.updateNotice(1, { key: '7/notices/b.pdf' }, 7);
    expect(r2.swapR2Key).toHaveBeenCalledWith('7/notices/a.pdf', '7/notices/b.pdf');
    expect(db.notices.update.mock.calls[0][0].data).toMatchObject({ public_id: '7/notices/b.pdf' });
    expect(r2.deleteFromR2IfPresent).not.toHaveBeenCalled();
  });
});

describe('deleteNotice', () => {
  it('deletes inside the school and removes the PDF', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    await service.deleteNotice(1, 7);
    expect(db.notices.delete).toHaveBeenCalledWith({ where: { id: 1, school_id: 7 } });
    expect(r2.deleteFromR2IfPresent).toHaveBeenCalledWith('7/notices/a.pdf');
  });
});

describe('textRecipients', () => {
  it('lists the texts of this notice with the student and latest class', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    db.sms_logs.findMany.mockResolvedValue([
      {
        id: 5,
        phone_number: '8801700000000',
        status: 'sent',
        error_reason: null,
        created_at: PAST,
        student: { id: 9, name: 'Rafi', enrollments: [{ class: 7, section: 'A', roll: 3 }] },
      },
      {
        id: 6,
        phone_number: '8801800000000',
        status: 'failed',
        error_reason: 'Invalid number',
        created_at: PAST,
        student: null,
      },
    ]);
    const out = await service.textRecipients(1, 7);
    expect(db.sms_logs.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { notice_id: 1, school_id: 7 } }),
    );
    expect(out[0].student).toEqual({ id: 9, name: 'Rafi', class: 7, section: 'A', roll: 3 });
    expect(out[1].student).toBeNull();
  });

  it('404s for a notice of another school', async () => {
    db.notices.findFirst.mockResolvedValue(null);
    await expect(service.textRecipients(1, 7)).rejects.toThrow('Notice not found');
    expect(db.sms_logs.findMany).not.toHaveBeenCalled();
  });
});

describe('textGuardians', () => {
  beforeEach(() => cache.set.mockResolvedValue('OK'));
  const body = {
    classes: [6, 7],
    sections: [{ class: 6, section: 'A' }],
    message: 'Exam on Sunday',
  };

  it('sends by class and section and keeps the counts on the notice', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    sendBulkSmsByClass.mockResolvedValue({ successCount: 40, failedCount: 2 });
    const out = await service.textGuardians(1, body, 7);
    expect(sendBulkSmsByClass).toHaveBeenCalledWith(
      [6, 7],
      'Exam on Sunday',
      [{ class: 6, section: 'A' }],
      1,
    );
    expect(cache.del).toHaveBeenCalledWith('notice-texts:7:1'); // lock released
    expect(db.notices.update).toHaveBeenCalledWith({
      where: { id: 1, school_id: 7 },
      data: expect.objectContaining({
        sms_classes: [6, 7],
        sms_sections: ['6:A'],
        sms_sent: 40,
        sms_failed: 2,
        sms_sent_at: expect.any(Date),
      }),
    });
    expect(out).toMatchObject({ successCount: 40, failedCount: 2 });
    expect(cache.del).toHaveBeenCalledWith('notices:7');
  });

  it('refuses a second send while one is going out', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    cache.set.mockResolvedValue(null); // the lock is held
    await expect(service.textGuardians(1, body, 7)).rejects.toThrow('already going out');
    expect(sendBulkSmsByClass).not.toHaveBeenCalled();
  });

  it('lets go of the lock when the send fails', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    sendBulkSmsByClass.mockRejectedValue(new Error('provider down'));
    await expect(service.textGuardians(1, body, 7)).rejects.toThrow('provider down');
    expect(cache.del).toHaveBeenCalledWith('notice-texts:7:1');
  });

  it('a send the provider rejected counts as all failed', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    sendBulkSmsByClass.mockResolvedValue({ failedCount: 5, results: [] });
    const out = await service.textGuardians(1, { classes: [6], message: 'x' }, 7);
    expect(out).toMatchObject({ successCount: 0, failedCount: 5 });
    expect(db.notices.update.mock.calls[0][0].data).toMatchObject({ sms_sections: [] });
  });

  it('no texts about a scheduled notice, or outside the school', async () => {
    db.notices.findFirst.mockResolvedValue(notice({ created_at: FUTURE }));
    await expect(service.textGuardians(1, body, 7)).rejects.toMatchObject({ status: 400 });
    db.notices.findFirst.mockResolvedValue(null);
    await expect(service.textGuardians(1, body, 7)).rejects.toMatchObject({ status: 404 });
    expect(sendBulkSmsByClass).not.toHaveBeenCalled();
  });

  it('business-rule failures become 400 and leave the notice alone', async () => {
    db.notices.findFirst.mockResolvedValue(notice());
    sendBulkSmsByClass.mockRejectedValue(new Error('Insufficient SMS balance.'));
    await expect(service.textGuardians(1, body, 7)).rejects.toMatchObject({ status: 400 });
    expect(db.notices.update).not.toHaveBeenCalled();
  });
});
