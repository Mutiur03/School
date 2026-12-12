import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { SmsLogsService } from '../sms-logs/sms-logs.service.js';
import type { SmsSendsQueryDto } from './dto/sms-sends.dto.js';

export type SmsSendCounts = {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  texts: number;
};

/** Who started a send, as stored on sms_sends. */
export type SmsSender = { role?: string | null; id?: number | null; name?: string | null };

/** Start and end (exclusive) of a Dhaka calendar day, as UTC instants. */
const dhakaDay = (day: string) => {
  const start = new Date(`${day.slice(0, 10)}T00:00:00+06:00`);
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
};

const emptyCounts = (): SmsSendCounts => ({ total: 0, sent: 0, failed: 0, pending: 0, texts: 0 });

/**
 * The Sent list: one row per send (an attendance run for a class, a message to classes, a test),
 * with counts read from its texts in sms_logs, and a retry for the failed texts of one send.
 */
@Injectable()
export class SmsSendsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async findAll(schoolId: number, q: SmsSendsQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: Prisma.sms_sendsWhereInput = {
      school_id: schoolId,
      category:
        q.category && q.category !== 'all' ? q.category : { in: ['attendance', 'bulk', 'test'] },
    };
    if (q.status === 'failed') where.logs = { some: { status: 'failed' } };
    if (q.date) where.created_at = dhakaDay(q.date);

    const [rows, total] = await Promise.all([
      this.prisma.sms_sends.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.sms_sends.count({ where }),
    ]);
    const counts = await this.countsFor(
      schoolId,
      rows.map((r) => r.id),
    );
    return {
      items: rows.map((r) => ({ ...r, counts: counts.get(r.id) ?? emptyCounts() })),
      page,
      limit,
      total,
    };
  }

  async findOne(schoolId: number, id: number) {
    const send = await this.prisma.sms_sends.findFirst({
      where: { id, school_id: schoolId },
      include: {
        logs: {
          orderBy: [{ status: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            phone_number: true,
            message: true,
            status: true,
            error_reason: true,
            retry_count: true,
            sms_count: true,
            updated_at: true,
            student: { select: { id: true, name: true, login_id: true } },
          },
        },
      },
    });
    if (!send) throw new NotFoundException('Send not found');
    const counts = (await this.countsFor(schoolId, [id])).get(id) ?? emptyCounts();
    return {
      ...send,
      counts,
      logs: send.logs.map(({ student, ...log }) => ({
        ...log,
        student: student ? { ...student, login_id: student.login_id.toString() } : null,
      })),
    };
  }

  /** Sends the failed texts of one send again (balance is reserved and refunded as usual). */
  async retryFailed(schoolId: number, id: number) {
    const send = await this.prisma.sms_sends.findFirst({
      where: { id, school_id: schoolId },
      select: { id: true },
    });
    if (!send) throw new NotFoundException('Send not found');
    const failed = await this.prisma.sms_logs.findMany({
      where: { school_id: schoolId, send_id: id, status: 'failed' },
      select: { id: true },
    });
    if (failed.length === 0) return { retried: 0, successful: 0, failed: 0 };
    const res = (await SmsLogsService.retrySms(failed.map((l) => l.id))) as {
      status: number;
      body: { error?: string; stats?: Record<string, number> };
    };
    if (res.status >= 400) throw new BadRequestException(res.body.error ?? 'Retry failed');
    const stats = res.body.stats ?? {};
    return {
      retried: failed.length,
      successful: stats.successful ?? 0,
      failed: stats.failed ?? 0,
      skipped: stats.skipped ?? 0,
    };
  }

  private async countsFor(schoolId: number, ids: number[]) {
    const out = new Map<number, SmsSendCounts>();
    if (ids.length === 0) return out;
    const groups = await this.prisma.sms_logs.groupBy({
      by: ['send_id', 'status'],
      where: { school_id: schoolId, send_id: { in: ids } },
      _count: { _all: true },
      _sum: { sms_count: true },
    });
    for (const g of groups) {
      if (g.send_id == null) continue;
      const c = out.get(g.send_id) ?? emptyCounts();
      const n = g._count._all;
      c.total += n;
      if (g.status === 'sent') {
        c.sent += n;
        c.texts += g._sum.sms_count ?? n;
      } else if (g.status === 'failed') c.failed += n;
      else c.pending += n;
      out.set(g.send_id, c);
    }
    return out;
  }
}
