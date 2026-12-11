import { BadRequestException } from '@nestjs/common';
import { getRlsContext } from '@/config/rlsContextStore.js';

/** School id of the current request's RLS context (set by `TenantGuard`). Prefer passing `schoolId` explicitly. */
export const requireSchoolId = (): number => {
  const schoolId = getRlsContext()?.schoolId;
  if (!Number.isInteger(schoolId) || (schoolId as number) <= 0) {
    throw new BadRequestException('School context missing');
  }
  return schoolId as number;
};
