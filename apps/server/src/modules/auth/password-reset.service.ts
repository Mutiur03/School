import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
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
/** Wrong tries one code survives. */
const MAX_WRONG_CODES = 5;
const GENERIC = 'If an account exists, a reset code will be sent.';

/** Teacher (by email) and student (by login id) self-service password reset: request → check-code → verify. */
@Injectable()
export class PasswordResetService {
  private readonly log = new Logger(PasswordResetService.name);

  private readonly sessions: AuthSessionStore;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    this.sessions = new AuthSessionStore(prisma);
  }

  private async assertUnderRateLimit(key: string) {
    const count = parseInt((await redis.get(key)) ?? '0', 10);
    if (count >= RATE_MAX) {
      throw new HttpException(
        'Too many reset requests. Please try again after 1 hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async storeCode(codeKey: string, rateKey: string) {
    const code = randomInt(100000, 1000000).toString();
    await redis.set(codeKey, code, 'EX', CODE_TTL_S);
    await redis.incr(rateKey);
    await redis.expire(rateKey, RATE_WINDOW_S);
    return code;
  }

  private async assertCode(codeKey: string, code: string) {
    const stored = await redis.get(codeKey);
    if (!stored) throw new BadRequestException('Reset code has expired or is invalid');

    // Counted before comparing, so parallel guesses cannot outrun the limit. The counter belongs to
    // this code: a newly requested code starts at zero.
    const triesKey = `${codeKey}:tries:${stored}`;
    const tries = await redis.incr(triesKey);
    if (tries === 1) await redis.expire(triesKey, CODE_TTL_S);
    if (tries <= MAX_WRONG_CODES && stored === code) {
      await redis.decr(triesKey);
      return;
    }
    if (tries >= MAX_WRONG_CODES) await redis.del(codeKey);
    throw new BadRequestException('Invalid reset code');
  }

  // ── Teacher ────────────────────────────────────────────────────────────────

  async requestTeacher(schoolId: number, email: string) {
    const rateKey = `teacher_reset_rate:${email}`;
    await this.assertUnderRateLimit(rateKey);

    const teacher = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
    });
    if (!teacher) return { message: GENERIC };

    const code = await this.storeCode(`teacher_reset:${email}`, rateKey);
    try {
      await EmailService.sendEmail({
        from: env.FROM_EMAIL,
        to: email,
        subject: 'Password Reset Code - School Management System',
        body: `Hello ${teacher.name},\n\nYou requested a password reset. Your 6-digit verification code is:\n\n${code}\n\nThis code will expire in 15 minutes.\n\nIf you didn't request this, please ignore this email.\n\nBest regards,\nSchool Management System`,
      });
    } catch (error) {
      this.log.error('Failed to send reset email', error);
      throw new InternalServerErrorException('Failed to send reset email. Please try again.');
    }
    return { message: 'Reset code sent to your email.' };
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
    if (!teacher) throw new NotFoundException('Teacher not found');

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
    if (!student) return { message: GENERIC };
    if (!student.father_phone) {
      throw new BadRequestException(
        'No phone number associated with this account. Please contact the school administration.',
      );
    }

    const code = await this.storeCode(`student_reset:${loginId}`, rateKey);
    const logSms = (status: 'sent' | 'failed', error_reason: string | null) =>
      this.prisma.sms_logs
        .create({
          data: {
            category: 'password_reset',
            student_id: student.id,
            phone_number: student.father_phone!,
            message: 'Password reset code sent',
            status,
            error_reason,
          },
        })
        .catch((e) => this.log.error('Failed to write sms_logs entry', e));

    let result;
    try {
      result = await SMSService.sendPasswordResetCode(student.father_phone, code, student.name);
    } catch (error) {
      this.log.error('Failed to send reset SMS', error);
      await logSms('failed', error instanceof Error ? error.message : 'Unknown error');
      throw new InternalServerErrorException('Failed to send reset code. Please try again.');
    }

    await logSms(
      result.success ? 'sent' : 'failed',
      result.success ? null : (result.message ?? null),
    );
    if (!result.success) {
      throw new InternalServerErrorException(
        result.message || 'Failed to send reset code. Please try again.',
      );
    }
    return { message: 'Reset code sent to your phone number.' };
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
    if (!student) throw new NotFoundException('Student not found');

    await this.prisma.students.updateMany({
      where: { id: student.id, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await this.sessions.revokeUsers('student', schoolId, [student.id]);
    await redis.del(codeKey);
  }
}
