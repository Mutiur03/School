import { ForbiddenException } from '@nestjs/common';
import { deleteFromR2 } from '@/config/r2.js';

/** R2 key under the tenant prefix `{schoolId}/...` (explicit id: services never read the request context). */
export const tenantKey = (schoolId: number, relativePath: string) =>
  `${schoolId}/${relativePath.replace(/^\/+/, '')}`;

/** Reject client-supplied object keys outside this school's prefix. */
export function assertTenantKey(schoolId: number, key: unknown): asserts key is string {
  if (typeof key !== 'string' || !key.startsWith(`${schoolId}/`)) {
    throw new ForbiddenException('Invalid storage key for this school');
  }
}

/** Row-backed keys may predate prefixes or be gone already; a failed delete must not block the DB write. */
export async function deleteKeyIfPresent(key: string | null | undefined) {
  if (!key) return;
  try {
    await deleteFromR2(key);
  } catch {
    // ponytail: missing object or transient R2 failure must not roll back DB writes
  }
}
