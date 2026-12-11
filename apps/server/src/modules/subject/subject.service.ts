import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import type { SubjectFormSchemaData, UpdateSubjectData } from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';

/** Form row while a batch is processed; `created` marks a main subject made for a paper group. */
type Row = SubjectFormSchemaData & { created?: boolean };

const sum = (...n: (number | null | undefined)[]) => n.reduce<number>((a, b) => a + (b || 0), 0);
const label = (s: { name: string; class: number; year?: number | null }, year: number) =>
  `${s.name} (Class ${s.class}, ${s.year || year})`;

@Injectable()
export class SubjectService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  findAll(schoolId: number) {
    return this.prisma.subjects.findMany({
      where: { school_id: schoolId },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
    });
  }

  /** Batch add (form or spreadsheet). Papers with a `subject_group` get their main subject made/reused. */
  async create(schoolId: number, input: SubjectFormSchemaData[]) {
    const year = new Date().getFullYear();

    // Own copy: the form's marks are authoritative when a breakdown is given.
    const subjects: Row[] = input.map((s) => {
      const full = sum(s.cq_mark, s.mcq_mark, s.practical_mark);
      const pass = sum(s.cq_pass_mark, s.mcq_pass_mark, s.practical_pass_mark);
      return {
        ...s,
        group: s.group?.toLowerCase() === 'general' ? null : s.group,
        ...(full > 0 && { full_mark: full }),
        ...(pass > 0 && { pass_mark: pass }),
      };
    });

    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const s of subjects) {
      const key = `${s.name}-${s.class}-${s.group || 'General'}-${s.year}`;
      if (seen.has(key)) dupes.push(`${s.name} (Class ${s.class}, ${s.year})`);
      seen.add(key);
    }
    if (dupes.length) {
      throw new BadRequestException(`Duplicate entries found in your file: ${dupes.join(', ')}`);
    }

    await this.assertParentsInSchool(
      schoolId,
      subjects.map((s) => s.parent_id),
    );

    const keyOf = (name: string, cls: number, group: string | null | undefined, y: number) =>
      `${name}|${cls}|${group ?? null}|${y}`;
    const matches = await this.prisma.subjects.findMany({
      where: {
        school_id: schoolId,
        OR: subjects.map((s) => ({
          name: s.name,
          class: s.class,
          group: s.group || null,
          year: s.year || year,
        })),
      },
      select: { name: true, class: true, group: true, year: true },
    });
    const existing = new Set(matches.map((m) => keyOf(m.name, m.class, m.group, m.year)));
    const clashes = subjects
      .filter((s) => existing.has(keyOf(s.name, s.class, s.group || null, s.year || year)))
      .map((s) => label(s, year));
    if (clashes.length) {
      throw new BadRequestException(`The following subjects already exist: ${clashes.join(', ')}`);
    }

    await rlsTransaction(async (tx) => {
      for (const s of subjects) {
        if (!s.subject_group || s.parent_id) continue;
        const where = {
          school_id: schoolId,
          name: s.subject_group,
          class: s.class,
          year: s.year || year,
          group: s.group || null,
        };
        let main = await tx.subjects.findFirst({ where });
        if (!main) {
          main = await tx.subjects.create({
            data: {
              ...where,
              subject_type: 'main',
              assessment_type: s.assessment_type || 'exam',
              priority: s.priority ?? 0,
            },
          });
        } else if (main.subject_type !== 'main') {
          main = await tx.subjects.update({
            where: { id: main.id, school_id: schoolId },
            data: { subject_type: 'main' },
          });
        } else {
          s.parent_id = main.id;
          s.subject_type = 'paper';
          continue;
        }
        // The group's main row was just made (or converted): skip the same row if the batch has it.
        for (const other of subjects) {
          if (
            other.subject_type === 'main' &&
            other.name === main.name &&
            other.class === main.class &&
            other.year === main.year
          ) {
            other.created = true;
          }
        }
        s.parent_id = main.id;
        s.subject_type = 'paper';
      }

      const data = subjects
        .filter((s) => !s.created)
        .map((s) => ({
          school_id: schoolId,
          name: s.name,
          class: s.class,
          full_mark: s.full_mark ?? 0,
          pass_mark: s.pass_mark ?? 0,
          cq_mark: s.cq_mark ?? 0,
          mcq_mark: s.mcq_mark ?? 0,
          practical_mark: s.practical_mark ?? 0,
          cq_pass_mark: s.cq_pass_mark ?? 0,
          mcq_pass_mark: s.mcq_pass_mark ?? 0,
          practical_pass_mark: s.practical_pass_mark ?? 0,
          year: s.year || year,
          group: s.group || null,
          subject_type: s.subject_type,
          parent_id: s.parent_id || null,
          assessment_type: s.assessment_type || 'exam',
          marking_scheme: s.marking_scheme || 'TOTAL',
          priority: s.priority ?? 0,
        }));
      if (data.length) await tx.subjects.createMany({ data });

      const parents = new Set(data.map((s) => s.parent_id).filter((id) => id != null));
      for (const parentId of parents) await this.syncParentMarks(tx, schoolId, parentId);
    });
  }

  /** Full replace of the form fields; re-totals the old and new parent (and itself when main). */
  async update(schoolId: number, id: number, input: UpdateSubjectData) {
    const { old_parent_id, ...data } = input;
    await this.assertParentsInSchool(schoolId, [data.parent_id]);

    const full = sum(data.cq_mark, data.mcq_mark, data.practical_mark);
    const pass = sum(data.cq_pass_mark, data.mcq_pass_mark, data.practical_pass_mark);

    return rlsTransaction(async (tx) => {
      const updated = await tx.subjects.update({
        where: { id, school_id: schoolId },
        data: {
          name: data.name,
          class: data.class,
          full_mark: full > 0 ? full : (data.full_mark ?? 0),
          pass_mark: pass > 0 ? pass : (data.pass_mark ?? 0),
          cq_mark: data.cq_mark ?? 0,
          mcq_mark: data.mcq_mark ?? 0,
          practical_mark: data.practical_mark ?? 0,
          cq_pass_mark: data.cq_pass_mark ?? 0,
          mcq_pass_mark: data.mcq_pass_mark ?? 0,
          practical_pass_mark: data.practical_pass_mark ?? 0,
          year: data.year || new Date().getFullYear(),
          group: data.group || null,
          subject_type: data.subject_type || 'single',
          parent_id: data.parent_id || null,
          assessment_type: data.assessment_type || 'exam',
          marking_scheme: data.marking_scheme || 'TOTAL',
          priority: data.priority ?? 0,
        },
      });

      if (updated.parent_id) await this.syncParentMarks(tx, schoolId, updated.parent_id);
      if (old_parent_id && old_parent_id !== updated.parent_id) {
        await this.syncParentMarks(tx, schoolId, old_parent_id);
      }
      if (updated.subject_type === 'main') await this.syncParentMarks(tx, schoolId, updated.id);
      return updated;
    });
  }

  async remove(schoolId: number, id: number) {
    const subject = await this.prisma.subjects.findFirstOrThrow({
      where: { id, school_id: schoolId },
    });

    await rlsTransaction(async (tx) => {
      await tx.subjects.delete({ where: { id, school_id: schoolId } });
      if (subject.parent_id) await this.syncParentMarks(tx, schoolId, subject.parent_id);
    });
  }

  /** Copies every subject of `fromYear` to `toYear` (parents first). Returns old id → new id. */
  async clone(schoolId: number, fromYear: number, toYear: number) {
    const subjects = await this.prisma.subjects.findMany({
      where: { school_id: schoolId, year: fromYear },
    });
    if (subjects.length === 0) throw new BadRequestException('No subjects found to clone');

    const target = await this.prisma.subjects.count({
      where: { school_id: schoolId, year: toYear },
    });
    if (target > 0) throw new BadRequestException('Subjects already exist for the target year');

    const ids: Record<number, number> = {};
    await rlsTransaction(
      async (tx) => {
        // mains and singles first, then papers (they point at the new main ids)
        for (const type of ['main', 'single', 'paper']) {
          for (const s of subjects.filter((x) => x.subject_type === type)) {
            const { id, created_at: _created, ...data } = s;
            const copy = await tx.subjects.create({
              data: {
                ...data,
                school_id: schoolId,
                year: toYear,
                ...(type === 'paper' && {
                  parent_id: data.parent_id ? ids[data.parent_id] : null,
                }),
              },
            });
            ids[id] = copy.id;
          }
        }
      },
      { timeout: 60_000 },
    );
    return ids;
  }

  /** FK checks bypass RLS, so a parent id from another school must be refused explicitly. */
  private async assertParentsInSchool(schoolId: number, ids: (number | null | undefined)[]) {
    const parentIds = [...new Set(ids.filter((id): id is number => !!id))];
    if (parentIds.length === 0) return;
    const found = await this.prisma.subjects.count({
      where: { id: { in: parentIds }, school_id: schoolId },
    });
    if (found !== parentIds.length) throw new BadRequestException('Parent subject not found');
  }

  /** A main subject carries the totals of its papers. */
  private async syncParentMarks(tx: Prisma.TransactionClient, schoolId: number, parentId: number) {
    const children = await tx.subjects.findMany({
      where: { parent_id: parentId, school_id: schoolId },
    });
    await tx.subjects.update({
      where: { id: parentId, school_id: schoolId },
      data: {
        full_mark: sum(...children.map((c) => c.full_mark)),
        pass_mark: sum(...children.map((c) => c.pass_mark)),
        // main subject sorts with its highest-priority (lowest number) paper
        priority: children.length ? Math.min(...children.map((c) => c.priority || 0)) : 0,
        assessment_type: children[0]?.assessment_type || 'exam',
      },
    });
  }
}
