import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;
const db = {
  student_enrollments: { findFirstOrThrow: jest.fn<Fn>(), update: jest.fn<Fn>() },
  students: { findFirstOrThrow: jest.fn<Fn>(), update: jest.fn<Fn>() },
};
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(db),
}));
jest.unstable_mockModule('@/config/env.js', () => ({ env: {} }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({ default: {} }));
const { EnrollmentService } = await import('./enrollment.service.js');
// School class list: passes sections through (canonical spelling = input).
const schoolClasses = {
  checkSection: async (_s: number, _c: number, section?: string | null) => section ?? '',
  checkSections: async (_s: number, slots: { section?: string | null }[]) =>
    slots.map((x) => x.section ?? ''),
  findAll: async () => [6, 7, 8, 9, 10].map((c) => ({ class: c, sections: ['A', 'B'] })),
};
const service = new EnrollmentService(db as unknown as PrismaClient, schoolClasses as any);

const year = new Date().getFullYear();
afterEach(() => jest.resetAllMocks());

test('class 9-12 needs a valid group', async () => {
  db.student_enrollments.findFirstOrThrow.mockResolvedValue({ class: 6, section: 'A' });
  await expect(service.update(7, 1, { class: 12, section: 'A' })).rejects.toMatchObject({
    status: 400,
  });
  await expect(service.update(7, 1, { class: 9 })).rejects.toMatchObject({ status: 400 });
  await expect(service.update(7, 1, { class: 10, group: 'Nope' })).rejects.toMatchObject({
    status: 400,
  });
  expect(db.student_enrollments.update).not.toHaveBeenCalled();
});

test('other classes get group null; class is looked up in the school when absent', async () => {
  db.student_enrollments.findFirstOrThrow.mockResolvedValue({ class: 7, section: 'A' });
  db.student_enrollments.update.mockResolvedValue({
    id: 1,
    student_id: 5,
    class: 7,
    section: 'A',
    roll: 3,
    year,
  });
  db.students.findFirstOrThrow.mockResolvedValue({ batch: String(year + 11 - 7) });
  await service.update(7, 1, { roll: 3, group: 'Science' });
  expect(db.student_enrollments.findFirstOrThrow).toHaveBeenCalledWith({
    where: { id: 1, school_id: 7 },
    select: { class: true, section: true },
  });
  expect(db.student_enrollments.update).toHaveBeenCalledWith({
    where: { id: 1, school_id: 7 },
    data: { roll: 3, section: 'A', group: null },
  });
  expect(db.students.update).not.toHaveBeenCalled(); // batch unchanged
});

test('a batch change rewrites batch and login id, scoped to the school', async () => {
  db.student_enrollments.update.mockResolvedValue({
    id: 1,
    student_id: 5,
    class: 7,
    section: 'B',
    roll: 4,
    year,
  });
  db.students.findFirstOrThrow.mockResolvedValue({ batch: '1999' });
  await service.update(7, 1, { class: 7, section: 'B' });
  const arg = db.students.update.mock.calls[0][0];
  expect(arg.where).toEqual({ id: 5, school_id: 7 });
  expect(arg.data.batch).toBe(String(year + 4));
  expect(arg.data.login_id).toBe(BigInt(`${String(year - 1).slice(-2)}0204`));
});

test('a class/section outside the school list is refused before writing', async () => {
  const refuse = new EnrollmentService(
    db as unknown as PrismaClient,
    {
      checkSection: async () => {
        throw Object.assign(new Error('Section C is not in Class Six'), { status: 400 });
      },
    } as any,
  );
  await expect(refuse.update(7, 1, { class: 6, section: 'C' })).rejects.toMatchObject({
    status: 400,
  });
  expect(db.student_enrollments.update).not.toHaveBeenCalled();
});
