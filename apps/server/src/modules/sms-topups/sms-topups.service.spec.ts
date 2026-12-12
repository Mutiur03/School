import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { SmsTopupsService } from './sms-topups.service.js';

type Fn = (...args: any[]) => Promise<any>;

const topups = {
  findFirst: jest.fn<Fn>(),
  findUnique: jest.fn<Fn>(),
  findMany: jest.fn<Fn>(),
  create: jest.fn<Fn>(),
  updateMany: jest.fn<Fn>(),
};
const settings = { findUnique: jest.fn<Fn>(), update: jest.fn<Fn>() };
const service = new SmsTopupsService({
  sms_topup_requests: topups,
  sms_settings: settings,
} as unknown as PrismaClient);

afterEach(() => jest.resetAllMocks());

const pending = { id: 11, school_id: 3, amount: 2000, status: 'pending' };

describe('SmsTopupsService.create', () => {
  it('refuses a school on its own provider account', async () => {
    settings.findUnique.mockResolvedValue({ api_key: 'enc' });
    await expect(service.create(3, { amount: 500 })).rejects.toBeInstanceOf(BadRequestException);
    expect(topups.create).not.toHaveBeenCalled();
  });

  it('refuses a second open request', async () => {
    settings.findUnique.mockResolvedValue({ api_key: null });
    topups.findFirst.mockResolvedValue({ id: 1 });
    await expect(service.create(3, { amount: 500 })).rejects.toBeInstanceOf(ConflictException);
    expect(topups.findFirst).toHaveBeenCalledWith({
      where: { school_id: 3, status: 'pending' },
      select: { id: true },
    });
  });

  it('records the request for this school and who asked', async () => {
    settings.findUnique.mockResolvedValue(null);
    topups.findFirst.mockResolvedValue(null);
    topups.create.mockResolvedValue({ id: 12 });
    await service.create(3, { amount: 500, note: '  exams  ' }, { id: 4, name: 'office' });
    expect(topups.create).toHaveBeenCalledWith({
      data: {
        school_id: 3,
        amount: 500,
        note: 'exams',
        requested_by_id: 4,
        requested_by_name: 'office',
      },
    });
  });

  it('lists only this school', async () => {
    topups.findMany.mockResolvedValue([]);
    await service.findAll(3);
    expect(topups.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: 3 } }),
    );
  });
});

describe('SmsTopupsService.decide', () => {
  it('404s an unknown request', async () => {
    topups.findUnique.mockResolvedValue(null);
    await expect(service.decide(11, 1, { status: 'approved' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('409s a request that was already answered', async () => {
    topups.findUnique.mockResolvedValue({ ...pending, status: 'declined' });
    await expect(service.decide(11, 1, { status: 'approved' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('approving adds the amount to that school balance', async () => {
    topups.findUnique.mockResolvedValueOnce(pending).mockResolvedValueOnce({
      ...pending,
      status: 'approved',
    });
    settings.findUnique.mockResolvedValue({ id: 30, api_key: null });
    topups.updateMany.mockResolvedValue({ count: 1 });
    const res = await service.decide(11, 1, { status: 'approved', note: 'paid' });
    expect(topups.updateMany).toHaveBeenCalledWith({
      where: { id: 11, status: 'pending' },
      data: expect.objectContaining({
        status: 'approved',
        decided_by_id: 1,
        decision_note: 'paid',
      }),
    });
    expect(settings.findUnique).toHaveBeenCalledWith({
      where: { school_id: 3 },
      select: { id: true, api_key: true },
    });
    expect(settings.update).toHaveBeenCalledWith({
      where: { id: 30 },
      data: { sms_balance: { increment: 2000 } },
    });
    expect(res).toMatchObject({ status: 'approved' });
  });

  it('declining leaves the balance alone', async () => {
    topups.findUnique.mockResolvedValue(pending);
    topups.updateMany.mockResolvedValue({ count: 1 });
    await service.decide(11, 1, { status: 'declined' });
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('a lost race answers 409 and adds nothing', async () => {
    topups.findUnique.mockResolvedValue(pending);
    settings.findUnique.mockResolvedValue({ id: 30, api_key: null });
    topups.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decide(11, 1, { status: 'approved' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('refuses to approve for a school on its own provider account', async () => {
    topups.findUnique.mockResolvedValue(pending);
    settings.findUnique.mockResolvedValue({ id: 30, api_key: 'enc' });
    await expect(service.decide(11, 1, { status: 'approved' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(topups.updateMany).not.toHaveBeenCalled();
  });

  it('puts the request back to pending when the balance update fails', async () => {
    topups.findUnique.mockResolvedValue(pending);
    settings.findUnique.mockResolvedValue({ id: 30, api_key: null });
    topups.updateMany.mockResolvedValue({ count: 1 });
    settings.update.mockRejectedValue(new Error('db down'));
    await expect(service.decide(11, 1, { status: 'approved' })).rejects.toThrow('db down');
    expect(topups.updateMany).toHaveBeenLastCalledWith({
      where: { id: 11 },
      data: { status: 'pending', decided_by_id: null, decision_note: null, decided_at: null },
    });
  });
});
