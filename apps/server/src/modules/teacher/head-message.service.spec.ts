import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { MarksheetCacheService } from '../marksheets/cache/marksheet-cache.service.js';

type Fn = (...args: any[]) => Promise<any>;
const fn = () => jest.fn<Fn>();

const db = {
  head_msg: { findFirst: fn(), update: fn(), create: fn() },
  teachers: { findFirst: fn() },
};
const redis = { get: fn(), set: fn(), del: fn() };
const cache = { invalidateForSchoolSignatureChange: fn() };

jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db }));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('@/config/env.js', () => ({ env: { LONG_TERM_CACHE_TTL: 60 } }));
// only needed for DI metadata; the real module pulls in the whole PDF/R2 chain
jest.unstable_mockModule('../marksheets/cache/marksheet-cache.service.js', () => ({
  MarksheetCacheService: class {},
}));
const { HeadMessageService } = await import('./head-message.service.js');
const service = new HeadMessageService(
  db as unknown as PrismaClient,
  cache as unknown as MarksheetCacheService,
);

beforeEach(() => {
  jest.resetAllMocks();
  db.teachers.findFirst.mockResolvedValue({ id: 3 });
});

describe('find', () => {
  it('serves the cached row', async () => {
    redis.get.mockResolvedValue(JSON.stringify({ id: 1 }));
    expect(await service.find(7)).toEqual({ id: 1 });
    expect(redis.get).toHaveBeenCalledWith('head_msg_cache_7');
    expect(db.head_msg.findFirst).not.toHaveBeenCalled();
  });

  it('reads this school only and caches the answer', async () => {
    redis.get.mockResolvedValue(null);
    db.head_msg.findFirst.mockResolvedValue({ id: 2 });
    expect(await service.find(7)).toEqual({ id: 2 });
    expect(db.head_msg.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7 },
      orderBy: { updated_at: 'desc' },
      include: { teacher: { select: { id: true, name: true, image: true } } },
    });
    expect(redis.set).toHaveBeenCalledWith('head_msg_cache_7', '{"id":2}', 'EX', 60);
  });
});

describe('update', () => {
  it('refuses a teacher of another school', async () => {
    db.teachers.findFirst.mockResolvedValue(null);
    await expect(service.update(7, { teacherId: 3 })).rejects.toMatchObject({ status: 404 });
    expect(db.teachers.findFirst).toHaveBeenCalledWith({
      where: { id: 3, school_id: 7 },
      select: { id: true },
    });
  });

  it('updates the existing row (scoped), clears the cache, refreshes marksheets for a new head', async () => {
    db.head_msg.findFirst.mockResolvedValue({ id: 9 });
    await service.update(7, { teacherId: 3, message: 'Hi', headRole: 'Headmaster' });
    expect(db.head_msg.update).toHaveBeenCalledWith({
      where: { id: 9, school_id: 7 },
      data: { head_id: 3, head_message: 'Hi', head_role: 'Headmaster' },
    });
    expect(redis.del).toHaveBeenCalledWith('head_msg_cache_7');
    expect(cache.invalidateForSchoolSignatureChange).toHaveBeenCalledWith(7);
  });

  it('a message-only edit leaves marksheets alone', async () => {
    db.head_msg.findFirst.mockResolvedValue({ id: 9 });
    await service.update(7, { message: 'Hi' });
    expect(db.head_msg.update).toHaveBeenCalledWith({
      where: { id: 9, school_id: 7 },
      data: { head_message: 'Hi' },
    });
    expect(cache.invalidateForSchoolSignatureChange).not.toHaveBeenCalled();
  });

  it('the first save needs a teacher and stamps school_id', async () => {
    db.head_msg.findFirst.mockResolvedValue(null);
    await expect(service.update(7, { message: 'Hi' })).rejects.toMatchObject({ status: 400 });
    await service.update(7, { teacherId: 3, message: 'Hi' });
    expect(db.head_msg.create).toHaveBeenCalledWith({
      data: { head_id: 3, head_message: 'Hi', head_role: 'Headmaster', school_id: 7 },
    });
  });
});
