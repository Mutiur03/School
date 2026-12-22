import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const list = () => ({ findMany: jest.fn<Fn>(), deleteMany: jest.fn<Fn>(), create: jest.fn<Fn>() });
const db: any = {
  push_devices: list(),
  auth_sessions: list(),
  admin: list(),
  teachers: list(),
  students: list(),
};
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: db,
  rlsTransaction: (fn: (tx: any) => unknown) => fn(db),
}));
const getAccessForSchool = jest.fn<Fn>();
jest.unstable_mockModule('../billing/billing.service.js', () => ({
  BillingService: { getAccessForSchool },
}));
const { getRlsContext } = await import('@/config/rlsContextStore.js');
const { PushService } = await import('./push.service.js');

const send = jest.fn<Fn>();
const push = new PushService(db, { send, enabled: true } as any);
const phone = (id: number, user_role: string, user_id = id) => ({
  id,
  token: `token-${id}`,
  user_role,
  user_id,
  family_id: `family-${id}`,
});

beforeEach(() => {
  jest.resetAllMocks();
  for (const model of Object.values<any>(db)) model.findMany.mockResolvedValue([]);
});

describe('register', () => {
  it('moves the token and the sign-in to this person, across schools', async () => {
    let scope: unknown;
    db.push_devices.deleteMany.mockImplementation(async () => (scope = getRlsContext()));
    await push.register(
      { schoolId: 7, role: 'student', userId: 3, familyId: 'fam' },
      { token: 'tok', off: ['notices'] },
    );
    expect(scope).toMatchObject({ isSuperAdmin: true });
    expect(db.push_devices.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ token: 'tok' }, { family_id: 'fam' }] },
    });
    expect(db.push_devices.create).toHaveBeenCalledWith({
      data: {
        token: 'tok',
        off_kinds: ['notices'],
        user_role: 'student',
        user_id: 3,
        family_id: 'fam',
        school_id: 7,
      },
    });
  });
});

describe('devices', () => {
  it('leaves out phones that signed out and people without an account', async () => {
    db.push_devices.findMany.mockResolvedValue([
      phone(1, 'teacher'),
      phone(2, 'teacher'), // signed out
      phone(3, 'teacher'), // no longer at the school
      phone(4, 'student'),
    ]);
    db.auth_sessions.findMany.mockResolvedValue([
      { family_id: 'family-1' },
      { family_id: 'family-3' },
      { family_id: 'family-4' },
    ]);
    db.teachers.findMany.mockResolvedValue([{ id: 1 }]);
    db.students.findMany.mockResolvedValue([{ id: 4 }]);

    const devices = await push.devices(7, ['teacher', 'student'], 'notices');

    expect(devices.map((d) => d.id)).toEqual([1, 4]);
    expect(db.push_devices.findMany.mock.calls[0][0].where).toEqual({
      school_id: 7,
      user_role: { in: ['teacher', 'student'] },
      NOT: { off_kinds: { has: 'notices' } },
    });
    expect(db.auth_sessions.findMany.mock.calls[0][0].where).toMatchObject({
      school_id: 7,
      replaced_by: null,
    });
    expect(db.teachers.findMany.mock.calls[0][0].where).toEqual({
      school_id: 7,
      id: { in: [1, 3] },
      available: true,
    });
  });
});

describe('send', () => {
  it('sends to every phone and forgets the ones without the app', async () => {
    const phones = Array.from({ length: 45 }, (_, i) => phone(i + 1, 'student'));
    send.mockImplementation(async (token: string) =>
      token === 'token-5' ? 'gone' : token === 'token-6' ? 'failed' : 'sent',
    );
    const message = { title: 'T', body: 'B', url: '/x', tag: 't' };
    expect(await push.send(7, phones, message)).toBe(43);
    expect(send).toHaveBeenCalledTimes(45);
    expect(db.push_devices.deleteMany).toHaveBeenCalledWith({
      where: { school_id: 7, id: { in: [5] } },
    });
  });
});

describe('schoolIsOpen', () => {
  it('is closed when the subscription is locked or unknown', async () => {
    getAccessForSchool.mockResolvedValueOnce({ is_locked: false });
    expect(await push.schoolIsOpen(7)).toBe(true);
    getAccessForSchool.mockResolvedValueOnce({ is_locked: true });
    expect(await push.schoolIsOpen(7)).toBe(false);
    getAccessForSchool.mockRejectedValueOnce(new Error('none'));
    expect(await push.schoolIsOpen(7)).toBe(false);
  });
});
