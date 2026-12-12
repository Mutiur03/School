import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { classLabel, className, type SchoolClassesData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { redis } from '@/config/redis.js';
import { PRISMA } from '../../common/prisma.module.js';
import { schoolInfoKey } from '../school/school.service.js';

const select = { class: true, sections: true } as const;

@Injectable()
export class SchoolClassesService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  findAll(schoolId: number) {
    return this.prisma.school_classes.findMany({
      where: { school_id: schoolId },
      select,
      orderBy: { class: 'asc' },
    });
  }

  /**
   * The list plus this year's enrolled students per section ('' = class without sections), so
   * the super-admin editor can lock what `replace` would refuse to remove.
   */
  async findAllWithStudents(schoolId: number) {
    const [rows, used] = await Promise.all([this.findAll(schoolId), this.enrolled(schoolId)]);
    return rows.map((r) => ({
      ...r,
      students: Object.fromEntries(
        used.filter((u) => u.class === r.class).map((u) => [u.section.trim(), u._count._all]),
      ) as Record<string, number>,
    }));
  }

  private enrolled(schoolId: number) {
    return this.prisma.student_enrollments.groupBy({
      by: ['class', 'section'],
      where: { school_id: schoolId, year: new Date().getFullYear() },
      _count: { _all: true },
    });
  }

  /**
   * Checks each (class, section) against the school's list and returns the
   * sections as the school spells them ('' for a class without sections; a
   * blank section picks the only one when the class has exactly one).
   */
  async checkSections(schoolId: number, slots: { class: number; section?: string | null }[]) {
    const rows = await this.findAll(schoolId);
    return slots.map(({ class: cls, section }) => {
      const row = rows.find((r) => r.class === cls);
      if (!row)
        throw new BadRequestException(`${classLabel(cls)} is not in this school's class list`);
      const wanted = (section ?? '').trim();
      if (!row.sections.length) return '';
      if (!wanted && row.sections.length === 1) return row.sections[0];
      const found = row.sections.find((s) => s.toUpperCase() === wanted.toUpperCase());
      if (found === undefined) {
        throw new BadRequestException(
          wanted
            ? `Section ${wanted} is not in ${classLabel(cls)}`
            : `Section is required for ${classLabel(cls)}`,
        );
      }
      return found;
    });
  }

  async checkSection(schoolId: number, cls: number, section?: string | null) {
    return (await this.checkSections(schoolId, [{ class: cls, section }]))[0];
  }

  /**
   * Replaces the school's classes. A class or section that still has students
   * enrolled this year cannot be removed (their rows would point at nothing).
   */
  async replace(schoolId: number, rows: SchoolClassesData) {
    const year = new Date().getFullYear();
    const used = await this.enrolled(schoolId);
    for (const u of used) {
      const row = rows.find((r) => r.class === u.class);
      const section = u.section.trim();
      const kept = row && (row.sections.length ? row.sections.includes(section) : section === '');
      if (!kept) {
        const what = section ? `section ${section} of ` : '';
        throw new BadRequestException(
          `Cannot remove ${what}class ${className(u.class)}: students are enrolled in ${year}`,
        );
      }
    }

    // One real transaction: a bare `$transaction([...])` runs each op on its own connection, so the
    // insert can race ahead of the delete and hit the unique (school_id, class) key.
    await rlsTransaction(async (tx) => {
      await tx.school_classes.deleteMany({ where: { school_id: schoolId } });
      await tx.school_classes.createMany({
        data: rows.map((r) => ({
          school_id: schoolId,
          class: r.class,
          sections: r.sections,
        })),
      });
    });
    await redis.del(schoolInfoKey(schoolId)).catch(() => {});
    return this.findAll(schoolId);
  }
}
