import { ForbiddenException } from '@nestjs/common';

/** Client-supplied R2 keys must live under the caller's `{schoolId}/` prefix. */
export const assertSchoolKey = (schoolId: number, key: string | null | undefined) => {
  if (key && !key.startsWith(`${schoolId}/`)) {
    throw new ForbiddenException('Invalid storage key for this school');
  }
};

/** `{schoolId}/<path>` object key. */
export const schoolKey = (schoolId: number, path: string) =>
  `${schoolId}/${path.replace(/^\/+/, '')}`;
