import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

const SmsLogsService = { retrySms: jest.fn<Fn>() };
// ESM: mock the static collaborator before importing the service.
jest.unstable_mockModule('../sms-logs/sms-logs.service.js', () => ({ SmsLogsService }));
const { SmsSendsService } = await import('./sms-sends.service.js');

const sends = { findMany: jest.fn<Fn>(), count: jest.fn<Fn>(), findFirst: jest.fn<Fn>() };
const logs = { groupBy: jest.fn<Fn>(), findMany: jest.fn<Fn>() };
const service = new SmsSendsService({
  sms_sends: sends,
  sms_logs: logs,
} as unknown as PrismaClient);

afterEach(() => jest.resetAllMocks());

describe('SmsSendsService.findAll', () => {
  it('lists this school only, newest first, with counts from the texts', async () => {
    sends.findMany.mockResolvedValue([{ id: 7, title: 'Attendance, class 7 A' }, { id: 8 }]);
    sends.count.mockResolvedValue(2);
    logs.groupBy.mockResolvedValue([
      { send_id: 7, status: 'sent', _count: { _all: 30 }, _sum: { sms_count: 32 } },
      { send_id: 7, status: 'failed', _count: { _all: 2 }, _sum: { sms_count: 2 } },
      { send_id: 7, status: 'pending', _count: { _all: 1 }, _sum: { sms_count: 1 } },
    ]);

    const res = await service.findAll(3, {});

    expect(sends.findMany).toHaveBeenCalledWith({
      where: { school_id: 3, category: { in: ['attendance', 'bulk', 'test'] } },
      orderBy: { created_at: 'desc' },
      skip: 0,
      take: 20,
    });
    expect(logs.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: 3, send_id: { in: [7, 8] } } }),
    );
    expect(res.items[0].counts).toEqual({ total: 33, sent: 30, failed: 2, pending: 1, texts: 32 });
    expect(res.items[1].counts).toEqual({ total: 0, sent: 0, failed: 0, pending: 0, texts: 0 });
    expect(res).toMatchObject({ page: 1, limit: 20, total: 2 });
  });

  it('filters by kind, failed texts and one Dhaka day, and pages', async () => {
    sends.findMany.mockResolvedValue([]);
    sends.count.mockResolvedValue(0);

    await service.findAll(3, {
      category: 'bulk',
      status: 'failed',
      date: '2026-12-12',
      page: 2,
      limit: 10,
    });

    expect(sends.findMany).toHaveBeenCalledWith({
      where: {
        school_id: 3,
        category: 'bulk',
        logs: { some: { status: 'failed' } },
        created_at: {
          gte: new Date('2026-12-11T18:00:00.000Z'),
          lt: new Date('2026-12-12T18:00:00.000Z'),
        },
      },
      orderBy: { created_at: 'desc' },
      skip: 10,
      take: 10,
    });
    expect(logs.groupBy).not.toHaveBeenCalled();
  });
});

describe('SmsSendsService.findOne', () => {
  it('404s for a send of another school', async () => {
    sends.findFirst.mockResolvedValue(null);
    await expect(service.findOne(3, 9)).rejects.toBeInstanceOf(NotFoundException);
    expect(sends.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9, school_id: 3 } }),
    );
  });

  it('returns the texts with the student login id as text', async () => {
    sends.findFirst.mockResolvedValue({
      id: 9,
      logs: [{ id: 1, status: 'failed', student: { id: 2, name: 'Kid', login_id: BigInt(1002) } }],
    });
    logs.groupBy.mockResolvedValue([
      { send_id: 9, status: 'failed', _count: { _all: 1 }, _sum: { sms_count: 1 } },
    ]);
    const res = await service.findOne(3, 9);
    expect(res.logs[0].student).toEqual({ id: 2, name: 'Kid', login_id: '1002' });
    expect(res.counts.failed).toBe(1);
  });
});

describe('SmsSendsService.retryFailed', () => {
  it('404s for a send of another school', async () => {
    sends.findFirst.mockResolvedValue(null);
    await expect(service.retryFailed(3, 9)).rejects.toBeInstanceOf(NotFoundException);
    expect(SmsLogsService.retrySms).not.toHaveBeenCalled();
  });

  it('does nothing when no text failed', async () => {
    sends.findFirst.mockResolvedValue({ id: 9 });
    logs.findMany.mockResolvedValue([]);
    await expect(service.retryFailed(3, 9)).resolves.toEqual({
      retried: 0,
      successful: 0,
      failed: 0,
    });
    expect(SmsLogsService.retrySms).not.toHaveBeenCalled();
  });

  it('retries only the failed texts of this send in this school', async () => {
    sends.findFirst.mockResolvedValue({ id: 9 });
    logs.findMany.mockResolvedValue([{ id: 4 }, { id: 5 }]);
    SmsLogsService.retrySms.mockResolvedValue({
      status: 200,
      body: { stats: { total: 2, successful: 1, failed: 1, skipped: 0 } },
    });
    await expect(service.retryFailed(3, 9)).resolves.toEqual({
      retried: 2,
      successful: 1,
      failed: 1,
      skipped: 0,
    });
    expect(logs.findMany).toHaveBeenCalledWith({
      where: { school_id: 3, send_id: 9, status: 'failed' },
      select: { id: true },
    });
    expect(SmsLogsService.retrySms).toHaveBeenCalledWith([4, 5]);
  });

  it('turns a refused retry into a 400', async () => {
    sends.findFirst.mockResolvedValue({ id: 9 });
    logs.findMany.mockResolvedValue([{ id: 4 }]);
    SmsLogsService.retrySms.mockResolvedValue({ status: 400, body: { error: 'Invalid' } });
    await expect(service.retryFailed(3, 9)).rejects.toBeInstanceOf(BadRequestException);
  });
});
