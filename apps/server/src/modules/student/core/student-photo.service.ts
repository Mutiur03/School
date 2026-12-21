import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getUploadUrl } from '@/config/r2.js';
import { assertImageType } from '@/common/upload-types.js';
import { deleteFromR2IfPresent } from '@/utils/r2Key.util.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { sanitizeStudent } from '../student.shared.js';

/** Student photo: presigned upload to R2, save/replace/remove the key. */
@Injectable()
export class StudentPhotoService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async getUploadUrl(schoolId: number, id: number, filename: string, contentType: string) {
    assertImageType(contentType);
    await this.prisma.students.findFirstOrThrow({
      where: { id, school_id: schoolId },
      select: { id: true },
    });
    const key = `${schoolId}/students/${id}-${Date.now()}-${filename}`;
    return { uploadUrl: await getUploadUrl(key, contentType), key };
  }

  /** `key` null removes the photo. The previous object is deleted from R2. */
  async save(schoolId: number, id: number, key: string | null) {
    if (key && !key.startsWith(`${schoolId}/`)) {
      throw new ForbiddenException('Invalid storage key for this school');
    }
    const existing = await this.prisma.students.findFirstOrThrow({
      where: { id, school_id: schoolId },
      select: { image: true },
    });
    if (existing.image && existing.image !== key) await deleteFromR2IfPresent(existing.image);
    const student = await this.prisma.students.update({
      where: { id, school_id: schoolId },
      data: { image: key },
    });
    return sanitizeStudent(student);
  }
}
