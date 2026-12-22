import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import bcrypt from 'bcrypt';
import { randomInt } from 'node:crypto';
import { env } from '@/config/env.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { redis } from '@/config/redis.js';
import EmailService from '@/utils/email.service.js';
import { SMSService } from '@/utils/sms.service.js';
import { PRISMA } from '../../common/prisma.module.js';
import { AuthSessionStore } from './auth-sessions.js';
import { LoginAttemptsService } from './login-attempts.service.js';

const CODE_TTL_S = 900;
const WINDOW_S = 3600;
/**
 * Per account per hour, from one address and from everywhere. The shared limit caps the texts and
 * emails one person can be sent; an address the account has logged in from skips it, so strangers
 * cannot use it up for the real user.
 */
const REQUESTS_PER_IP = 3;
const REQUESTS = 10;
/**
 * Wrong codes per account per hour, whatever codes were issued: asking for more codes never buys
 * more guesses. Same split as above.
 */
const WRONG_PER_IP = 5;
const WRONG = 15;
/** The one answer to every request: it must not say whether the account exists. */
const GENERIC =
  'If an account exists, a reset code will be sent. If it does not arrive, contact your school.';
const BAD_CODE = 'Reset code is invalid or has expired';

/**
 * Redis keys carry the school: login ids and emails are unique only inside one school, so a code
 * issued in school A must never be found from school B's host.
 */
const teacherKey = (schoolId: number, email: string) => `teacher_reset:${schoolId}:${email}`;
const studentKey = (schoolId: number, loginId: number) => `student_reset:${schoolId}:${loginId}`;
const rateKeyOf = (codeKey: string) => codeKey.replace('_reset:', '_reset_rate:');
const wrongKeyOf = (codeKey: string) => codeKey.replace('_reset:', '_reset_wrong:');
const userKeyOf = (codeKey: string) => `${codeKey}:user`;

/** Who is asking: the account as login knows it (teachers sign in by email, students by login id). */
type Asker = { role: 'teacher' | 'student'; schoolId: number; account: string; ip: string | null };
const teacherAsker = (schoolId: number, email: string, ip: string | null): Asker => ({
  role: 'teacher',
  schoolId,
  account: email,
  ip,
});
const studentAsker = (schoolId: number, loginId: number, ip: string | null): Asker => ({
  role: 'student',
  schoolId,
  account: String(loginId),
  ip,
});

/** Teacher (by email) and student (by login id) self-service password reset: request → check-code → verify. */
@Injectable()
export class PasswordResetService {
  private readonly log = new Logger(PasswordResetService.name);

  private readonly sessions: AuthSessionStore;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly attempts: LoginAttemptsService,
  ) {
    this.sessions = new AuthSessionStore(prisma);
  }

  /** Count one more in the window: INCR and EXPIRE in one transaction, so a key never outlives it. */
  private async bump(key: string) {
    const res = await redis.multi().incr(key).expire(key, WINDOW_S, 'NX').exec();
    return Number(res?.[0]?.[1] ?? 0);
  }

  /**
   * Count against the address's own limit, then (unless the address is known) the account's shared
   * one. An address over its own limit stops before the shared counter, so one address alone can
   * never use it up. Returns the keys counted, or null when over a limit.
   */
  private async count(key: string, who: Asker, perIp: number, total: number) {
    const ipKey = `${key}:${who.ip ?? 'unknown'}`;
    if ((await this.bump(ipKey)) > perIp) return null;
    if (await this.attempts.isKnownAddress(who)) return [ipKey];
    return (await this.bump(key)) > total ? null : [ipKey, key];
  }

  /** Counts every request, also for accounts that do not exist, so the 429 says nothing either. */
  private async assertUnderRateLimit(codeKey: string, who: Asker) {
    if (!(await this.count(rateKeyOf(codeKey), who, REQUESTS_PER_IP, REQUESTS))) {
      throw new HttpException(
        'Too many reset requests. Please try again after 1 hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Issue a code for one user: the user id is kept beside it and checked again on verify. */
  private async storeCode(codeKey: string, userId: number) {
    const code = randomInt(100000, 1000000).toString();
    await redis.set(userKeyOf(codeKey), String(userId), 'EX', CODE_TTL_S);
    await redis.set(codeKey, code, 'EX', CODE_TTL_S);
    return code;
  }

  private async assertCode(codeKey: string, code: string, who: Asker) {
    const stored = await redis.get(codeKey);
    if (!stored) throw new BadRequestException(BAD_CODE);

    // Counted before comparing, so parallel guesses cannot outrun the limit; a right code is given
    // back. Over a limit even the right code is refused, until the hour is over.
    const counted = await this.count(wrongKeyOf(codeKey), who, WRONG_PER_IP, WRONG);
    if (!counted) throw new BadRequestException(BAD_CODE);
    if (stored === code) {
      const refund = redis.multi();
      for (const key of counted) refund.decr(key);
      await refund.exec();
      return;
    }
    throw new BadRequestException(BAD_CODE);
  }

  /** The code was issued to another user (e.g. the email moved to a new teacher since) → 400. */
  private async assertIssuedTo(codeKey: string, userId: number) {
    if ((await redis.get(userKeyOf(codeKey))) !== String(userId)) {
      throw new BadRequestException(BAD_CODE);
    }
  }

  // ── Teacher ────────────────────────────────────────────────────────────────

  async requestTeacher(schoolId: number, email: string, ip: string | null) {
    const codeKey = teacherKey(schoolId, email);
    await this.assertUnderRateLimit(codeKey, teacherAsker(schoolId, email, ip));

    const teacher = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
    });
    // Not awaited: waiting for the email would make an existing account answer later.
    if (teacher) void this.sendTeacherCode(codeKey, teacher, email);
    return { message: GENERIC };
  }

  private async sendTeacherCode(
    codeKey: string,
    teacher: { id: number; name: string },
    email: string,
  ) {
    try {
      const code = await this.storeCode(codeKey, teacher.id);
      await EmailService.sendEmail({
        from: env.FROM_EMAIL,
        to: email,
        subject: 'Password Reset Code - School Management System',
        body: `Hello ${teacher.name},\n\nYou requested a password reset. Your 6-digit verification code is:\n\n${code}\n\nThis code will expire in 15 minutes.\n\nIf you didn't request this, please ignore this email.\n\nBest regards,\nSchool Management System`,
      });
    } catch (error) {
      this.log.error('Failed to send reset email', error);
    }
  }

  checkTeacherCode(schoolId: number, email: string, code: string, ip: string | null) {
    return this.assertCode(teacherKey(schoolId, email), code, teacherAsker(schoolId, email, ip));
  }

  async verifyTeacher(
    schoolId: number,
    email: string,
    code: string,
    newPassword: string,
    ip: string | null,
  ) {
    const codeKey = teacherKey(schoolId, email);
    await this.assertCode(codeKey, code, teacherAsker(schoolId, email, ip));

    const teacher = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
    });
    if (!teacher) throw new BadRequestException(BAD_CODE);
    await this.assertIssuedTo(codeKey, teacher.id);

    await this.prisma.teachers.updateMany({
      where: { id: teacher.id, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await this.sessions.revokeUsers('teacher', schoolId, [teacher.id]);
    await redis.del(codeKey, userKeyOf(codeKey));
  }

  // ── Student ────────────────────────────────────────────────────────────────

  private parseLoginId(loginId: string) {
    const id = parseInt(loginId, 10);
    if (Number.isNaN(id)) throw new BadRequestException('Invalid login ID format');
    return id;
  }

  async requestStudent(schoolId: number, loginId: string, ip: string | null) {
    const loginIdInt = this.parseLoginId(loginId);
    const codeKey = studentKey(schoolId, loginIdInt);
    await this.assertUnderRateLimit(codeKey, studentAsker(schoolId, loginIdInt, ip));

    const student = await this.prisma.students.findFirst({
      where: { login_id: loginIdInt, school_id: schoolId },
    });
    // Not awaited: waiting for the SMS would make an existing account answer later.
    if (student) void this.sendStudentCode(codeKey, student);
    return { message: GENERIC };
  }

  private async sendStudentCode(
    codeKey: string,
    student: { id: number; name: string; father_phone: string | null },
  ) {
    const phone = student.father_phone;
    if (!phone) {
      this.log.warn(`Password reset: student ${student.id} has no phone number`);
      return;
    }

    const logSms = (status: 'sent' | 'failed', error_reason: string | null) =>
      this.prisma.sms_logs
        .create({
          data: {
            category: 'password_reset',
            student_id: student.id,
            phone_number: phone,
            message: 'Password reset code sent',
            status,
            error_reason,
          },
        })
        .catch((e) => this.log.error('Failed to write sms_logs entry', e));

    try {
      const code = await this.storeCode(codeKey, student.id);
      const result = await SMSService.sendPasswordResetCode(phone, code, student.name);
      await logSms(
        result.success ? 'sent' : 'failed',
        result.success ? null : (result.message ?? null),
      );
    } catch (error) {
      this.log.error('Failed to send reset SMS', error);
      await logSms('failed', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  async checkStudentCode(schoolId: number, loginId: string, code: string, ip: string | null) {
    const id = this.parseLoginId(loginId);
    await this.assertCode(studentKey(schoolId, id), code, studentAsker(schoolId, id, ip));
  }

  async verifyStudent(
    schoolId: number,
    loginId: string,
    code: string,
    newPassword: string,
    ip: string | null,
  ) {
    const loginIdInt = this.parseLoginId(loginId);
    const codeKey = studentKey(schoolId, loginIdInt);
    await this.assertCode(codeKey, code, studentAsker(schoolId, loginIdInt, ip));

    const student = await this.prisma.students.findFirst({
      where: { login_id: loginIdInt, school_id: schoolId },
    });
    if (!student) throw new BadRequestException(BAD_CODE);
    await this.assertIssuedTo(codeKey, student.id);

    await this.prisma.students.updateMany({
      where: { id: student.id, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await this.sessions.revokeUsers('student', schoolId, [student.id]);
    await redis.del(codeKey, userKeyOf(codeKey));
  }
}
