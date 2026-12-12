import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;
const db = {
  student_enrollments: { findMany: jest.fn<Fn>(), createMany: jest.fn<Fn>() },
  students: { findMany: jest.fn<Fn>(), createMany: jest.fn<Fn>() },
};
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(db),
}));
jest.unstable_mockModule('@/config/env.js', () => ({ env: { FROM_EMAIL: 'x@y.z' } }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({
  default: { sendEmailWithAttachment: async () => undefined },
}));
const { StudentImportService } = await import('./student-import.service.js');
// School class list: passes sections through (canonical spelling = input).
const schoolClasses = {
  checkSection: async (_s: number, _c: number, section?: string | null) => section ?? '',
  checkSections: async (_s: number, slots: { section?: string | null }[]) =>
    slots.map((x) => x.section ?? ''),
  findAll: async () => [6, 7, 8, 9, 10].map((c) => ({ class: c, sections: ['A', 'B'] })),
};
const service = new StudentImportService(db as unknown as PrismaClient, schoolClasses as any);

const row = (roll: number) =>
  ({
    name: 'Rahim',
    father_name: 'A',
    mother_name: 'B',
    father_phone: '01711111111',
    mother_phone: null,
    village: null,
    post_office: null,
    upazila: null,
    district: null,
    dob: '2014-01-01',
    has_stipend: false,
    class: 6,
    roll,
    section: 'A',
    group: null,
    religion: 'Islam',
    year: 2026,
  }) as never;

afterEach(() => jest.resetAllMocks());

test('creates students + enrollments with school_id and moves a taken roll', async () => {
  // roll 1 of class 6 is already held by another student (login id 260101 is not in the file's set)
  db.student_enrollments.findMany.mockResolvedValue([
    { year: 2026, class: 6, section: 'A', roll: 1, student: { login_id: 999n } },
  ]);
  db.students.findMany
    .mockResolvedValueOnce([]) // existing login ids
    .mockResolvedValueOnce([{ id: 9, login_id: 260102n }]); // saved
  db.students.createMany.mockResolvedValue({ count: 1 });

  const out = await service.addStudents(7, [row(1)]);

  expect(db.student_enrollments.findMany.mock.calls[0][0].where.school_id).toBe(7);
  expect(db.students.findMany.mock.calls[0][0].where).toMatchObject({ school_id: 7 });
  expect(db.students.createMany.mock.calls[0][0].data[0]).toMatchObject({
    school_id: 7,
    login_id: 260102n,
    batch: '2031',
  });
  expect(db.student_enrollments.createMany.mock.calls[0][0].data).toEqual([
    { school_id: 7, student_id: 9, class: 6, roll: 2, section: 'A', year: 2026, group: null },
  ]);
  expect(out).toMatchObject({ createdCount: 1, requestedCount: 1 });
  expect(out.excelBuffer.length).toBeGreaterThan(0);
});

test('409 when the moved roll login id already exists', async () => {
  db.student_enrollments.findMany.mockResolvedValue([
    { year: 2026, class: 6, section: 'A', roll: 1, student: { login_id: 999n } },
  ]);
  db.students.findMany.mockResolvedValueOnce([{ login_id: 260102n }]);
  await expect(service.addStudents(7, [row(1)])).rejects.toMatchObject({ status: 409 });
  expect(db.students.createMany).not.toHaveBeenCalled();
});
