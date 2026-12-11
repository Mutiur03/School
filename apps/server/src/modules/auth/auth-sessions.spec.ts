import { jest } from '@jest/globals';
import {
  AuthSessionStore,
  EXPIRED_KEEP_MS,
  REUSE_GRACE_MS,
  type SessionOwner,
} from './auth-sessions.js';
import type { ClientInfo } from './client-info.js';

const info: ClientInfo = {
  userAgent: 'UA',
  ip: '1.2.3.4',
  location: 'Dhaka, Bangladesh',
  device: { browser: 'Chrome', os: 'Windows' },
  deviceId: 'device-aaaaaaaaaaaaaaaa',
};

// In-memory stand-in for prisma.auth_sessions: no DB (runs in CI).
type Row = {
  jti: string;
  family_id: string;
  user_role: string;
  user_id: number;
  school_id: number | null;
  client: string;
  device_id: string | null;
  expires_at: Date;
  rotated_at: Date | null;
  replaced_by: string | null;
};

function fakeDb() {
  const rows = new Map<string, Row>();
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => (row as any)[k] === v);
  const db = {
    auth_sessions: {
      create: async ({ data }: any) => {
        const row = { rotated_at: null, replaced_by: null, ...data } as Row;
        rows.set(row.jti, row);
        return row;
      },
      findUnique: async ({ where }: any) => rows.get(where.jti) ?? null,
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of rows.values()) {
          if (matches(row, where)) {
            Object.assign(row, data);
            count++;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }: any) => {
        let count = 0;
        for (const [jti, row] of rows) {
          if (matches(row, where)) {
            rows.delete(jti);
            count++;
          }
        }
        return { count };
      },
    },
  };
  return { db: db as any, rows };
}

const owner: SessionOwner = { role: 'admin', userId: 1, schoolId: 10 };

describe('AuthSessionStore', () => {
  let clock: number;
  let store: AuthSessionStore;
  let rows: Map<string, Row>;

  beforeEach(() => {
    clock = Date.parse('2026-10-18T10:00:00Z');
    const fake = fakeDb();
    rows = fake.rows;
    store = new AuthSessionStore(fake.db, () => new Date(clock));
  });

  it('create starts a family with school scope and 7 day expiry', async () => {
    const s = await store.create(owner, 'native', info);
    const row = rows.get(s.jti)!;
    expect(row).toMatchObject({ family_id: s.familyId, school_id: 10, client: 'native' });
    expect(row.expires_at.getTime() - clock).toBe(7 * 24 * 3600 * 1000);
  });

  it('create stores the client info and last_used_at', async () => {
    const s = await store.create(owner, 'web', info);
    expect(rows.get(s.jti)).toMatchObject({
      user_agent: 'UA',
      ip: '1.2.3.4',
      location: 'Dhaka, Bangladesh',
      device: { browser: 'Chrome', os: 'Windows' },
      device_id: info.deviceId,
      last_used_at: new Date(clock),
    });
  });

  it('super_admin sessions have no school', async () => {
    const s = await store.create({ role: 'super_admin', userId: 1, schoolId: 99 }, 'web', info);
    expect(rows.get(s.jti)!.school_id).toBeNull();
  });

  it('rotates: old row replaced, same family', async () => {
    const s = await store.create(owner, 'native', info);
    const r = await store.rotate(owner, 'native', s.jti, 'next-1');
    expect(r).toEqual({
      status: 'rotated',
      familyId: s.familyId,
      jti: 'next-1',
      deviceId: info.deviceId,
    });
    expect(rows.get(s.jti)).toMatchObject({ replaced_by: 'next-1' });
  });

  it('reuse after the grace window revokes the whole family', async () => {
    const s = await store.create(owner, 'native', info);
    await store.rotate(owner, 'native', s.jti, 'next-1');
    await store.create(owner, 'native', info, s.familyId, 'next-1');
    clock += REUSE_GRACE_MS + 1;
    expect(await store.rotate(owner, 'native', s.jti, 'next-2')).toEqual({ status: 'reused' });
    expect(rows.has('next-1')).toBe(false);
    // The legitimate newer token is dead too.
    expect(await store.rotate(owner, 'native', 'next-1', 'next-3')).toEqual({ status: 'invalid' });
  });

  it('reuse inside the grace window (multi-tab race) gets a sibling token', async () => {
    const s = await store.create(owner, 'web', info);
    await store.rotate(owner, 'web', s.jti, 'next-1');
    clock += 1000;
    expect(await store.rotate(owner, 'web', s.jti, 'next-2')).toMatchObject({
      status: 'rotated',
      familyId: s.familyId,
    });
  });

  it.each([
    ['another user', { ...owner, userId: 2 }, 'native'],
    ['another school', { ...owner, schoolId: 11 }, 'native'],
    ['another role', { ...owner, role: 'teacher' }, 'native'],
    ['another client kind', owner, 'web'],
  ] as const)('rejects a row owned by %s', async (_n, who, client) => {
    const s = await store.create(owner, 'native', info);
    expect(await store.rotate(who, client, s.jti, 'x')).toEqual({ status: 'invalid' });
  });

  it('rejects unknown, revoked and expired rows', async () => {
    expect(await store.rotate(owner, 'native', 'nope', 'x')).toEqual({ status: 'invalid' });
    const a = await store.create(owner, 'native', info);
    await store.revokeFamily(owner, a.familyId);
    expect(await store.rotate(owner, 'native', a.jti, 'x')).toEqual({ status: 'invalid' });
    const b = await store.create(owner, 'native', info);
    clock += 8 * 24 * 3600 * 1000;
    expect(await store.rotate(owner, 'native', b.jti, 'x')).toEqual({ status: 'invalid' });
  });

  it('revokeByJti (logout) deletes the family only for the owner', async () => {
    const s = await store.create(owner, 'native', info);
    await store.revokeByJti({ ...owner, userId: 2 }, s.jti);
    expect(rows.has(s.jti)).toBe(true);
    await store.revokeByJti(owner, s.jti);
    expect(rows.has(s.jti)).toBe(false);
  });
});

describe('AuthSessionStore list / revoke / touch (exact Prisma args)', () => {
  const now = new Date('2026-10-18T10:00:00Z');
  const base = { user_role: 'admin', user_id: 1, school_id: 10 };
  const auth_sessions = {
    findMany: jest.fn<(a: any) => Promise<any[]>>(),
    updateMany: jest.fn<(a: any) => Promise<{ count: number }>>(),
    deleteMany: jest.fn<(a: any) => Promise<{ count: number }>>(),
    count: jest.fn<(a: any) => Promise<number>>(),
  };
  const store = new AuthSessionStore({ auth_sessions } as any, () => now);

  afterEach(() => jest.resetAllMocks());

  it('list: live tips of the owner, newest first, one per family', async () => {
    auth_sessions.findMany.mockResolvedValue([
      { family_id: 'f1', last_used_at: 3 },
      { family_id: 'f1', last_used_at: 2 },
      { family_id: 'f2', last_used_at: 1 },
    ]);
    const rows = await store.list(owner);
    expect(auth_sessions.findMany).toHaveBeenCalledWith({
      where: { ...base, replaced_by: null, expires_at: { gt: now } },
      orderBy: { last_used_at: 'desc' },
    });
    expect(rows.map((r) => [r.family_id, r.last_used_at])).toEqual([
      ['f1', 3],
      ['f2', 1],
    ]);
  });

  it('list: super_admin is matched on a null school', async () => {
    auth_sessions.findMany.mockResolvedValue([]);
    await store.list({ role: 'super_admin', userId: 4, schoolId: 99 });
    expect(auth_sessions.findMany.mock.calls[0][0].where).toMatchObject({
      user_role: 'super_admin',
      user_id: 4,
      school_id: null,
    });
  });

  it('revokeOne: scoped to the owner, returns the count', async () => {
    auth_sessions.deleteMany.mockResolvedValue({ count: 2 });
    expect(await store.revokeOne(owner, 'f1')).toBe(2);
    expect(auth_sessions.deleteMany).toHaveBeenCalledWith({
      where: { ...base, family_id: 'f1' },
    });
  });

  it('revokeOthers: every family but the current one', async () => {
    auth_sessions.deleteMany.mockResolvedValue({ count: 1 });
    await store.revokeOthers(owner, 'cur');
    expect(auth_sessions.deleteMany).toHaveBeenCalledWith({
      where: { ...base, family_id: { not: 'cur' } },
    });
  });

  it('purge: deletes rotated rows past the grace window and long-expired rows, all tenants', async () => {
    auth_sessions.deleteMany.mockResolvedValue({ count: 3 });
    await store.purge();
    expect(auth_sessions.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            replaced_by: { not: null },
            rotated_at: { lt: new Date(now.getTime() - REUSE_GRACE_MS) },
          },
          { expires_at: { lt: new Date(now.getTime() - EXPIRED_KEEP_MS) } },
        ],
      },
    });
  });

  it('revokeUsers: deletes every session of the given users in that tenant', async () => {
    auth_sessions.deleteMany.mockResolvedValue({ count: 2 });
    await store.revokeUsers('student', 3, [5, 6]);
    expect(auth_sessions.deleteMany).toHaveBeenCalledWith({
      where: { user_role: 'student', school_id: 3, user_id: { in: [5, 6] } },
    });
  });

  it('touch: bumps last_used_at on the live row of the family', async () => {
    auth_sessions.updateMany.mockResolvedValue({ count: 1 });
    await store.touch(owner, 'f1');
    expect(auth_sessions.updateMany).toHaveBeenCalledWith({
      where: {
        ...base,
        family_id: 'f1',
        replaced_by: null,
        expires_at: { gt: now },
      },
      data: { last_used_at: now },
    });
  });

  it('deviceHistory: counts other families, and those from the same device', async () => {
    auth_sessions.count.mockResolvedValueOnce(3).mockResolvedValueOnce(0);
    expect(await store.deviceHistory(owner, 'cur', 'dev')).toEqual({ any: true, same: false });
    const where = { ...base, family_id: { not: 'cur' } };
    expect(auth_sessions.count).toHaveBeenNthCalledWith(1, { where });
    expect(auth_sessions.count).toHaveBeenNthCalledWith(2, {
      where: { ...where, device_id: 'dev' },
    });
  });
});
