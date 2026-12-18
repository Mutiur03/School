import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import type { updateStudentSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { PRISMA } from '../../../common/prisma.module.js';
import { sanitizeStudent, toRosterRow } from '../student.shared.js';
import type { StudentResultFilter } from '../dto/student-query.dto.js';

export type StudentSort = 'name' | 'roll' | 'class' | 'section' | 'group' | 'fourth' | 'merit';

export interface StudentListParams {
  year: number;
  page?: number;
  limit?: number;
  level?: number;
  section?: string;
  search?: string;
  religion?: string;
  roll?: number;
  group?: string;
  levels?: number[];
  sections?: string[];
  groups?: string[];
  /** Subject ids as strings, plus 'none' for no 4th subject. */
  fourthSubjects?: string[];
  sort?: StudentSort;
  order?: 'asc' | 'desc';
  /** 'name' limits `search` to the student name (default also matches parent phones). */
  searchBy?: 'name';
  /** Only active students (promotion/result pages never show TC'd students). */
  activeOnly?: boolean;
  /** 'studying' = still at school, 'left' = given a TC (inactive). */
  status?: 'studying' | 'left';
  /** Only students who receive a stipend. */
  stipendOnly?: boolean;
  /** Year-end result (promotion page chips). */
  result?: StudentResultFilter;
}

/** Enrollment filter for each result chip. Changed = pass/fail set, withheld, or released late. */
const RESULT_WHERE: Record<StudentResultFilter, Prisma.student_enrollmentsWhereInput> = {
  Passed: { status: { in: ['Passed', 'Graduated'] } },
  Failed: { status: 'Failed' },
  Pending: { status: { notIn: ['Passed', 'Graduated', 'Failed'] } },
  Held: { result_held: true },
  Changed: { OR: [{ result_manual: true }, { result_held: true }, { release_batch: { gt: 0 } }] },
};

const orderBy = (
  sort: StudentSort | undefined,
  order: 'asc' | 'desc',
): Prisma.student_enrollmentsOrderByWithRelationInput[] => {
  switch (sort) {
    case 'name':
      return [{ student: { name: order } }, { class: 'asc' }, { roll: 'asc' }];
    case 'roll':
      return [{ roll: order }, { class: 'asc' }, { section: 'asc' }];
    case 'section':
      return [{ section: order }, { class: 'asc' }, { roll: 'asc' }];
    case 'group':
      return [{ group: { sort: order, nulls: 'last' } }, { class: 'asc' }, { roll: 'asc' }];
    case 'fourth':
      return [{ fourth_subject: { name: order } }, { class: 'asc' }, { roll: 'asc' }];
    // Year-end promotion: merit within each class, across pages. Unranked rows
    // (final_merit 0: not generated / held) come first in their class.
    case 'merit':
      return [{ class: 'asc' }, { final_merit: order }, { section: 'asc' }, { roll: 'asc' }];
    default:
      return [{ class: sort === 'class' ? order : 'asc' }, { section: 'asc' }, { roll: 'asc' }];
  }
};

/** Student reads (roster, profile, attendance) plus personal-field updates and deletes. */
@Injectable()
export class StudentService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async getAlumni(schoolId: number) {
    const currentYear = String(new Date().getFullYear());
    const students = await this.prisma.students.findMany({
      where: {
        school_id: schoolId,
        OR: [{ batch: { lt: currentYear } }, { available: false, batch: { lte: currentYear } }],
      },
      omit: { password: true },
      orderBy: [{ batch: 'desc' }, { name: 'asc' }],
    });
    return students.map(sanitizeStudent);
  }

  async getStudentsPaginated(schoolId: number, params: StudentListParams) {
    const { year, level, section, search, religion, roll, group, sort } = params;
    const order = params.order ?? 'asc';

    const page = params.page && params.page > 0 ? Math.floor(params.page) : 1;
    const limit = params.limit && params.limit > 0 ? Math.min(Math.floor(params.limit), 200) : 20;

    const normalizedSearch = search?.trim();
    const normalizedGroup = group?.trim();

    // `levels`/`sections` (multi) take precedence over the single `level`/`section`.
    const classList = params.levels?.length ? params.levels : level !== undefined ? [level] : [];
    const sectionList = (
      params.sections?.length ? params.sections : section?.trim() ? [section] : []
    ).map((s) => s.trim().toUpperCase());
    const groupList = params.groups?.length
      ? params.groups
      : normalizedGroup
        ? [normalizedGroup]
        : [];
    const fourthIds = (params.fourthSubjects ?? [])
      .filter((s) => s !== 'none')
      .map((s) => parseInt(s, 10));
    const wantsNoFourth = params.fourthSubjects?.includes('none') ?? false;

    const religionWhere = religion
      ? { religion: { equals: religion, mode: 'insensitive' as const } }
      : undefined;
    const searchWhere: Prisma.studentsWhereInput | undefined = normalizedSearch
      ? {
          OR: [
            { name: { contains: normalizedSearch, mode: 'insensitive' } },
            ...(params.searchBy === 'name'
              ? []
              : [
                  { father_name: { contains: normalizedSearch, mode: 'insensitive' as const } },
                  { father_phone: { contains: normalizedSearch, mode: 'insensitive' as const } },
                  { mother_phone: { contains: normalizedSearch, mode: 'insensitive' as const } },
                ]),
          ],
        }
      : undefined;

    // Student-level filters that sit beside `student` (search/religion) without overwriting it.
    const studentAnd: Prisma.student_enrollmentsWhereInput[] = [
      ...(params.activeOnly ? [{ student: { available: true } }] : []),
      ...(params.status ? [{ student: { available: params.status === 'studying' } }] : []),
      ...(params.stipendOnly ? [{ student: { has_stipend: true } }] : []),
      ...(params.result ? [RESULT_WHERE[params.result]] : []),
      // A short number in the search box also matches the roll.
      ...(searchWhere
        ? [
            {
              OR: [
                { student: searchWhere },
                ...(params.searchBy !== 'name' && /^\d{1,6}$/.test(normalizedSearch ?? '')
                  ? [{ roll: parseInt(normalizedSearch as string, 10) }]
                  : []),
              ],
            },
          ]
        : []),
    ];
    const baseWhere: Prisma.student_enrollmentsWhereInput = {
      school_id: schoolId,
      year,
      ...(params.activeOnly && { student: { available: true } }),
    };
    const enrollmentWhere: Prisma.student_enrollmentsWhereInput = {
      school_id: schoolId,
      year,
      ...(classList.length ? { class: { in: classList } } : {}),
      ...(sectionList.length ? { section: { in: sectionList, mode: 'insensitive' as const } } : {}),
      ...(groupList.length ? { group: { in: groupList } } : {}),
      ...(roll !== undefined ? { roll } : {}),
      ...(fourthIds.length || wantsNoFourth
        ? {
            OR: [
              ...(fourthIds.length ? [{ fourth_subject_id: { in: fourthIds } }] : []),
              ...(wantsNoFourth ? [{ fourth_subject_id: null }] : []),
            ],
          }
        : {}),
      ...(studentAnd.length && { AND: studentAnd }),
      ...(religionWhere ? { student: religionWhere } : {}),
    };

    const [total, filtered, stipendCount, enrollments, allOptions, grouped] =
      await this.prisma.$transaction([
        this.prisma.student_enrollments.count({ where: baseWhere }),
        this.prisma.student_enrollments.count({ where: enrollmentWhere }),
        this.prisma.student_enrollments.count({
          where: { AND: [enrollmentWhere, { student: { has_stipend: true } }] },
        }),
        this.prisma.student_enrollments.findMany({
          where: enrollmentWhere,
          include: { student: true },
          orderBy: orderBy(sort, order),
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.student_enrollments.findMany({
          where: baseWhere,
          select: {
            class: true,
            section: true,
            roll: true,
            fourth_subject: { select: { id: true, name: true } },
          },
        }),
        // Matching students per class and section (the list's class headings).
        this.prisma.student_enrollments.groupBy({
          by: ['class', 'section'],
          where: enrollmentWhere,
          orderBy: [{ class: 'asc' }, { section: 'asc' }],
          _count: { _all: true },
        }),
      ]);

    const inClasses = (c: number) => !classList.length || classList.includes(c);
    const availableClasses = [...new Set(allOptions.map((o) => o.class))].sort((a, b) => a - b);
    const availableSections = [
      ...new Set(allOptions.filter((o) => inClasses(o.class)).map((o) => o.section)),
    ].sort();
    // Subjects actually assigned as a 4th subject this year (subjects carry no "optional" flag).
    const availableFourthSubjects = [
      ...new Map(
        allOptions.flatMap((o) =>
          o.fourth_subject ? [[o.fourth_subject.id, o.fourth_subject] as const] : [],
        ),
      ).values(),
    ].sort((a, b) => a.name.localeCompare(b.name));
    // Students per class and section this session (the class and section chip counts).
    const countBy = new Map<string, { class: number; section: string; count: number }>();
    for (const o of allOptions) {
      const key = `${o.class}|${o.section}`;
      const row = countBy.get(key) ?? { class: o.class, section: o.section, count: 0 };
      row.count += 1;
      countBy.set(key, row);
    }
    const classCounts = [...countBy.values()].sort(
      (a, b) => a.class - b.class || a.section.localeCompare(b.section),
    );
    const availableRolls = [
      ...new Set(
        allOptions
          .filter(
            (o) =>
              inClasses(o.class) &&
              (!sectionList.length || sectionList.includes(o.section.trim().toUpperCase())),
          )
          .map((o) => o.roll),
      ),
    ].sort((a, b) => a - b);

    return {
      data: enrollments.map(({ student, ...enrollment }) => toRosterRow(student, enrollment)),
      meta: {
        total,
        filtered,
        stipendCount,
        page,
        limit,
        totalPages: filtered === 0 ? 0 : Math.ceil(filtered / limit),
        availableClasses,
        availableSections,
        availableRolls,
        availableFourthSubjects,
        classCounts,
        groupCounts: grouped.map((g) => ({
          class: g.class,
          section: g.section,
          count: (g._count as { _all?: number } | undefined)?._all ?? 0,
        })),
      },
    };
  }

  /** Whole year roster, one row per enrollment. */
  async getStudents(schoolId: number, year: number) {
    const students = await this.prisma.students.findMany({
      where: { school_id: schoolId, enrollments: { some: { year } } },
      include: { enrollments: { where: { year }, orderBy: { year: 'desc' } } },
    });
    return students.flatMap(({ enrollments, ...s }) => enrollments.map((e) => toRosterRow(s, e)));
  }

  async getClassStudents(schoolId: number, year: number, level: number) {
    const maxYear = new Date().getFullYear() + 5;
    if (year < 2000 || year > maxYear) {
      throw new BadRequestException(`Invalid year. Year must be between 2000 and ${maxYear}.`);
    }
    const students = await this.prisma.students.findMany({
      where: { school_id: schoolId, enrollments: { some: { year, class: level } } },
      include: { enrollments: { where: { year, class: level }, orderBy: { year: 'desc' } } },
    });
    if (students.length === 0)
      throw new NotFoundException('No students found for the specified year');
    return students.flatMap(({ enrollments, ...s }) => enrollments.map((e) => toRosterRow(s, e)));
  }

  async getAttendanceOverview(
    schoolId: number,
    params: { year: number; level?: number; section?: string },
  ) {
    const enrollments = await this.prisma.student_enrollments.findMany({
      where: {
        school_id: schoolId,
        year: params.year,
        ...(params.level !== undefined ? { class: params.level } : {}),
        ...(params.section ? { section: params.section } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            image: true,
            login_id: true,
            available: true,
            father_phone: true,
          },
        },
      },
      orderBy: [{ class: 'asc' }, { section: 'asc' }, { roll: 'asc' }],
    });

    return enrollments.map(({ student, ...e }) => ({
      id: student.id,
      name: student.name,
      image: student.image,
      login_id: student.login_id.toString(),
      available: student.available,
      // Attendance SMS only goes to father_phone; lets the dashboard estimate match.
      has_phone: Boolean(student.father_phone?.trim()),
      class: e.class,
      section: e.section,
      roll: e.roll,
      enrollment_id: e.id,
    }));
  }

  /** The student with their enrollment of `year` (default: the newest one). */
  async getStudentProfile(schoolId: number, studentId: number, year?: number) {
    const targetYear = year ?? new Date().getFullYear();
    const { enrollments, ...student } = await this.prisma.students.findFirstOrThrow({
      where: { id: studentId, school_id: schoolId },
      include: { enrollments: { orderBy: { year: 'desc' } } },
    });
    const current = enrollments.find((e) => e.year === targetYear) ?? enrollments[0];
    if (!current) throw new NotFoundException('No enrollment found');

    return {
      ...toRosterRow(student, current),
      enrollments: enrollments.map((e) => ({
        id: e.id,
        class: e.class,
        section: e.section,
        roll: e.roll,
        year: e.year,
        group: e.group,
      })),
    };
  }

  async getStudentAttendance(
    schoolId: number,
    studentId: number,
    params: { month?: number; year: number },
  ) {
    const { month, year } = params;
    const mm = month === undefined ? '' : String(month + 1).padStart(2, '0');
    const lastDay = month === undefined ? 0 : new Date(year, month + 1, 0).getDate();
    const date: Prisma.StringFilter =
      month === undefined
        ? { startsWith: `${year}-` }
        : { gte: `${year}-${mm}-01`, lte: `${year}-${mm}-${String(lastDay).padStart(2, '0')}` };

    const rows = await this.prisma.attendence.findMany({
      where: { school_id: schoolId, student_id: studentId, date },
      select: { id: true, date: true, status: true },
      orderBy: { date: 'asc' },
    });
    const records = rows.map((row) => ({ ...row, status: row.status.trim() }));

    const count = (status: string) => records.filter((r) => r.status === status).length;
    const present = count('present');
    const total = records.length;
    return {
      records,
      stats: {
        present,
        absent: count('absent'),
        runAwayed: count('run-awayed'),
        total,
        attendanceRate: total > 0 ? Math.round((present / total) * 100) : null,
      },
      month,
      year,
    };
  }

  /** The student with this year's enrollment; 404 when not enrolled this year. */
  async getStudentById(schoolId: number, studentId: number) {
    const { enrollments, ...student } = await this.prisma.students.findFirstOrThrow({
      where: {
        id: studentId,
        school_id: schoolId,
        enrollments: { some: { year: new Date().getFullYear() } },
      },
      include: {
        enrollments: { where: { year: new Date().getFullYear() }, take: 1 },
      },
    });
    return toRosterRow(student, enrollments[0]);
  }

  async update(schoolId: number, id: number, data: z.infer<typeof updateStudentSchema>) {
    const student = await this.prisma.students.update({ where: { id, school_id: schoolId }, data });
    return sanitizeStudent(student);
  }

  async remove(schoolId: number, id: number) {
    await this.prisma.students.delete({ where: { id, school_id: schoolId } });
  }

  async removeMany(schoolId: number, ids: number[]) {
    const { count } = await this.prisma.students.deleteMany({
      where: { id: { in: ids }, school_id: schoolId },
    });
    if (count === 0) throw new NotFoundException('No matching students found');
    return count;
  }
}
