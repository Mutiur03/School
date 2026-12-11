import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client.js';
import EmailService from '@/utils/email.service.js';
import { PRISMA } from '../../common/prisma.module.js';

/** Super-admin only: first-run setup and the school admins' accounts. No school context. */
@Injectable()
export class PlatformAuthService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async setupSuperAdmin(email: string, token: string) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const [count, tokenDoc] = await this.prisma.$transaction([
      this.prisma.superAdmin.count(),
      this.prisma.setupToken.findUnique({ where: { tokenHash } }),
    ]);

    if (!tokenDoc || tokenDoc.expiresAt < new Date()) {
      throw new ForbiddenException('Invalid or expired token');
    }
    if (tokenDoc.role === 'super_admin' && count > 0) {
      throw new ForbiddenException('Super admin already exists');
    }

    const randomPassword = crypto.randomBytes(16).toString('hex');
    await this.prisma.superAdmin.create({
      data: { email, password: await bcrypt.hash(randomPassword, 12), role: tokenDoc.role },
    });
    await this.prisma.setupToken.delete({ where: { id: tokenDoc.id } });
    await EmailService.sendSuperAdminSetupEmail(email, randomPassword);

    return { email };
  }

  private async assertSchool(schoolId: number) {
    const school = await this.prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) throw new NotFoundException('School not found');
  }

  async addAdmin(schoolId: number, username: string, password: string) {
    await this.assertSchool(schoolId);
    if (await this.prisma.admin.findUnique({ where: { username } })) {
      throw new ConflictException('Admin username already exists');
    }

    const admin = await this.prisma.admin.create({
      data: {
        username,
        password: await bcrypt.hash(password, 10),
        role: 'admin',
        school_id: schoolId,
      },
    });
    return { id: admin.id, username: admin.username };
  }

  async listAdmins(schoolId: number) {
    await this.assertSchool(schoolId);
    return this.prisma.admin.findMany({
      where: { school_id: schoolId },
      select: { id: true, username: true, role: true },
      orderBy: { username: 'asc' },
    });
  }

  async deleteAdmin(schoolId: number, adminId: number) {
    const admin = await this.prisma.admin.findFirst({
      where: { id: adminId, school_id: schoolId },
      select: { id: true, username: true },
    });
    if (!admin) throw new NotFoundException('Admin not found for this school');

    await this.prisma.admin.delete({ where: { id: admin.id } });
    return admin;
  }
}
