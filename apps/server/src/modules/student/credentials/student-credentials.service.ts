import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import generatePassword from '@/utils/pwgenerator.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { emailCredentials, xlsxBuffer } from '../student.shared.js';

/** Student passwords: admin bulk rotation and the student's own change. */
@Injectable()
export class StudentCredentialsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** New random passwords for these students; returns the `.xlsx` of the new logins. */
  async rotatePasswords(schoolId: number, studentIds: number[]) {
    const students = await this.prisma.students.findMany({
      where: { id: { in: studentIds }, school_id: schoolId },
      select: { id: true, login_id: true, name: true, batch: true, religion: true },
    });
    if (students.length === 0) throw new NotFoundException('No matching students found');

    const rotated = await Promise.all(
      students.map(async (student) => {
        const password = generatePassword();
        return { ...student, password, hash: await bcrypt.hash(password, 10) };
      }),
    );

    // One UPDATE for all rows inside rlsTransaction: per-row updates under a bare
    // prisma.$transaction commit individually and time out on large selections, leaving changed
    // passwords with no credentials file. A count mismatch throws inside, so it rolls back.
    const ids = rotated.map((s) => s.id);
    const hashes = rotated.map((s) => s.hash);
    await rlsTransaction(async (tx) => {
      const updated = await tx.$executeRaw`
        UPDATE students AS s
        SET password = v.password
        FROM unnest(${ids}::int[], ${hashes}::text[]) AS v(id, password)
        WHERE s.id = v.id AND s.school_id = ${schoolId}
      `;
      if (updated !== rotated.length) {
        throw new Error('Password rotation updated an unexpected number of students');
      }
    });

    const excelBuffer = xlsxBuffer(
      rotated.map((s) => ({
        'Login ID': s.login_id.toString(),
        Name: s.name,
        Batch: s.batch,
        Religion: s.religion,
        'New Password': s.password,
      })),
      'Rotated Passwords',
    );
    void emailCredentials(
      'Student Passwords Rotated - New Credentials',
      `Hello Headmaster,\n\nPlease find attached the new login credentials for the ${rotated.length} students whose passwords were just rotated.\n\nBest regards,\nSchool Management System`,
      'rotated_passwords.xlsx',
      excelBuffer,
    );
    return excelBuffer;
  }

  async changePassword(
    schoolId: number,
    studentId: number,
    currentPassword: string,
    newPassword: string,
  ) {
    const student = await this.prisma.students.findFirstOrThrow({
      where: { id: studentId, school_id: schoolId },
      select: { password: true },
    });
    if (!student.password) throw new UnauthorizedException('No password set for this student');
    if (!(await bcrypt.compare(currentPassword, student.password))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.prisma.students.update({
      where: { id: studentId, school_id: schoolId },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
  }
}
