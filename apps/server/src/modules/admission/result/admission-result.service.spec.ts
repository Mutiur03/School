import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const deleteFromR2IfPresent = jest.fn<Fn>();
const createMultipartUpload = jest.fn<Fn>();
jest.unstable_mockModule('@/config/r2.js', () => ({
  getUploadUrl: async (key: string) => `https://r2/${key}`,
  createMultipartUpload,
  getMultipartPartUrl: async () => 'https://r2/part',
  completeMultipartUpload: async () => undefined,
}));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({ deleteFromR2IfPresent }));
const { AdmissionResultService } = await import('./admission-result.service.js');

const db = {
  admission_result: {
    findMany: jest.fn<Fn>(),
    findFirst: jest.fn<Fn>(),
    create: jest.fn<Fn>(),
    update: jest.fn<Fn>(),
    delete: jest.fn<Fn>(),
  },
};
const svc = new AdmissionResultService(db as unknown as PrismaClient);

beforeEach(() => jest.resetAllMocks());

describe('AdmissionResultService', () => {
  it('findAll scopes by school and applies filters', async () => {
    await svc.findAll(7, { class_name: '6', admission_year: '2026' });
    expect(db.admission_result.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, class_name: '6', admission_year: 2026 },
      orderBy: [{ admission_year: 'desc' }, { class_name: 'asc' }],
    });
  });

  it('findOne is a 404 outside the school', async () => {
    db.admission_result.findFirst.mockResolvedValue(null);
    await expect(svc.findOne(7, 1)).rejects.toMatchObject({ status: 404 });
    expect(db.admission_result.findFirst).toHaveBeenCalledWith({ where: { id: 1, school_id: 7 } });
  });

  it('create refuses a duplicate class + year (409)', async () => {
    db.admission_result.findFirst.mockResolvedValue({ id: 1 });
    await expect(svc.create(7, { class_name: '6', admission_year: 2026 })).rejects.toMatchObject({
      status: 409,
    });
    expect(db.admission_result.create).not.toHaveBeenCalled();
  });

  it('create rejects keys of another school and stamps school_id', async () => {
    db.admission_result.findFirst.mockResolvedValue(null);
    await expect(
      svc.create(7, { class_name: '6', admission_year: 2026, merit_list: '8/a.pdf' }),
    ).rejects.toMatchObject({ status: 403 });
    await svc.create(7, { class_name: '6', admission_year: 2026, merit_list: '7/a.pdf' });
    expect(db.admission_result.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        school_id: 7,
        merit_list: '7/a.pdf',
        merit_list_public_id: 'r2',
        waiting_list_1: null,
        waiting_list_1_public_id: null,
      }),
    });
  });

  it('update swaps a list file, deleting the replaced object, with school in the where', async () => {
    db.admission_result.findFirst.mockResolvedValue({ id: 2, merit_list: '7/old.pdf' });
    await svc.update(7, 2, { merit_list: '7/new.pdf', waiting_list_1: null });
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith('7/old.pdf');
    expect(db.admission_result.update).toHaveBeenCalledWith({
      where: { id: 2, school_id: 7 },
      data: {
        merit_list: '7/new.pdf',
        merit_list_public_id: 'r2',
        waiting_list_1: null,
        waiting_list_1_public_id: null,
      },
    });
  });

  it('remove deletes the three objects and the row', async () => {
    db.admission_result.findFirst.mockResolvedValue({
      id: 2,
      merit_list: '7/a.pdf',
      waiting_list_1: null,
      waiting_list_2: '7/c.pdf',
    });
    await svc.remove(7, 2);
    expect(deleteFromR2IfPresent).toHaveBeenCalledTimes(3);
    expect(db.admission_result.delete).toHaveBeenCalledWith({ where: { id: 2, school_id: 7 } });
  });

  it('upload urls: simple under 50 MB, multipart above, keys under the school prefix', async () => {
    createMultipartUpload.mockResolvedValue('up-1');
    const out = await svc.createUploadUrls(7, {
      className: '6',
      admissionYear: 2026,
      files: [
        { filename: 'a.pdf', contentType: 'application/pdf', fileSize: 10, type: 'merit_list' },
        {
          filename: 'b.pdf',
          contentType: 'application/pdf',
          fileSize: 60 * 1024 * 1024,
          type: 'waiting_list_1',
        },
      ],
    });
    expect(out[0]).toMatchObject({ success: true, mode: 'simple' });
    expect(out[1]).toMatchObject({ success: true, mode: 'multipart', uploadId: 'up-1' });
    for (const o of out) {
      expect((o as { key: string }).key).toMatch(/^7\/admission-results\/2026\/class-6\//);
    }
  });

  it('multipart sign/complete reject keys outside the school', async () => {
    await expect(
      svc.createPartUrl(7, { key: '8/x.pdf', uploadId: 'u', partNumber: 1 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc.completeMultipart(7, {
        key: '8/x.pdf',
        uploadId: 'u',
        parts: [{ ETag: 'e', PartNumber: 1 }],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc.completeMultipart(7, {
        key: '7/x.pdf',
        uploadId: 'u',
        parts: [{ ETag: 'e', PartNumber: 1 }],
      }),
    ).resolves.toEqual({ key: '7/x.pdf' });
  });
});
