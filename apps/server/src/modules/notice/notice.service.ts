import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateNoticeData, NoticeTextsData, UpdateNoticeData } from '@school/shared-schemas';
import { NOTICE_CONTENT_ISSUE } from '@school/shared-schemas';
import { prisma } from '@/config/prisma.js';
import { redis } from '@/config/redis.js';
import {
  assertTenantR2Key,
  deleteFromR2IfPresent,
  fileDocFields,
  presignTenantUpload,
  swapR2Key,
} from '@/utils/r2Key.util.js';
import { BULK_RULE_ERRORS, SmsLogsService } from '../sms-logs/sms-logs.service.js';

const noticesKey = (schoolId?: number) => `notices:${schoolId ?? 'none'}`;

/** Who is reading the list: nobody (the website), or a signed-in admin, teacher or student. */
export type NoticeViewer = { role: string; id: number } | null | undefined;

type Audience = {
  is_public: boolean;
  for_teachers: boolean;
  for_classes: number[];
  created_at: Date | string;
};

/**
 * Admins see every notice, scheduled ones too. Everyone else sees only published ones (publish
 * time reached): public notices, plus app-only ones meant for them (teachers, or their class).
 */
export function canSee(
  notice: Audience,
  viewer: NoticeViewer,
  studentClass: number | null,
  now = new Date(),
): boolean {
  if (viewer?.role === 'admin') return true;
  if (new Date(notice.created_at).getTime() > now.getTime()) return false;
  if (notice.is_public) return true;
  if (viewer?.role === 'teacher') return notice.for_teachers;
  if (viewer?.role === 'student' && studentClass != null) {
    return (notice.for_classes ?? []).includes(studentClass);
  }
  return false;
}

@Injectable()
export class NoticeService {
  /** Whole school list, cached; filtered per reader after the cache. */
  private async allNotices(schoolId?: number) {
    const key = noticesKey(schoolId);
    const cached = await redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as Audience[];
    const notices = await prisma.notices.findMany({
      where: { school_id: schoolId },
      orderBy: { created_at: 'desc' },
    });
    redis.set(key, JSON.stringify(notices), 'EX', 120).catch(() => {});
    return notices;
  }

  /** A student's class: their latest enrollment. */
  private async studentClass(viewer: NoticeViewer, schoolId?: number) {
    if (viewer?.role !== 'student') return null;
    const enrollment = await prisma.student_enrollments.findFirst({
      where: { student_id: viewer.id, school_id: schoolId },
      orderBy: [{ year: 'desc' }, { class: 'desc' }],
      select: { class: true },
    });
    return enrollment?.class ?? null;
  }

  async getNotices(limit?: number, schoolId?: number, viewer?: NoticeViewer) {
    const [notices, studentClass] = await Promise.all([
      this.allNotices(schoolId),
      this.studentClass(viewer, schoolId),
    ]);
    const now = new Date();
    const visible = notices.filter((n) => canSee(n, viewer, studentClass, now));
    return limit ? visible.slice(0, limit) : visible;
  }

  getPresignedUploadUrl(filename: string, contentType: string) {
    return presignTenantUpload('notices', filename, contentType);
  }

  async createNotice(data: CreateNoticeData, schoolId?: number) {
    if (data.key) assertTenantR2Key(data.key);
    const isPublic = data.is_public ?? true;
    const notice = await prisma.notices.create({
      data: {
        title: data.title,
        body: data.body ?? null,
        ...(data.key ? fileDocFields(data.key) : {}),
        is_public: isPublic,
        // A public notice already reaches everyone; the app audience only matters without it.
        for_teachers: isPublic ? false : (data.for_teachers ?? false),
        for_classes: isPublic ? [] : (data.for_classes ?? []),
        ...(schoolId ? { school_id: schoolId } : {}),
        ...(data.created_at && { created_at: new Date(data.created_at) }),
      },
    });

    await redis.del(noticesKey(schoolId)).catch(() => {});
    return notice;
  }

  async updateNotice(id: number, data: UpdateNoticeData, schoolId?: number) {
    const existing = await prisma.notices.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
    });
    if (!existing) throw new NotFoundException('Notice not found');

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.body !== undefined) updateData.body = data.body;

    const hasBody = data.body !== undefined ? !!data.body : !!existing.body;
    const hasFile = data.key !== undefined ? data.key !== null : !!existing.public_id;
    if (!hasBody && !hasFile) throw new BadRequestException(NOTICE_CONTENT_ISSUE);

    if (data.key) {
      await swapR2Key(existing.public_id, data.key);
      Object.assign(updateData, fileDocFields(data.key));
    } else if (data.key === null) {
      Object.assign(updateData, { file: null, download_url: null, public_id: null });
    }

    if (data.created_at) updateData.created_at = new Date(data.created_at);

    const isPublic = data.is_public ?? existing.is_public;
    const forTeachers = data.for_teachers ?? existing.for_teachers;
    const forClasses = data.for_classes ?? existing.for_classes;
    if (!isPublic && !forTeachers && forClasses.length === 0) {
      throw new BadRequestException('Pick teachers or at least one class for an app-only notice');
    }
    if (
      data.is_public !== undefined ||
      data.for_teachers !== undefined ||
      data.for_classes !== undefined
    ) {
      updateData.is_public = isPublic;
      updateData.for_teachers = isPublic ? false : forTeachers;
      updateData.for_classes = isPublic ? [] : forClasses;
    }

    const updated = await prisma.notices.update({
      where: { id, school_id: existing.school_id },
      data: updateData,
    });
    // PDF removed: delete the object once the row no longer points at it.
    if (data.key === null) await deleteFromR2IfPresent(existing.public_id);

    await redis.del(noticesKey(schoolId)).catch(() => {});
    return updated;
  }

  async deleteNotice(id: number, schoolId?: number) {
    const existing = await prisma.notices.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
    });
    if (!existing) throw new NotFoundException('Notice not found');

    await prisma.notices.delete({ where: { id, school_id: existing.school_id } });
    await redis.del(noticesKey(schoolId)).catch(() => {});
    await deleteFromR2IfPresent(existing.public_id);
  }

  /** Who got texted about a notice (every send so far), with the student, class and outcome. */
  async textRecipients(id: number, schoolId?: number) {
    const existing = await prisma.notices.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
      select: { id: true, school_id: true },
    });
    if (!existing) throw new NotFoundException('Notice not found');

    const logs = await prisma.sms_logs.findMany({
      where: { notice_id: id, school_id: existing.school_id },
      orderBy: { id: 'asc' },
      take: 5000,
      select: {
        id: true,
        phone_number: true,
        status: true,
        error_reason: true,
        created_at: true,
        student: {
          select: {
            id: true,
            name: true,
            enrollments: {
              orderBy: { year: 'desc' },
              take: 1,
              select: { class: true, section: true, roll: true },
            },
          },
        },
      },
    });
    return logs.map(({ student, ...log }) => ({
      ...log,
      student: student && {
        id: student.id,
        name: student.name,
        class: student.enrollments[0]?.class ?? null,
        section: student.enrollments[0]?.section ?? null,
        roll: student.enrollments[0]?.roll ?? null,
      },
    }));
  }

  /**
   * Text the guardians of the picked classes (and sections) about a published notice, then keep
   * how it went on the notice. Same send, credit check and logs as SMS bulk messages.
   */
  async textGuardians(id: number, data: NoticeTextsData, schoolId?: number) {
    const existing = await prisma.notices.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
    });
    if (!existing) throw new NotFoundException('Notice not found');
    if (existing.created_at.getTime() > Date.now()) {
      throw new BadRequestException('Texts can only go out about a published notice.');
    }

    // One send per notice at a time: a double tap or a retry after a timeout must not text every
    // guardian twice (and spend the credits twice).
    const lock = `notice-texts:${existing.school_id}:${id}`;
    if ((await redis.set(lock, '1', 'EX', 300, 'NX')) !== 'OK') {
      throw new ConflictException('Texts for this notice are already going out.');
    }

    let result: { successCount: number; failedCount: number };
    try {
      const sent = await SmsLogsService.sendBulkSmsByClass(
        data.classes,
        data.message,
        data.sections,
        id,
      );
      // A send the provider rejected outright comes back as all failed, no successCount.
      result = {
        successCount: 'successCount' in sent ? Number(sent.successCount) : 0,
        failedCount: sent.failedCount,
      };
    } catch (error) {
      if (error instanceof Error && BULK_RULE_ERRORS.includes(error.message)) {
        throw new BadRequestException(error.message);
      }
      throw error;
    } finally {
      await redis.del(lock).catch(() => {});
    }

    const notice = await prisma.notices.update({
      where: { id, school_id: existing.school_id },
      data: {
        sms_classes: data.classes,
        // `class:section`, e.g. "7:A"; the app reads them back as pairs.
        sms_sections: (data.sections ?? []).map((s) => `${s.class}:${s.section}`),
        sms_sent: result.successCount,
        sms_failed: result.failedCount,
        sms_sent_at: new Date(),
      },
    });
    await redis.del(noticesKey(schoolId)).catch(() => {});
    return { notice, successCount: result.successCount, failedCount: result.failedCount };
  }
}
