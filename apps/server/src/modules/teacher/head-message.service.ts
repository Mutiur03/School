import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { UpdateHeadMessageData } from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';
import { MarksheetCacheService } from '../marksheets/cache/marksheet-cache.service.js';

@Injectable()
export class HeadMessageService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly marksheetCache: MarksheetCacheService,
  ) {}

  /** The school's head message with the head teacher's name and photo, or null. */
  find(schoolId: number) {
    return this.prisma.head_msg.findFirst({
      where: { school_id: schoolId },
      orderBy: { updated_at: 'desc' },
      include: { teacher: { select: { id: true, name: true, image: true } } },
    });
  }

  /** Sets any of head teacher / message / role; the first save needs `teacherId`. */
  async update(schoolId: number, dto: UpdateHeadMessageData) {
    if (dto.teacherId) {
      // FK checks bypass RLS, so a teacher of another school must be refused explicitly.
      const teacher = await this.prisma.teachers.findFirst({
        where: { id: dto.teacherId, school_id: schoolId },
        select: { id: true },
      });
      if (!teacher) throw new NotFoundException('Teacher not found');
    }

    const data = {
      ...(dto.teacherId && { head_id: dto.teacherId }),
      ...(dto.message !== undefined && { head_message: dto.message }),
      ...(dto.headRole !== undefined && { head_role: dto.headRole ?? undefined }),
    };

    const existing = await this.prisma.head_msg.findFirst({
      where: { school_id: schoolId },
      orderBy: { updated_at: 'desc' },
    });
    if (existing) {
      await this.prisma.head_msg.update({ where: { id: existing.id, school_id: schoolId }, data });
    } else {
      if (!dto.teacherId) {
        throw new BadRequestException('teacherId is required to create head message');
      }
      await this.prisma.head_msg.create({
        data: {
          head_id: dto.teacherId,
          head_message: dto.message ?? null,
          head_role: dto.headRole ?? 'Headmaster',
          school_id: schoolId,
        },
      });
    }

    // the head's name/role is printed on marksheets
    if (dto.teacherId != null || dto.headRole !== undefined) {
      try {
        await this.marksheetCache.invalidateForSchoolSignatureChange(schoolId);
      } catch (err) {
        console.warn(
          'Marksheet invalidation failed after head message change:',
          err instanceof Error ? err.message : err,
        );
      }
    }
  }
}
