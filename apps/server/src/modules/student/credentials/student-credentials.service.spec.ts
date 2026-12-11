import { jest } from '@jest/globals';
import * as bcrypt from 'bcrypt';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;
const db = {
  students: { findMany: jest.fn<Fn>(), findFirstOrThrow: jest.fn<Fn>(), update: jest.fn<Fn>() },
  $executeRaw: jest.fn<Fn>(),
};
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(db),
}));
jest.unstable_mockModule('@/config/env.js', () => ({ env: { FROM_EMAIL: 'x@y.z' } }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({
  default: { sendEmailWithAttachment: async () => undefined },
}));
const { StudentCredentialsService } = await import('./student-credentials.service.js');
const service = new StudentCredentialsService(db as unknown as PrismaClient);

afterEach(() => jest.resetAllMocks());

test('rotatePasswords: school scoped, 404 when none match, rollback on count mismatch', async () => {
  db.students.findMany.mockResolvedValue([]);
  await expect(service.rotatePasswords(7, [1])).rejects.toMatchObject({ status: 404 });

  db.students.findMany.mockResolvedValue([
    { id: 1, login_id: 260101n, name: 'A', batch: '2031', religion: 'Islam' },
  ]);
  db.$executeRaw.mockResolvedValue(1);
  const buf = await service.rotatePasswords(7, [1]);
  expect(db.students.findMany.mock.calls[1][0].where).toEqual({ id: { in: [1] }, school_id: 7 });
  expect(buf.length).toBeGreaterThan(0);

  db.$executeRaw.mockResolvedValue(0);
  await expect(service.rotatePasswords(7, [1])).rejects.toThrow(/unexpected number/);
});

test('changePassword: wrong current → 400, no password → 401, ok updates the hash', async () => {
  const hash = await bcrypt.hash('old-password', 4);
  db.students.findFirstOrThrow.mockResolvedValue({ password: hash });
  await expect(service.changePassword(7, 5, 'bad', 'new-password')).rejects.toMatchObject({
    status: 400,
  });
  await service.changePassword(7, 5, 'old-password', 'new-password');
  const arg = db.students.update.mock.calls[0][0];
  expect(arg.where).toEqual({ id: 5, school_id: 7 });
  expect(await bcrypt.compare('new-password', arg.data.password)).toBe(true);
  db.students.findFirstOrThrow.mockResolvedValue({ password: null });
  await expect(service.changePassword(7, 5, 'a', 'b')).rejects.toMatchObject({ status: 401 });
});
