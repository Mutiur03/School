import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const getFileBuffer = jest.fn<Fn>();
const uploadToR2 = jest.fn<Fn>();
const generateAdmissionPDF = jest.fn<Fn>();
jest.unstable_mockModule('@/config/r2.js', () => ({ getFileBuffer, uploadToR2 }));
jest.unstable_mockModule('./admission-form-pdf.js', () => ({ generateAdmissionPDF }));
const { AdmissionFormPdfService } = await import('./admission-form-pdf.service.js');

const update = jest.fn<Fn>();
const svc = new AdmissionFormPdfService({
  admission_form: { update },
} as unknown as PrismaClient);
const KEPT = Buffer.from('kept');
const FRESH = Buffer.from('fresh');
const base = { id: 'u1', school_id: 7 };

beforeEach(() => {
  jest.resetAllMocks();
  generateAdmissionPDF.mockResolvedValue(FRESH);
  getFileBuffer.mockResolvedValue(KEPT);
});

describe('AdmissionFormPdfService.file', () => {
  it('a confirmed form serves its kept copy', async () => {
    const pdf = await svc.file({ ...base, status: 'approved', pdf_path: '7/admission-pdfs/a.pdf' });
    expect(pdf).toBe(KEPT);
    expect(generateAdmissionPDF).not.toHaveBeenCalled();
  });

  it('a confirmed form without a copy (or a lost one) renders and keeps it', async () => {
    getFileBuffer.mockResolvedValue(null);
    const pdf = await svc.file({ ...base, status: 'approved', pdf_path: '7/admission-pdfs/a.pdf' });
    expect(pdf).toEqual(FRESH);
    const key = uploadToR2.mock.calls[0]![0] as string;
    expect(key).toMatch(/^7\/admission-pdfs\/u1-\d+\.pdf$/);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'u1', school_id: 7 },
      data: { pdf_path: key, pdf_generated_at: expect.any(Date) },
    });
  });

  it('now, or an unconfirmed form, renders fresh and keeps nothing', async () => {
    await svc.file({ ...base, status: 'approved', pdf_path: '7/admission-pdfs/a.pdf' }, true);
    await svc.file({ ...base, status: 'pending', pdf_path: null });
    expect(generateAdmissionPDF).toHaveBeenCalledTimes(2);
    expect(getFileBuffer).not.toHaveBeenCalled();
    expect(uploadToR2).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
