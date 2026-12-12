import { ConflictException, Inject, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import generatePassword from '@/utils/pwgenerator.js';
import { hasGroups, type addStudentsRequestSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { PRISMA } from '../../../common/prisma.module.js';
import { batchOf, emailCredentials, loginIdOf, xlsxBuffer } from '../student.shared.js';
import { SchoolClassesService } from '../../school-classes/school-classes.service.js';
import { freeRolls } from './free-rolls.js';

export type NewStudent = z.infer<typeof addStudentsRequestSchema>['students'][number];

const CREDENTIAL_HEADERS = [
  'Login ID',
  'Name',
  'Password',
  'Batch',
  'Class',
  'Section',
  'Roll',
  'Religion',
];

/** Admission / spreadsheet import: creates students + enrollments and returns their logins. */
@Injectable()
export class StudentImportService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly schoolClasses: SchoolClassesService,
  ) {}

  /**
   * One roll already held by someone else (e.g. a retained student numbered after promotion) moves
   * to the end of its section instead of the enrollment being silently skipped. Rows of students
   * that already exist (a re-import, same login id) are not re-created and get no credentials.
   */
  async addStudents(schoolId: number, students: NewStudent[]) {
    const thisYear = new Date().getFullYear();
    const sections = await this.schoolClasses.checkSections(schoolId, students);
    const classes = await this.schoolClasses.findAll(schoolId);
    const slots = students.map((s, i) => ({
      year: s.year ?? thisYear,
      class: s.class,
      section: sections[i],
      roll: s.roll,
      group: hasGroups(s.class) ? s.group?.trim() || null : null,
    }));

    const fileLoginIds = new Set(slots.map((s) => loginIdOf(s, classes)));
    const enrolled = await this.prisma.student_enrollments.findMany({
      where: {
        school_id: schoolId,
        OR: slots.map((s) => ({ year: s.year, class: s.class })),
      },
      select: {
        year: true,
        class: true,
        section: true,
        roll: true,
        student: { select: { login_id: true } },
      },
    });
    const rolls = freeRolls(
      slots,
      enrolled.filter((e) => !fileLoginIds.has(e.student.login_id)),
    );

    const rows = await Promise.all(
      students.map(async (student, i) => {
        const slot = slots[i];
        const password = generatePassword();
        return {
          student,
          slot,
          roll: rolls[i],
          password,
          hashedPassword: await bcrypt.hash(password, 10),
          batch: String(batchOf(slot, classes)),
          loginId: loginIdOf({ ...slot, roll: rolls[i] }, classes),
        };
      }),
    );

    const loginIds = rows.map((r) => r.loginId);
    const existing = await this.prisma.students.findMany({
      where: { school_id: schoolId, login_id: { in: loginIds } },
      select: { login_id: true },
    });
    const existingLoginIds = new Set(existing.map((s) => s.login_id));
    const clash = rows.find((r) => r.roll !== r.slot.roll && existingLoginIds.has(r.loginId));
    if (clash) {
      throw new ConflictException(
        `Roll ${clash.slot.roll} of ${clash.student.name} is taken and the next free roll's login ID ${clash.loginId} already exists.`,
      );
    }

    const createdCount = await rlsTransaction(async (tx) => {
      const created = await tx.students.createMany({
        data: rows.map(({ student: s, batch, loginId, hashedPassword }) => ({
          school_id: schoolId,
          login_id: loginId,
          name: s.name,
          father_name: s.father_name,
          mother_name: s.mother_name,
          father_phone: s.father_phone,
          mother_phone: s.mother_phone,
          batch,
          village: s.village,
          post_office: s.post_office,
          upazila: s.upazila,
          district: s.district,
          dob: s.dob,
          has_stipend: s.has_stipend,
          religion: s.religion,
          password: hashedPassword,
        })),
        skipDuplicates: true,
      });

      const saved = await tx.students.findMany({
        where: { school_id: schoolId, login_id: { in: loginIds } },
        select: { id: true, login_id: true },
      });
      const idOf = new Map(saved.map((s) => [s.login_id, s.id]));
      const unresolved = rows.filter((r) => !idOf.has(r.loginId));
      if (unresolved.length > 0) {
        throw new ConflictException(
          `Could not create student(s) with login ID ${unresolved.map((r) => r.loginId.toString()).join(', ')}`,
        );
      }

      await tx.student_enrollments.createMany({
        data: rows.map((r) => ({
          school_id: schoolId,
          student_id: idOf.get(r.loginId)!,
          class: r.slot.class,
          roll: r.roll,
          section: r.slot.section,
          year: r.slot.year,
          group: r.slot.group,
        })),
        skipDuplicates: true,
      });
      return created.count;
    });

    const excelBuffer = xlsxBuffer(
      rows
        .filter((r) => !existingLoginIds.has(r.loginId))
        .map((r) => ({
          'Login ID': r.loginId.toString(),
          Name: r.student.name,
          Password: r.password,
          Batch: r.batch,
          Class: r.slot.class,
          Section: r.slot.section,
          Roll: r.roll,
          Religion: r.student.religion,
        })),
      'Students',
      CREDENTIAL_HEADERS,
    );

    if (rows.some((r) => !existingLoginIds.has(r.loginId))) {
      void emailCredentials(
        'New Students Registered - Credentials',
        `Hello Headmaster,\n\nPlease find attached the login credentials for the ${createdCount} newly registered students.\n\nBest regards,\nSchool Management System`,
        'students_credentials.xlsx',
        excelBuffer,
      );
    }

    return { excelBuffer, createdCount, requestedCount: rows.length };
  }
}
