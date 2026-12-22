import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as XLSX from 'xlsx';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import { getUploadUrl } from '@/config/r2.js';
import { assertImageType } from '@/common/upload-types.js';
import { env } from '@/config/env.js';
import { redis } from '@/config/redis.js';
import EmailService from '@/utils/email.service.js';
import generatePassword from '@/utils/pwgenerator.js';
import {
  assertTenantR2KeyIfPresent,
  deleteFromR2IfPresent,
  tenantR2Key,
} from '@/utils/r2Key.util.js';
import type { TeacherFormSchemaData } from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';
import { MarksheetCacheService } from '../marksheets/cache/marksheet-cache.service.js';
import { headMsgCacheKey } from './head-message.service.js';

const sanitize = <T extends { password?: string }>(teacher: T) => {
  const { password: _password, ...rest } = teacher;
  return rest;
};

/** Head teacher roles, in the order a credentials email looks for one. */
const HEAD_DESIGNATIONS = ['Headmaster', 'Headmaster (Incharge)'];

/** A generated password, returned once so the app can show it (never stored in plain text). */
export interface TeacherCredential {
  id: number;
  name: string;
  email: string;
  designation: string | null;
  password: string;
}

const toXlsx = (rows: object[], sheet: string) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), sheet);
  return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
};

@Injectable()
export class TeacherService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly marksheetCache: MarksheetCacheService,
  ) {}

  async findPaginated(schoolId: number, params: { page: number; limit: number; search?: string }) {
    const page = Number.isFinite(params.page) && params.page > 0 ? Math.floor(params.page) : 1;
    const limit =
      Number.isFinite(params.limit) && params.limit > 0
        ? Math.min(Math.floor(params.limit), 200)
        : 20;
    const search = params.search?.trim();

    const base: Prisma.teachersWhereInput = { available: true, school_id: schoolId };
    const where: Prisma.teachersWhereInput = search
      ? {
          ...base,
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { designation: { contains: search, mode: 'insensitive' } },
            { address: { contains: search, mode: 'insensitive' } },
          ],
        }
      : base;

    // ponytail: the total ignores `search` (legacy behavior, the page's "of N" is the school's roster)
    const [total, teachers] = await this.prisma.$transaction([
      this.prisma.teachers.count({ where: base }),
      this.prisma.teachers.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      data: teachers.map(sanitize),
      meta: { total, page, limit, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async findAll(schoolId: number) {
    const teachers = await this.prisma.teachers.findMany({
      where: { available: true, school_id: schoolId },
    });
    return teachers.map(sanitize);
  }

  /** Adds teachers with generated passwords; returns the rows and the credentials sheet. */
  async create(schoolId: number, teachers: TeacherFormSchemaData[]) {
    const emails = teachers.map((t) => t.email);
    // Case-insensitive, like the lookup below: Rahim@x and rahim@x are one sign-in address.
    if (new Set(emails.map((e) => e.toLowerCase())).size !== emails.length) {
      throw new BadRequestException('Duplicate emails found in the provided list');
    }

    const existing = await this.emailsInUse(emails);
    if (existing.length > 0) {
      throw new BadRequestException(
        `Teachers with following emails already exist: ${existing.map((t) => t.email).join(', ')}`,
      );
    }

    const prepared = await Promise.all(
      teachers.map(async (t) => {
        const password = generatePassword();
        return { ...t, password, hashed: await bcrypt.hash(password, 10) };
      }),
    );

    await this.prisma.teachers.createMany({
      data: prepared.map(({ password: _plain, hashed, ...t }) => ({
        ...t,
        password: hashed,
        school_id: schoolId,
      })),
    });
    const created = await this.prisma.teachers.findMany({
      where: { school_id: schoolId, email: { in: emails } },
    });
    const idByEmail = new Map(created.map((t) => [t.email, t.id]));
    const credentials: TeacherCredential[] = prepared.map((t) => ({
      id: idByEmail.get(t.email) ?? 0,
      name: t.name,
      email: t.email,
      designation: t.designation ?? null,
      password: t.password,
    }));

    const excelBuffer = toXlsx(
      prepared.map((t) => ({
        Name: t.name,
        Email: t.email,
        Phone: t.phone,
        Designation: t.designation,
        Address: t.address || '',
        Password: t.password,
      })),
      'Teachers',
    );
    void this.emailHead(
      schoolId,
      'New Teachers Registered - Credentials',
      `Hello Headmaster,\n\nPlease find attached the login credentials for the ${prepared.length} newly registered teachers.\n\nBest regards,\nSchool Management System`,
      'teachers_credentials.xlsx',
      excelBuffer,
    );

    return {
      data: created.map(sanitize),
      inserted_count: prepared.length,
      excelBuffer,
      credentials,
    };
  }

  async update(schoolId: number, id: number, data: TeacherFormSchemaData) {
    const existing = await this.requireTeacher(schoolId, id);
    const result = await this.prisma.teachers.update({
      where: { id, school_id: schoolId },
      data,
    });
    await redis.del(headMsgCacheKey(schoolId));
    if (existing.name !== data.name) await this.invalidateMarksheets(schoolId, id);
    return sanitize(result);
  }

  /**
   * Soft delete: the teacher stays for old marksheets. Their class teacher posts from this year on
   * are cleared, so those classes show "No class teacher" instead of someone who left; earlier
   * years keep them (past marksheets still print their signature).
   */
  async remove(schoolId: number, id: number) {
    await this.requireTeacher(schoolId, id);
    const fromYear = new Date().getFullYear();
    const posts = await rlsTransaction(async (tx) => {
      await tx.teachers.update({
        where: { id, school_id: schoolId },
        data: { available: false },
      });
      // RETURNING: report and invalidate only the posts actually cleared, so one reassigned
      // meanwhile keeps its new teacher and isn't reported as empty.
      return tx.$queryRaw<{ class_name: number; section: string; year: number }[]>`
        DELETE FROM levels
        WHERE teacher_id = ${id} AND school_id = ${schoolId} AND year >= ${fromYear}
        RETURNING class_name, section, year`;
    });
    await redis.del(headMsgCacheKey(schoolId));
    for (const p of posts) {
      try {
        await this.marksheetCache.invalidateForClassSection(
          schoolId,
          p.class_name,
          p.section,
          p.year,
        );
      } catch (err) {
        console.warn(
          'Marksheet invalidation failed after removing a class teacher:',
          err instanceof Error ? err.message : err,
        );
      }
    }
    return {
      cleared_classes: posts.map(({ class_name, section, year }) => ({
        class_name,
        section,
        year,
      })),
    };
  }

  /**
   * `teachers.email` is unique across all schools, so look past this tenant's RLS. Callers only
   * show names for rows of their own school.
   */
  private emailsInUse(emails: string[]) {
    // `async`/`await`: Prisma queries run lazily, so the query must start inside the context.
    return runWithRlsContext(
      { isSuperAdmin: true },
      async () =>
        await this.prisma.teachers.findMany({
          where: { email: { in: emails, mode: 'insensitive' } },
          select: { email: true, name: true, available: true, school_id: true },
        }),
    );
  }

  /**
   * Which of these emails are already taken, removed teachers included (the address stays taken).
   * Lets the Excel import show the problem rows before adding anyone. A teacher of another school
   * comes back without a name, so nothing about that school leaks.
   */
  async checkEmails(schoolId: number, emails: string[]) {
    const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
    if (!wanted.length) return { taken: [] };
    const rows = await this.emailsInUse(wanted);
    return {
      taken: rows.map((t) =>
        t.school_id === schoolId
          ? { email: t.email, name: t.name, removed: !t.available }
          : { email: t.email, name: '', removed: false },
      ),
    };
  }

  async getPresignedUploadUrl(
    schoolId: number,
    id: number,
    kind: 'image' | 'signature',
    filename: string,
    contentType: string,
  ) {
    assertImageType(contentType);
    await this.requireTeacher(schoolId, id);
    // Signatures always get a unique key so path fingerprints (and R2 deletes) see a real change.
    const key = tenantR2Key(
      kind === 'image'
        ? `teachers/${id}-${Date.now()}-${filename}`
        : `signatures/${id}-${Date.now()}-${randomUUID().slice(0, 8)}.${
            filename.includes('.') ? filename.split('.').pop() : contentType.split('/')[1] || 'png'
          }`,
    );
    return { uploadUrl: await getUploadUrl(key, contentType), key };
  }

  async saveImage(schoolId: number, id: number, key: string | null) {
    const existing = await this.requireTeacher(schoolId, id);
    assertTenantR2KeyIfPresent(key);
    if (existing.image && existing.image !== key) await deleteFromR2IfPresent(existing.image);
    const result = await this.prisma.teachers.update({
      where: { id, school_id: schoolId },
      data: { image: key },
    });
    await redis.del(headMsgCacheKey(schoolId));
    return sanitize(result);
  }

  async saveSignature(schoolId: number, id: number, key: string | null) {
    const existing = await this.requireTeacher(schoolId, id);
    assertTenantR2KeyIfPresent(key);
    if (existing.signature && existing.signature !== key) {
      await deleteFromR2IfPresent(existing.signature);
    }
    const result = await this.prisma.teachers.update({
      where: { id, school_id: schoolId },
      data: { signature: key },
    });
    await this.invalidateMarksheets(schoolId, id);
    return sanitize(result);
  }

  async changePassword(
    schoolId: number,
    id: number,
    dto: { currentPassword: string; newPassword: string },
  ) {
    const teacher = await this.requireTeacher(schoolId, id);
    if (!teacher.password) throw new UnauthorizedException('No password set for this teacher');
    if (!(await bcrypt.compare(dto.currentPassword, teacher.password))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.prisma.teachers.update({
      where: { id, school_id: schoolId },
      data: { password: await bcrypt.hash(dto.newPassword, 10) },
    });
  }

  /**
   * New passwords for the given teachers: the credentials sheet (also emailed to the head) and the
   * passwords themselves, so the app can show them once.
   */
  async rotatePasswords(schoolId: number, teacherIds: number[]) {
    const teachers = await this.prisma.teachers.findMany({
      where: { id: { in: teacherIds }, available: true, school_id: schoolId },
      select: { id: true, name: true, email: true, designation: true },
    });
    if (teachers.length === 0) throw new NotFoundException('No matching teachers found');

    const rotated = await Promise.all(
      teachers.map(async (t) => {
        const password = generatePassword();
        return { ...t, password, hashed: await bcrypt.hash(password, 10) };
      }),
    );

    await rlsTransaction(
      async (tx) => {
        for (const t of rotated) {
          await tx.teachers.update({
            where: { id: t.id, school_id: schoolId },
            data: { password: t.hashed },
          });
        }
      },
      { timeout: 120_000 },
    );

    const excelBuffer = toXlsx(
      rotated.map((t) => ({
        Name: t.name,
        Email: t.email || 'N/A',
        Designation: t.designation || 'N/A',
        'New Password': t.password,
      })),
      'Rotated Passwords',
    );
    void this.emailHead(
      schoolId,
      'Teacher Passwords Rotated - New Credentials',
      `Hello Headmaster,\n\nPlease find attached the new login credentials for the ${rotated.length} teachers whose passwords were just rotated.\n\nBest regards,\nSchool Management System`,
      'rotated_passwords.xlsx',
      excelBuffer,
    );
    const credentials: TeacherCredential[] = rotated.map((t) => ({
      id: t.id,
      name: t.name,
      email: t.email,
      designation: t.designation ?? null,
      password: t.password,
    }));
    return { excelBuffer, credentials };
  }

  private async requireTeacher(schoolId: number, id: number) {
    const teacher = await this.prisma.teachers.findFirst({
      where: { id, school_id: schoolId, available: true },
    });
    if (!teacher) throw new NotFoundException('Teacher not found');
    return teacher;
  }

  /**
   * The school's head teacher's email: the head set on the head message, else the first teacher
   * listed as Headmaster or Headmaster (Incharge). Null when the school has neither.
   */
  async headEmail(schoolId: number): Promise<string | null> {
    const head = await this.prisma.head_msg.findFirst({
      where: { school_id: schoolId },
      orderBy: { updated_at: 'desc' },
      select: { teacher: { select: { email: true, available: true } } },
    });
    if (head?.teacher?.available && head.teacher.email) return head.teacher.email;
    for (const designation of HEAD_DESIGNATIONS) {
      const t = await this.prisma.teachers.findFirst({
        where: { school_id: schoolId, available: true, designation },
        orderBy: { id: 'asc' },
        select: { email: true },
      });
      if (t?.email) return t.email;
    }
    return null;
  }

  /** Sends the credentials sheet to this school's head teacher; skipped when there is none. */
  private async emailHead(
    schoolId: number,
    subject: string,
    body: string,
    filename: string,
    content: Buffer,
  ) {
    try {
      const to = await this.headEmail(schoolId);
      if (!to) {
        console.warn(`No head teacher email for school ${schoolId}; credentials email skipped`);
        return;
      }
      await EmailService.sendEmailWithAttachment({
        from: env.FROM_EMAIL,
        to,
        subject,
        body,
        attachment: { filename, content },
      });
    } catch (err) {
      console.error('Failed to send headmaster email:', err);
    }
  }

  private async invalidateMarksheets(schoolId: number, teacherId: number) {
    try {
      await this.marksheetCache.invalidateForTeacherProfile(schoolId, teacherId);
    } catch (err) {
      console.warn(
        'Marksheet invalidation failed after teacher profile change:',
        err instanceof Error ? err.message : err,
      );
    }
  }
}
