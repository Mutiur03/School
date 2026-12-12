import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const redis = { get: jest.fn<Fn>(), set: jest.fn<Fn>(), del: jest.fn<Fn>() };
const deleteFromR2IfPresent = jest.fn<Fn>();
jest.unstable_mockModule('@/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('@/config/env.js', () => ({ env: { SHORT_TERM_CACHE_TTL: 300 } }));
jest.unstable_mockModule('@/config/r2.js', () => ({
  getUploadUrl: async (key: string) => `https://r2/${key}`,
}));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({ deleteFromR2IfPresent }));
const { AdmissionSettingsService } = await import('./admission-settings.service.js');

const db = {
  admission: {
    findUnique: jest.fn<Fn>(),
    findFirst: jest.fn<Fn>(),
    upsert: jest.fn<Fn>(),
    update: jest.fn<Fn>(),
  },
};
const svc = new AdmissionSettingsService(db as unknown as PrismaClient);

beforeEach(() => {
  jest.resetAllMocks();
  redis.get.mockResolvedValue(null);
  db.admission.upsert.mockImplementation(async ({ update }: any) => ({ id: 1, ...update }));
});

describe('AdmissionSettingsService', () => {
  it('find caches per school and serves defaults when no row exists', async () => {
    db.admission.findUnique.mockResolvedValue(null);
    const r = await svc.find(7);
    expect(db.admission.findUnique).toHaveBeenCalledWith({ where: { school_id: 7 } });
    expect(r).toMatchObject({ id: 0, admission_open: false, notice_key: null });
    expect(redis.set).toHaveBeenCalledWith('admission:7', expect.any(String), 'EX', 300);
  });

  it('find returns the cached copy without touching the DB', async () => {
    redis.get.mockResolvedValue(JSON.stringify({ id: 5 }));
    await expect(svc.find(7)).resolves.toEqual({ id: 5 });
    expect(db.admission.findUnique).not.toHaveBeenCalled();
  });

  it('upsert writes only sent fields, scopes by school and clears the cache', async () => {
    await svc.upsert(7, { admission_year: 2026, admission_open: 'true', instruction: 'hi' });
    expect(db.admission.upsert).toHaveBeenCalledWith({
      where: { school_id: 7 },
      update: { admission_year: 2026, admission_open: true, instruction: 'hi' },
      create: { admission_year: 2026, admission_open: true, instruction: 'hi', school_id: 7 },
    });
    expect(redis.del).toHaveBeenCalledWith('admission:7');
  });

  it('upsert stores per-class settings as JSON keyed by class', async () => {
    const class_settings = { '0': { list_type: 'Lottery' }, '6': { user_id: '1001' } };
    await svc.upsert(7, { admission_year: 2026, class_settings } as any);
    expect(db.admission.upsert.mock.calls[0][0].update).toMatchObject({ class_settings });
  });

  it('upsert rejects a notice key from another school', async () => {
    await expect(
      svc.upsert(7, { admission_year: 2026, notice_key: '8/notices/a.pdf' }),
    ).rejects.toThrow('Invalid storage key');
    expect(db.admission.upsert).not.toHaveBeenCalled();
  });

  it('upsert replaces the notice and removes the old object', async () => {
    db.admission.findUnique.mockResolvedValue({ preview_url: '7/notices/old.pdf' });
    const r = await svc.upsert(7, { admission_year: 2026, notice_key: '7/notices/new.pdf' });
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/notices/old.pdf');
    expect(r).toMatchObject({ preview_url: '7/notices/new.pdf', notice_key: '7/notices/new.pdf' });
  });

  it('removeNotice is a 404 without a row, otherwise clears the notice columns by school', async () => {
    db.admission.findFirst.mockResolvedValue(null);
    await expect(svc.removeNotice(7)).rejects.toMatchObject({ status: 404 });
    db.admission.findFirst.mockResolvedValue({ id: 3, preview_url: '7/notices/a.pdf' });
    db.admission.update.mockResolvedValue({ id: 3, preview_url: null });
    await svc.removeNotice(7);
    expect(db.admission.findFirst).toHaveBeenCalledWith({ where: { school_id: 7 } });
    expect(db.admission.update).toHaveBeenCalledWith({
      where: { id: 3, school_id: 7 },
      data: { preview_url: null, download_url: null, public_id: null },
    });
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/notices/a.pdf');
  });

  it('notice upload key lives under the school prefix', async () => {
    const r = await svc.getNoticeUploadUrl(7, { filename: 'n.pdf', filetype: 'application/pdf' });
    expect(r.key).toMatch(/^7\/notices\/admission-notice-\d+\.pdf$/);
  });
});
