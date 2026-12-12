import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { classLabel, nextClass, schoolClassesSchema, sectionsOf } from '@school/shared-schemas';

type Fn = (...args: any[]) => Promise<any>;
const redis = { del: jest.fn<Fn>() };
jest.unstable_mockModule('@/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('../school/school.service.js', () => ({
  schoolInfoKey: (id: number) => `school:info:${id}`,
}));
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(db),
}));
const { SchoolClassesService } = await import('./school-classes.service.js');

const db = {
  school_classes: { findMany: jest.fn<Fn>(), deleteMany: jest.fn<Fn>(), createMany: jest.fn<Fn>() },
  student_enrollments: { groupBy: jest.fn<Fn>() },
};
const svc = new SchoolClassesService(db as unknown as PrismaClient);
const year = new Date().getFullYear();

beforeEach(() => {
  jest.resetAllMocks();
  redis.del.mockResolvedValue(1);
  db.school_classes.findMany.mockResolvedValue([]);
  db.student_enrollments.groupBy.mockResolvedValue([]);
});

describe('SchoolClassesService.findAll', () => {
  it('reads the school rows in class order', async () => {
    await svc.findAll(3);
    expect(db.school_classes.findMany).toHaveBeenCalledWith({
      where: { school_id: 3 },
      select: { class: true, sections: true },
      orderBy: { class: 'asc' },
    });
  });
});

describe('SchoolClassesService.findAllWithStudents', () => {
  it("adds this year's student count per section to each class", async () => {
    db.school_classes.findMany.mockResolvedValue([
      { class: 1, sections: [] },
      { class: 6, sections: ['A', 'B'] },
    ]);
    db.student_enrollments.groupBy.mockResolvedValue([
      { class: 1, section: '', _count: { _all: 4 } },
      { class: 6, section: 'A ', _count: { _all: 30 } },
    ]);
    await expect(svc.findAllWithStudents(3)).resolves.toEqual([
      { class: 1, sections: [], students: { '': 4 } },
      { class: 6, sections: ['A', 'B'], students: { A: 30 } },
    ]);
    expect(db.student_enrollments.groupBy).toHaveBeenCalledWith({
      by: ['class', 'section'],
      where: { school_id: 3, year },
      _count: { _all: true },
    });
  });
});

describe('SchoolClassesService.replace', () => {
  it('replaces every row with school_id and clears the public school cache', async () => {
    await svc.replace(3, [
      { class: 0, sections: [] },
      { class: 6, sections: ['A', 'Rose'] },
    ]);
    expect(db.student_enrollments.groupBy).toHaveBeenCalledWith({
      by: ['class', 'section'],
      where: { school_id: 3, year },
      _count: { _all: true },
    });
    expect(db.school_classes.deleteMany).toHaveBeenCalledWith({ where: { school_id: 3 } });
    expect(db.school_classes.createMany).toHaveBeenCalledWith({
      data: [
        { school_id: 3, class: 0, sections: [] },
        { school_id: 3, class: 6, sections: ['A', 'Rose'] },
      ],
    });
    expect(db.school_classes.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      db.school_classes.createMany.mock.invocationCallOrder[0],
    );
    expect(redis.del).toHaveBeenCalledWith('school:info:3');
  });

  it('keeps a class without sections that has students in section ""', async () => {
    db.student_enrollments.groupBy.mockResolvedValue([{ class: 1, section: '' }]);
    await expect(svc.replace(3, [{ class: 1, sections: [] }])).resolves.toEqual([]);
  });

  it('refuses to drop a section that has students this year', async () => {
    db.student_enrollments.groupBy.mockResolvedValue([{ class: 6, section: 'B' }]);
    await expect(svc.replace(3, [{ class: 6, sections: ['A'] }])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(db.school_classes.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses to drop a class that has students this year', async () => {
    db.student_enrollments.groupBy.mockResolvedValue([{ class: 10, section: 'A' }]);
    await expect(svc.replace(3, [{ class: 6, sections: ['A'] }])).rejects.toThrow(
      'Cannot remove section A of class Ten',
    );
  });
});

describe('schoolClassesSchema', () => {
  const ok = (v: unknown) => schoolClassesSchema.safeParse(v).success;

  it('accepts pre-primary, 1-12 and classes without sections', () => {
    expect(
      ok([
        { class: -2, sections: [] },
        { class: 12, sections: ['A', 'B', 'C', 'Science 1'] },
      ]),
    ).toBe(true);
  });

  it('rejects out-of-range classes, duplicates, ALL, "+" and unknown keys', () => {
    expect(ok([{ class: 13, sections: [] }])).toBe(false);
    expect(ok([{ class: -3, sections: [] }])).toBe(false);
    expect(ok([])).toBe(false);
    expect(
      ok([
        { class: 6, sections: [] },
        { class: 6, sections: [] },
      ]),
    ).toBe(false);
    expect(ok([{ class: 6, sections: ['A', 'a'] }])).toBe(false);
    expect(ok([{ class: 6, sections: ['all'] }])).toBe(false);
    expect(ok([{ class: 6, sections: ['A+B'] }])).toBe(false);
    expect(ok([{ class: 6, sections: [], extra: 1 }])).toBe(false);
  });
});

describe('class helpers', () => {
  const list = [
    { class: 0, sections: [] },
    { class: 1, sections: ['A'] },
    { class: 5, sections: ['A', 'B'] },
  ];

  it('labels with the fixed names', () => {
    expect(classLabel(6)).toBe('Class Six');
    expect(classLabel(0)).toBe('KG');
    expect(classLabel(-2)).toBe('Play');
    expect(classLabel(9, 'bn')).toBe('নবম শ্রেণি');
  });

  it('sections fall back to [""] and next class follows list order', () => {
    expect(sectionsOf(0, list)).toEqual(['']);
    expect(sectionsOf(5, list)).toEqual(['A', 'B']);
    expect(nextClass(1, list)).toBe(5);
    expect(nextClass(5, list)).toBeNull();
  });
});
