import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const fn = () => jest.fn<Fn>();

const db = {
  subjects: {
    findMany: fn(),
    findFirst: fn(),
    findFirstOrThrow: fn(),
    count: fn(),
    create: fn(),
    createMany: fn(),
    update: fn(),
    delete: fn(),
  },
};
const prisma = db as unknown as PrismaClient;

jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma,
  rlsTransaction: (cb: (tx: unknown) => unknown) => cb(prisma),
}));
const { SubjectService } = await import('./subject.service.js');
const service = new SubjectService(prisma);

const row = (over: Record<string, unknown> = {}): any => ({
  name: 'Bangla',
  class: 6,
  year: 2026,
  full_mark: 100,
  pass_mark: 33,
  cq_mark: 0,
  mcq_mark: 0,
  practical_mark: 0,
  cq_pass_mark: 0,
  mcq_pass_mark: 0,
  practical_pass_mark: 0,
  group: null,
  subject_type: 'single',
  parent_id: null,
  assessment_type: 'exam',
  marking_scheme: 'TOTAL',
  priority: 0,
  ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  db.subjects.findMany.mockResolvedValue([]);
  db.subjects.count.mockResolvedValue(0);
});

describe('findAll', () => {
  it('scopes by school, ordered by priority then id', async () => {
    await service.findAll(7);
    expect(db.subjects.findMany).toHaveBeenCalledWith({
      where: { school_id: 7 },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
    });
  });
});

describe('create', () => {
  it('stamps school_id, totals the breakdown and maps General to no group', async () => {
    await service.create(7, [
      row({ group: 'General', cq_mark: 60, mcq_mark: 40, cq_pass_mark: 20, mcq_pass_mark: 13 }),
    ]);
    expect(db.subjects.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          school_id: 7,
          group: null,
          full_mark: 100,
          pass_mark: 33,
          cq_mark: 60,
        }),
      ],
    });
  });

  it('the existence check is scoped to the school', async () => {
    await service.create(7, [row()]);
    expect(db.subjects.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, OR: [{ name: 'Bangla', class: 6, group: null, year: 2026 }] },
      select: { name: true, class: true, group: true, year: true },
    });
  });

  it('rejects duplicates inside the batch and subjects that already exist', async () => {
    await expect(service.create(7, [row(), row()])).rejects.toMatchObject({
      status: 400,
      message: 'Duplicate entries found in your file: Bangla (Class 6, 2026)',
    });
    db.subjects.findMany.mockResolvedValue([{ name: 'Bangla', class: 6, group: null, year: 2026 }]);
    await expect(service.create(7, [row()])).rejects.toMatchObject({
      status: 400,
      message: 'The following subjects already exist: Bangla (Class 6, 2026)',
    });
    expect(db.subjects.createMany).not.toHaveBeenCalled();
  });

  it('refuses a parent from another school', async () => {
    await expect(
      service.create(7, [row({ subject_type: 'paper', parent_id: 99 })]),
    ).rejects.toMatchObject({ status: 400, message: 'Parent subject not found' });
    expect(db.subjects.count).toHaveBeenCalledWith({ where: { id: { in: [99] }, school_id: 7 } });
  });

  it('creates the main subject of a paper group and re-totals it', async () => {
    db.subjects.findFirst.mockResolvedValue(null);
    db.subjects.create.mockResolvedValue({ id: 50, name: 'English', class: 6, year: 2026 });
    db.subjects.findMany
      .mockResolvedValueOnce([]) // existence check
      .mockResolvedValueOnce([
        { full_mark: 100, pass_mark: 33, priority: 2, assessment_type: 'exam' },
      ]);
    await service.create(7, [row({ name: 'English 1st', subject_group: 'English' })]);

    expect(db.subjects.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, name: 'English', class: 6, year: 2026, group: null },
    });
    expect(db.subjects.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ school_id: 7, name: 'English', subject_type: 'main' }),
    });
    expect(db.subjects.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ parent_id: 50, subject_type: 'paper', school_id: 7 })],
    });
    expect(db.subjects.findMany).toHaveBeenLastCalledWith({
      where: { parent_id: 50, school_id: 7 },
    });
    expect(db.subjects.update).toHaveBeenCalledWith({
      where: { id: 50, school_id: 7 },
      data: { full_mark: 100, pass_mark: 33, priority: 2, assessment_type: 'exam' },
    });
  });
});

describe('update', () => {
  it('writes scoped to the school and re-totals the new parent, the old parent and itself', async () => {
    db.subjects.count.mockResolvedValue(1);
    db.subjects.update.mockResolvedValueOnce({ id: 5, parent_id: 20, subject_type: 'main' });
    db.subjects.findMany.mockResolvedValue([]);
    await service.update(7, 5, { ...row({ parent_id: 20 }), old_parent_id: 10 });

    expect(db.subjects.update).toHaveBeenNthCalledWith(1, {
      where: { id: 5, school_id: 7 },
      data: expect.objectContaining({ name: 'Bangla', parent_id: 20, full_mark: 100 }),
    });
    expect(db.subjects.update.mock.calls.slice(1).map((c) => c[0].where)).toEqual([
      { id: 20, school_id: 7 },
      { id: 10, school_id: 7 },
      { id: 5, school_id: 7 },
    ]);
  });

  it('the breakdown overrides the posted totals', async () => {
    db.subjects.update.mockResolvedValue({ id: 5, parent_id: null, subject_type: 'single' });
    await service.update(7, 5, row({ cq_mark: 70, mcq_mark: 30, full_mark: 1, pass_mark: 1 }));
    expect(db.subjects.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: expect.objectContaining({ full_mark: 100, pass_mark: 1 }),
    });
  });
});

describe('remove', () => {
  it('deletes scoped and re-totals the parent', async () => {
    db.subjects.findFirstOrThrow.mockResolvedValue({ id: 5, parent_id: 20 });
    await service.remove(7, 5);
    expect(db.subjects.findFirstOrThrow).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
    expect(db.subjects.delete).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
    expect(db.subjects.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 20, school_id: 7 } }),
    );
  });

  it('a Prisma not-found bubbles up (the filter maps P2025 to 404)', async () => {
    db.subjects.findFirstOrThrow.mockRejectedValue(
      Object.assign(new Error('x'), { code: 'P2025' }),
    );
    await expect(service.remove(7, 5)).rejects.toMatchObject({ code: 'P2025' });
    expect(db.subjects.delete).not.toHaveBeenCalled();
  });
});

describe('clone', () => {
  it('400 with nothing to copy, or when the target year is taken', async () => {
    await expect(service.clone(7, 2025, 2026)).rejects.toMatchObject({
      status: 400,
      message: 'No subjects found to clone',
    });
    db.subjects.findMany.mockResolvedValue([{ id: 1, subject_type: 'single' }]);
    db.subjects.count.mockResolvedValue(3);
    await expect(service.clone(7, 2025, 2026)).rejects.toMatchObject({
      status: 400,
      message: 'Subjects already exist for the target year',
    });
    expect(db.subjects.count).toHaveBeenCalledWith({ where: { school_id: 7, year: 2026 } });
  });

  it('copies mains first, then papers under the new parent ids', async () => {
    db.subjects.findMany.mockResolvedValue([
      { id: 2, subject_type: 'paper', parent_id: 1, school_id: 7, created_at: 'x', name: 'P' },
      { id: 1, subject_type: 'main', parent_id: null, school_id: 7, created_at: 'x', name: 'M' },
    ]);
    db.subjects.create.mockResolvedValueOnce({ id: 101 }).mockResolvedValueOnce({ id: 102 });
    expect(await service.clone(7, 2025, 2026)).toEqual({ 1: 101, 2: 102 });
    expect(db.subjects.findMany).toHaveBeenCalledWith({ where: { school_id: 7, year: 2025 } });
    expect(db.subjects.create.mock.calls.map((c) => c[0].data)).toEqual([
      { subject_type: 'main', parent_id: null, school_id: 7, name: 'M', year: 2026 },
      { subject_type: 'paper', parent_id: 101, school_id: 7, name: 'P', year: 2026 },
    ]);
  });
});
