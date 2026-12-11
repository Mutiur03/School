/**
 * Refresh-token sessions (table auth_sessions): one row per issued refresh token.
 *
 * - Login starts a family. Each refresh marks the presented row as replaced and issues a new
 *   row in the same family (rotation).
 * - Presenting a row that was already replaced is reuse: someone holds an old token. Inside a
 *   short grace window (two tabs or a retried request racing the same refresh) the caller gets
 *   another token in the same family; after it the whole family is revoked (rows deleted).
 * - Every query runs in an explicit RLS context for the token's school (or super-admin context
 *   for super_admin tokens, after the host check), so a token can only touch its own tenant's
 *   rows.
 */
import type { PrismaClient } from '@/generated/prisma/client.js';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import { REFRESH_TOKEN_TTL_MS, newTokenId, type AuthClient } from './auth-tokens.js';
import type { ClientInfo } from './client-info.js';

export const REUSE_GRACE_MS = 30_000;
/** Expired rows are kept this long so the new-device check still remembers the device. */
export const EXPIRED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface SessionOwner {
  role: string;
  userId: number;
  /** null only for super_admin. */
  schoolId: number | null;
}

export type RotateResult =
  | { status: 'rotated'; familyId: string; jti: string; deviceId: string | null }
  | { status: 'invalid' }
  | { status: 'reused' };

type Db = Pick<PrismaClient, 'auth_sessions'>;

export class AuthSessionStore {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private scoped<T>(owner: SessionOwner, fn: () => Promise<T>): Promise<T> {
    const isSuperAdmin = owner.role === 'super_admin';
    // `async/await` inside: Prisma promises are lazy and must start inside the ALS context.
    return runWithRlsContext(
      { schoolId: isSuperAdmin ? undefined : (owner.schoolId ?? undefined), isSuperAdmin },
      async () => await fn(),
    );
  }

  /** New session row. Pass familyId to continue a family (rotation), omit to start one. */
  async create(
    owner: SessionOwner,
    client: AuthClient,
    info: ClientInfo,
    familyId?: string,
    jti: string = newTokenId(),
  ) {
    const family = familyId ?? newTokenId();
    const now = this.now();
    await this.scoped(owner, () =>
      this.db.auth_sessions.create({
        data: {
          jti,
          family_id: family,
          user_role: owner.role,
          user_id: owner.userId,
          school_id: owner.role === 'super_admin' ? null : owner.schoolId,
          client,
          expires_at: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
          user_agent: info.userAgent,
          ip: info.ip,
          location: info.location,
          device: info.device ?? undefined,
          device_id: info.deviceId,
          last_used_at: now,
        },
      }),
    );
    return { jti, familyId: family };
  }

  /**
   * Consume `jti` and reserve `nextJti` as its replacement. The caller then creates the
   * `nextJti` row with the returned familyId.
   */
  rotate(owner: SessionOwner, client: AuthClient, jti: string, nextJti: string) {
    return this.scoped<RotateResult>(owner, async () => {
      const row = await this.db.auth_sessions.findUnique({ where: { jti } });
      const now = this.now();
      if (
        !row ||
        row.user_role !== owner.role ||
        row.user_id !== owner.userId ||
        (row.school_id ?? null) !== (owner.role === 'super_admin' ? null : owner.schoolId) ||
        row.client !== client ||
        row.expires_at <= now
      ) {
        return { status: 'invalid' };
      }

      if (!row.replaced_by) {
        const claimed = await this.db.auth_sessions.updateMany({
          where: { jti, replaced_by: null },
          data: { replaced_by: nextJti, rotated_at: now },
        });
        if (claimed.count === 1)
          return {
            status: 'rotated',
            familyId: row.family_id,
            jti: nextJti,
            deviceId: row.device_id,
          };
      }

      // Already rotated (here or by a concurrent request).
      const current = row.replaced_by
        ? row
        : await this.db.auth_sessions.findUnique({ where: { jti } });
      const rotatedAt = current?.rotated_at?.getTime() ?? 0;
      if (current && now.getTime() - rotatedAt <= REUSE_GRACE_MS) {
        return {
          status: 'rotated',
          familyId: row.family_id,
          jti: nextJti,
          deviceId: row.device_id,
        };
      }
      await this.revokeFamily(owner, row.family_id);
      return { status: 'reused' };
    });
  }

  revokeFamily(owner: SessionOwner, familyId: string) {
    return this.scoped(owner, () =>
      this.db.auth_sessions.deleteMany({ where: { family_id: familyId } }),
    );
  }

  /** Logout: revoke the family the presented token belongs to (if we know it). */
  async revokeByJti(owner: SessionOwner, jti: string) {
    const row = await this.scoped(owner, () =>
      this.db.auth_sessions.findUnique({ where: { jti } }),
    );
    if (row && row.user_role === owner.role && row.user_id === owner.userId) {
      await this.revokeFamily(owner, row.family_id);
    }
  }

  private ownerWhere(owner: SessionOwner) {
    return {
      user_role: owner.role,
      user_id: owner.userId,
      school_id: owner.role === 'super_admin' ? null : owner.schoolId,
    };
  }

  /** One row per family: the live (unrotated, unexpired) tip, newest activity first. */
  async list(owner: SessionOwner) {
    const rows = await this.scoped(owner, () =>
      this.db.auth_sessions.findMany({
        where: {
          ...this.ownerWhere(owner),
          replaced_by: null,
          expires_at: { gt: this.now() },
        },
        orderBy: { last_used_at: 'desc' },
      }),
    );
    // Two rotations inside the reuse grace window leave two tips in one family.
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.family_id) && !!seen.add(r.family_id));
  }

  /** Revoke (delete) one of the owner's families. Returns how many rows went (0 = not found). */
  async revokeOne(owner: SessionOwner, familyId: string) {
    const { count } = await this.scoped(owner, () =>
      this.db.auth_sessions.deleteMany({
        where: { ...this.ownerWhere(owner), family_id: familyId },
      }),
    );
    return count;
  }

  /** Sign these users out everywhere (password changed or reset). Same role and tenant. */
  revokeUsers(role: string, schoolId: number | null, userIds: number[]) {
    const owner = { role, userId: 0, schoolId };
    return this.scoped(owner, () =>
      this.db.auth_sessions.deleteMany({
        where: { user_role: role, school_id: schoolId, user_id: { in: userIds } },
      }),
    );
  }

  revokeOthers(owner: SessionOwner, currentFamilyId: string) {
    return this.scoped(owner, () =>
      this.db.auth_sessions.deleteMany({
        where: { ...this.ownerWhere(owner), family_id: { not: currentFamilyId } },
      }),
    );
  }

  /** Bump last_used_at on the live row of the family. */
  touch(owner: SessionOwner, familyId: string) {
    const now = this.now();
    return this.scoped(owner, () =>
      this.db.auth_sessions.updateMany({
        where: {
          ...this.ownerWhere(owner),
          family_id: familyId,
          replaced_by: null,
          expires_at: { gt: now },
        },
        data: { last_used_at: now },
      }),
    );
  }

  /**
   * Housekeeping across all tenants: drop rows already rotated away (past the reuse grace window,
   * nothing can present them anymore) and rows expired more than `EXPIRED_KEEP_MS` ago. Live tips
   * and recently expired ones stay: they feed the session list and the new-device check.
   */
  purge() {
    const now = this.now().getTime();
    return runWithRlsContext({ isSuperAdmin: true }, async () =>
      this.db.auth_sessions.deleteMany({
        where: {
          OR: [
            { replaced_by: { not: null }, rotated_at: { lt: new Date(now - REUSE_GRACE_MS) } },
            { expires_at: { lt: new Date(now - EXPIRED_KEEP_MS) } },
          ],
        },
      }),
    );
  }

  /** Earlier sessions of the owner (other families): any at all, and any from `deviceId`. */
  async deviceHistory(owner: SessionOwner, exceptFamilyId: string, deviceId: string) {
    const where = { ...this.ownerWhere(owner), family_id: { not: exceptFamilyId } };
    const [any, same] = await this.scoped(owner, () =>
      Promise.all([
        this.db.auth_sessions.count({ where }),
        this.db.auth_sessions.count({ where: { ...where, device_id: deviceId } }),
      ]),
    );
    return { any: any > 0, same: same > 0 };
  }
}
