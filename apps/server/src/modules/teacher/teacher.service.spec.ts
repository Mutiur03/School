import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { MarksheetCacheService } from '../marksheets/cache/marksheet-cache.service.js';

type Fn = (...args: any[]) => Promise<any>;
const fn = () => jest.fn<Fn>();

const db = {
  teachers: {
    findMany: fn(),
    findFirst: fn(),
    count: fn(),
    createMany: fn(),
    update: fn(),
  },
  head_msg: { findFirst: fn() },
  $transaction: fn(),
  $queryRaw: fn(),
};
const prisma = db as unknown as PrismaClient;
const redis = { del: fn() };
const email = { sendEmailWithAttachment: jest.fn<Fn>().mockResolvedValue(undefined) };
const deleteFromR2IfPresent = fn();
const cache = { invalidateForTeacherProfile: fn(), invalidateForClassSection: fn() };
/** The credentials email is sent after the call returns (head lookup first). */
const flush = () => new Promise((r) => setImmediate(r));

jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma,
  rlsTransaction: (cb: (tx: unknown) => unknown) => cb(prisma),
}));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('@/config/env.js', () => ({
  env: { FROM_EMAIL: 'from@test', LONG_TERM_CACHE_TTL: 60 },
}));
jest.unstable_mockModule('@/config/r2.js', () => ({
  getUploadUrl: async (key: string) => `https://r2.test/${key}`,
}));
jest.unstable_mockModule('@/utils/email.service.js', () => ({ default: email }));
// only needed for DI metadata; the real module pulls in the whole PDF/R2 chain
jest.unstable_mockModule('../marksheets/cache/marksheet-cache.service.js', () => ({
  MarksheetCacheService: class {},
}));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({
  tenantR2Key: (p: string) => `7/${p}`,
  assertTenantR2KeyIfPresent: (k?: string | null) => {
    if (k && !k.startsWith('7/')) throw new Error('foreign key');
  },
  deleteFromR2IfPresent,
}));
const bcrypt = await import('bcrypt');
const { TeacherService } = await import('./teacher.service.js');
const service = new TeacherService(prisma, cache as unknown as MarksheetCacheService);

const form = (over = {}) => ({
  name: 'Rahim',
  email: 'r@x.test',
  phone: '01700000000',
  designation: 'Teacher',
  address: 'Dhaka',
  ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  email.sendEmailWithAttachment.mockResolvedValue(undefined);
  db.teachers.findFirst.mockResolvedValue({ id: 5, name: 'Rahim', image: null, signature: null });
  db.teachers.update.mockImplementation(async ({ data }: any) => ({
    id: 5,
    password: 'h',
    ...data,
  }));
  db.$queryRaw.mockResolvedValue([]);
  db.head_msg.findFirst.mockResolvedValue({
    teacher: { email: 'head@school.test', available: true },
  });
});

describe('reads', () => {
  it('findAll lists the available teachers of the school, without passwords', async () => {
    db.teachers.findMany.mockResolvedValue([{ id: 1, name: 'A', password: 'secret' }]);
    expect(await service.findAll(7)).toEqual([{ id: 1, name: 'A' }]);
    expect(db.teachers.findMany).toHaveBeenCalledWith({
      where: { available: true, school_id: 7 },
    });
  });

  it('findPaginated scopes count and page, clamps limit, and searches 5 columns', async () => {
    db.$transaction.mockResolvedValue([45, [{ id: 1, password: 'x' }]]);
    db.teachers.count.mockReturnValue('count' as any);
    db.teachers.findMany.mockReturnValue('rows' as any);
    const out = await service.findPaginated(7, { page: 2, limit: 500, search: ' ra ' });
    expect(db.teachers.count).toHaveBeenCalledWith({ where: { available: true, school_id: 7 } });
    const args = db.teachers.findMany.mock.calls[0]![0];
    expect(args).toMatchObject({ orderBy: { id: 'asc' }, skip: 200, take: 200 });
    expect(args.where).toMatchObject({ available: true, school_id: 7 });
    expect(args.where.OR).toHaveLength(5);
    expect(out).toEqual({
      data: [{ id: 1 }],
      meta: { total: 45, page: 2, limit: 200, totalPages: 1 },
    });
  });

  it('findPaginated falls back to page 1 / limit 20', async () => {
    db.$transaction.mockResolvedValue([0, []]);
    const out = await service.findPaginated(7, { page: NaN, limit: NaN });
    expect(out.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 0 });
  });
});

describe('create', () => {
  it('rejects duplicate emails in the list and existing emails', async () => {
    await expect(service.create(7, [form(), form({ phone: '01711111111' })])).rejects.toMatchObject(
      { status: 400 },
    );
    await expect(service.create(7, [form(), form({ email: 'R@X.test' })])).rejects.toMatchObject({
      status: 400,
      message: 'Duplicate emails found in the provided list',
    });
    // Another school's teacher counts too: the email is unique across schools.
    db.teachers.findMany.mockResolvedValue([{ email: 'r@x.test', school_id: 9 }]);
    await expect(service.create(7, [form()])).rejects.toMatchObject({
      status: 400,
      message: 'Teachers with following emails already exist: r@x.test',
    });
    expect(db.teachers.findMany).toHaveBeenLastCalledWith({
      where: { email: { in: ['r@x.test'], mode: 'insensitive' } },
      select: { email: true, name: true, available: true, school_id: true },
    });
    expect(db.teachers.createMany).not.toHaveBeenCalled();
  });

  it('hashes a generated password, stamps school_id, returns rows + sheet, emails the head', async () => {
    db.teachers.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 9, email: 'r@x.test', password: 'h' }]);
    const out = await service.create(7, [form()]);

    expect(db.teachers.findMany).toHaveBeenNthCalledWith(1, {
      where: { email: { in: ['r@x.test'], mode: 'insensitive' } },
      select: { email: true, name: true, available: true, school_id: true },
    });
    const { data } = db.teachers.createMany.mock.calls[0]![0];
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ ...form(), school_id: 7 });
    expect(data[0].password).toMatch(/^\$2[aby]\$/); // bcrypt hash, never the plain text
    expect(db.teachers.findMany).toHaveBeenNthCalledWith(2, {
      where: { school_id: 7, email: { in: ['r@x.test'] } },
    });
    expect(out.data).toEqual([{ id: 9, email: 'r@x.test' }]);
    expect(out.inserted_count).toBe(1);
    expect(out.excelBuffer.length).toBeGreaterThan(0);
    // the plain password comes back once, for the app to show; the stored one is the hash
    expect(out.credentials).toEqual([
      expect.objectContaining({
        id: 9,
        name: 'Rahim',
        email: 'r@x.test',
        password: expect.any(String),
      }),
    ]);
    expect(await bcrypt.compare(out.credentials[0]!.password, data[0].password)).toBe(true);
    await flush();
    expect(email.sendEmailWithAttachment).toHaveBeenCalledTimes(1);
    expect(email.sendEmailWithAttachment.mock.calls[0]![0]).toMatchObject({
      to: 'head@school.test',
    });
  });
});

describe('credentials email', () => {
  it('goes to the head set on the head message', async () => {
    expect(await service.headEmail(7)).toBe('head@school.test');
    expect(db.head_msg.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: 7 } }),
    );
  });

  it('falls back to the first Headmaster, then Headmaster (Incharge), of this school', async () => {
    db.head_msg.findFirst.mockResolvedValue({
      teacher: { email: 'gone@x.test', available: false },
    });
    db.teachers.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ email: 'hi@x.test' });
    expect(await service.headEmail(7)).toBe('hi@x.test');
    expect(db.teachers.findFirst.mock.calls.map((c) => c[0].where)).toEqual([
      { school_id: 7, available: true, designation: 'Headmaster' },
      { school_id: 7, available: true, designation: 'Headmaster (Incharge)' },
    ]);
  });

  it('is skipped when the school has no head teacher (never a fixed address)', async () => {
    db.head_msg.findFirst.mockResolvedValue(null);
    db.teachers.findFirst.mockResolvedValue(null);
    db.teachers.findMany.mockResolvedValue([
      { id: 1, name: 'A', email: 'a@x.test', designation: null },
    ]);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await service.rotatePasswords(7, [1]);
    await flush();
    expect(email.sendEmailWithAttachment).not.toHaveBeenCalled();
  });
});

describe('checkEmails', () => {
  it('lists taken emails across schools, naming only teachers of this school', async () => {
    db.teachers.findMany.mockResolvedValue([
      { email: 'a@x.test', name: 'A', available: false, school_id: 7 },
      { email: 'b@x.test', name: 'Other', available: true, school_id: 9 },
    ]);
    expect(await service.checkEmails(7, [' A@x.test', 'b@x.test', 'a@x.test'])).toEqual({
      taken: [
        { email: 'a@x.test', name: 'A', removed: true },
        { email: 'b@x.test', name: '', removed: false },
      ],
    });
    expect(db.teachers.findMany).toHaveBeenCalledWith({
      where: { email: { in: ['a@x.test', 'b@x.test'], mode: 'insensitive' } },
      select: { email: true, name: true, available: true, school_id: true },
    });
  });
});

describe('update / remove', () => {
  it('update checks the teacher in this school, writes scoped, clears the head cache', async () => {
    await service.update(7, 5, form({ name: 'Rahim' }));
    expect(db.teachers.findFirst).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7, available: true },
    });
    expect(db.teachers.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: form(),
    });
    expect(redis.del).toHaveBeenCalledWith('head_msg_cache_7');
    expect(cache.invalidateForTeacherProfile).not.toHaveBeenCalled();
  });

  it('update invalidates marksheets only when the name changed (and survives a cache failure)', async () => {
    cache.invalidateForTeacherProfile.mockRejectedValue(new Error('redis down'));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(service.update(7, 5, form({ name: 'Karim' }))).resolves.toBeDefined();
    expect(cache.invalidateForTeacherProfile).toHaveBeenCalledWith(7, 5);
  });

  it('update and remove are 404 for a teacher outside the school', async () => {
    db.teachers.findFirst.mockResolvedValue(null);
    await expect(service.update(7, 5, form())).rejects.toMatchObject({ status: 404 });
    await expect(service.remove(7, 5)).rejects.toMatchObject({ status: 404 });
    expect(db.teachers.update).not.toHaveBeenCalled();
  });

  it('remove is a soft delete', async () => {
    await service.remove(7, 5);
    expect(db.teachers.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: { available: false },
    });
    expect(redis.del).toHaveBeenCalledWith('head_msg_cache_7');
    expect(cache.invalidateForClassSection).not.toHaveBeenCalled();
  });

  it('remove clears their class teacher posts from this year on, and those marksheets', async () => {
    const year = new Date().getFullYear();
    // Only what the DELETE returned: a post reassigned meanwhile is neither cleared nor reported.
    db.$queryRaw.mockResolvedValue([{ class_name: 10, section: 'A', year }]);
    const out = await service.remove(7, 5);
    const [sql, ...params] = db.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(sql.join('?')).toMatch(
      /DELETE FROM levels\s+WHERE teacher_id = \? AND school_id = \? AND year >= \?/,
    );
    expect(params).toEqual([5, 7, year]);
    expect(cache.invalidateForClassSection).toHaveBeenCalledWith(7, 10, 'A', year);
    expect(out.cleared_classes).toEqual([{ class_name: 10, section: 'A', year }]);
  });
});

describe('photo and signature', () => {
  it('presigns a tenant-prefixed image key and a unique signature key', async () => {
    const img = await service.getPresignedUploadUrl(7, 5, 'image', 'me.png', 'image/png');
    expect(img.key).toMatch(/^7\/teachers\/5-\d+-me\.png$/);
    expect(img.uploadUrl).toBe(`https://r2.test/${img.key}`);
    const sig = await service.getPresignedUploadUrl(7, 5, 'signature', 'me.PNG', 'image/png');
    expect(sig.key).toMatch(/^7\/signatures\/5-\d+-[0-9a-f]{8}\.PNG$/);
  });

  it('saveImage refuses a foreign key, replaces the old object and clears the cache', async () => {
    db.teachers.findFirst.mockResolvedValue({ id: 5, image: '7/teachers/old.png' });
    await expect(service.saveImage(7, 5, '8/teachers/x.png')).rejects.toThrow('foreign key');
    const out = await service.saveImage(7, 5, '7/teachers/new.png');
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/teachers/old.png');
    expect(db.teachers.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: { image: '7/teachers/new.png' },
    });
    expect(out).not.toHaveProperty('password');
    expect(redis.del).toHaveBeenCalledWith('head_msg_cache_7');
  });

  it('saveSignature(null) removes it and invalidates marksheets', async () => {
    db.teachers.findFirst.mockResolvedValue({ id: 5, signature: '7/signatures/old.png' });
    cache.invalidateForTeacherProfile.mockResolvedValue(undefined);
    await service.saveSignature(7, 5, null);
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/signatures/old.png');
    expect(db.teachers.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: { signature: null },
    });
    expect(cache.invalidateForTeacherProfile).toHaveBeenCalledWith(7, 5);
  });
});

describe('passwords', () => {
  it('changePassword checks the current password and stores a hash of the new one', async () => {
    const password = await bcrypt.hash('Old-pass-1', 4);
    db.teachers.findFirst.mockResolvedValue({ id: 5, password });
    await expect(
      service.changePassword(7, 5, { currentPassword: 'wrong', newPassword: 'New-pass-1' }),
    ).rejects.toMatchObject({ status: 400, message: 'Current password is incorrect' });
    await service.changePassword(7, 5, {
      currentPassword: 'Old-pass-1',
      newPassword: 'New-pass-1',
    });
    const call = db.teachers.update.mock.calls[0]![0];
    expect(call.where).toEqual({ id: 5, school_id: 7 });
    expect(await bcrypt.compare('New-pass-1', call.data.password)).toBe(true);
  });

  it('rotatePasswords is scoped to the school and 404s when nobody matches', async () => {
    db.teachers.findMany.mockResolvedValue([]);
    await expect(service.rotatePasswords(7, [1, 2])).rejects.toMatchObject({ status: 404 });
    expect(db.teachers.findMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2] }, available: true, school_id: 7 },
      select: { id: true, name: true, email: true, designation: true },
    });
  });

  it('rotatePasswords updates each teacher in this school and returns the sheet', async () => {
    db.teachers.findMany.mockResolvedValue([
      { id: 1, name: 'A', email: 'a@x.test', designation: null },
      { id: 2, name: 'B', email: 'b@x.test', designation: 'T' },
    ]);
    const { excelBuffer: buf, credentials } = await service.rotatePasswords(7, [1, 2]);
    expect(db.teachers.update.mock.calls.map((c) => c[0].where)).toEqual([
      { id: 1, school_id: 7 },
      { id: 2, school_id: 7 },
    ]);
    expect(buf.length).toBeGreaterThan(0);
    expect(credentials.map((c) => [c.id, c.email])).toEqual([
      [1, 'a@x.test'],
      [2, 'b@x.test'],
    ]);
    const hash = db.teachers.update.mock.calls[0]![0].data.password;
    expect(await bcrypt.compare(credentials[0]!.password, hash)).toBe(true);
    await flush();
    expect(email.sendEmailWithAttachment).toHaveBeenCalledTimes(1);
  });
});
