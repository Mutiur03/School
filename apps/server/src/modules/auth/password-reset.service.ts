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

const CODE_TTL_S = 900;
const RATE_WINDOW_S = 3600;
const RATE_MAX = 3;
/** The one answer to every request: it must not say whether the account exists. */
const GENERIC =
  'If an account exists, a reset code will be sent. If it does not arrive, contact your school.';
const BAD_CODE = 'Reset code is invalid or has expired';

/** Teacher (by email) and student (by login id) self-service password reset: request → check-code → verify. */
@Injectable()
export class PasswordResetService {
  private readonly log = new Logger(PasswordResetService.name);

  private readonly sessions: AuthSessionStore;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    this.sessions = new AuthSessionStore(prisma);
  }

  /** Counts every request, also for accounts that do not exist, so the 429 says nothing either. */
  private async assertUnderRateLimit(key: string) {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, RATE_WINDOW_S);
    if (count > RATE_MAX) {
      throw new HttpException(
        'Too many reset requests. Please try again after 1 hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async storeCode(codeKey: string) {
    const code = randomInt(100000, 1000000).toString();
    await redis.set(codeKey, code, 'EX', CODE_TTL_S);
    return code;
  }

  private async assertCode(codeKey: string, code: string) {
    const stored = await redis.get(codeKey);
    if (!stored || stored !== code) throw new BadRequestException(BAD_CODE);
  }

  // ── Teacher ────────────────────────────────────────────────────────────────

  async requestTeacher(schoolId: number, email: string) {
    const rateKey = `teacher_reset_rate:${email}`;
    await this.assertUnderRateLimit(rateKey);

    const teacher = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
    });
    // Not awaited: waiting for the email would make an existing account answer later.
    if (teacher) void this.sendTeacherCode(email, teacher.name);
    return { message: GENERIC };
  }

  private async sendTeacherCode(email: string, name: string) {
    try {
      const code = await this.storeCode(`teacher_reset:${email}`);
      await EmailService.sendEmail({
        from: env.FROM_EMAIL,
        to: email,
        subject: 'Password Reset Code - School Management System',
        body: `Hello ${name},\n\nYou requested a password reset. Your 6-digit verification code is:\n\n${code}\n\nThis code will expire in 15 minutes.\n\nIf you didn't request this, please ignore this email.\n\nBest regards,\nSchool Management System`,
      });
    } catch (error) {
      this.log.error('Failed to send reset email', error);
    }
  }

  checkTeacherCode(email: string, code: string) {
    return this.assertCode(`teacher_reset:${email}`, code);
  }

  async verifyTeacher(schoolId: number, email: string, code: string, newPassword: string) {
    const codeKey = `teacher_reset:${email}`;
    await this.assertCode(codeKey, code);

    const teacher = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
    });
    if (!teacher) throw new BadRequestException(BAD_CODE);

    await this.prisma.teachers.updateMany({
      where: { id: teacher.id, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await this.sessions.revokeUsers('teacher', schoolId, [teacher.id]);
    await redis.del(codeKey);
  }

  // ── Student ────────────────────────────────────────────────────────────────

  private parseLoginId(loginId: string) {
    const id = parseInt(loginId, 10);
    if (Number.isNaN(id)) throw new BadRequestException('Invalid login ID format');
    return id;
  }

  async requestStudent(schoolId: number, loginId: string) {
    const loginIdInt = this.parseLoginId(loginId);
    const rateKey = `student_reset_rate:${loginId}`;
    await this.assertUnderRateLimit(rateKey);

    const student = await this.prisma.students.findFirst({
      where: { login_id: loginIdInt, school_id: schoolId },
    });
    // Not awaited: waiting for the SMS would make an existing account answer later.
    if (student) void this.sendStudentCode(`student_reset:${loginId}`, student);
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
      const code = await this.storeCode(codeKey);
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

  checkStudentCode(loginId: string, code: string) {
    return this.assertCode(`student_reset:${loginId}`, code);
  }

  async verifyStudent(schoolId: number, loginId: string, code: string, newPassword: string) {
    const loginIdInt = this.parseLoginId(loginId);
    const codeKey = `student_reset:${loginId}`;
    await this.assertCode(codeKey, code);

    const student = await this.prisma.students.findFirst({
      where: { login_id: loginIdInt, school_id: schoolId },
    });
    if (!student) throw new BadRequestException(BAD_CODE);

    await this.prisma.students.updateMany({
      where: { id: student.id, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await this.sessions.revokeUsers('student', schoolId, [student.id]);
    await redis.del(codeKey);
  }
}
