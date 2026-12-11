import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;
const db = { students: { findFirstOrThrow: jest.fn<Fn>(), update: jest.fn<Fn>() } };
const deleteFromR2IfPresent = jest.fn<Fn>();
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {} }));
jest.unstable_mockModule('@/config/env.js', () => ({ env: {} }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({ default: {} }));
jest.unstable_mockModule('@/config/r2.js', () => ({ getUploadUrl: async (k: string) => `u/${k}` }));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({ deleteFromR2IfPresent }));
const { StudentPhotoService } = await import('./student-photo.service.js');
const service = new StudentPhotoService(db as unknown as PrismaClient);

afterEach(() => jest.resetAllMocks());

test('presign key is prefixed with the school id', async () => {
  db.students.findFirstOrThrow.mockResolvedValue({ id: 5 });
  const out = await service.getUploadUrl(7, 5, 'p.jpg', 'image/jpeg');
  expect(out.key).toMatch(/^7\/students\/5-\d+-p\.jpg$/);
  expect(db.students.findFirstOrThrow.mock.calls[0][0].where).toEqual({ id: 5, school_id: 7 });
});

test('save refuses a foreign key, deletes the replaced object, null removes', async () => {
  await expect(service.save(7, 5, '8/students/x.jpg')).rejects.toMatchObject({ status: 403 });
  db.students.findFirstOrThrow.mockResolvedValue({ image: '7/students/old.jpg' });
  db.students.update.mockResolvedValue({ id: 5, password: 'h', login_id: 1n });
  const out = await service.save(7, 5, '7/students/new.jpg');
  expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/students/old.jpg');
  expect(db.students.update).toHaveBeenCalledWith({
    where: { id: 5, school_id: 7 },
    data: { image: '7/students/new.jpg' },
  });
  expect(out).not.toHaveProperty('password');
  await service.save(7, 5, null);
  expect(db.students.update.mock.calls[1][0].data).toEqual({ image: null });
});
