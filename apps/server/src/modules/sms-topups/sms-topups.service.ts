import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { isSelfHosted } from '@/utils/sms.service.js';
import { PRISMA } from '../../common/prisma.module.js';
import type { SmsSender } from '../sms-sends/sms-sends.service.js';
import type { CreateSmsTopupDto, DecideSmsTopupDto } from './dto/sms-topups.dto.js';

const SELF_HOSTED =
  'This school uses its own SMS provider account. Top up with the provider instead.';

/**
 * Requests for more texts. A school admin asks; a super admin approves (the amount is added to
 * the school's shared-account balance) or declines. One open request per school at a time.
 */
@Injectable()
export class SmsTopupsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async create(schoolId: number, dto: CreateSmsTopupDto, sender?: SmsSender) {
    const settings = await this.prisma.sms_settings.findUnique({
      where: { school_id: schoolId },
      select: { api_key: true },
    });
    if (settings && isSelfHosted(settings)) throw new BadRequestException(SELF_HOSTED);
    const open = await this.prisma.sms_topup_requests.findFirst({
      where: { school_id: schoolId, status: 'pending' },
      select: { id: true },
    });
    if (open) throw new ConflictException('A request for more texts is already waiting.');
    return this.prisma.sms_topup_requests.create({
      data: {
        school_id: schoolId,
        amount: dto.amount,
        note: dto.note?.trim() || null,
        requested_by_id: sender?.id ?? null,
        requested_by_name: sender?.name ?? null,
      },
    });
  }

  findAll(schoolId: number) {
    return this.prisma.sms_topup_requests.findMany({
      where: { school_id: schoolId },
      orderBy: { created_at: 'desc' },
      take: 20,
    });
  }

  /** Super admin: requests across schools, with each school's current balance. */
  async findAllPlatform(status = 'pending') {
    const rows = await this.prisma.sms_topup_requests.findMany({
      where: status === 'all' ? {} : { status },
      orderBy: { created_at: status === 'pending' ? 'asc' : 'desc' },
      take: 100,
      include: {
        school: {
          select: {
            id: true,
            name: true,
            logo: true,
            sms_settings: { select: { sms_balance: true, api_key: true } },
          },
        },
      },
    });
    return rows.map(({ school, ...r }) => ({
      ...r,
      school: {
        id: school.id,
        name: school.name,
        logo: school.logo,
        sms_balance: school.sms_settings?.sms_balance ?? 0,
        self_hosted: school.sms_settings ? isSelfHosted(school.sms_settings) : false,
      },
    }));
  }

  /**
   * Super admin: approve (adds the amount to the balance) or decline. Only a pending request can
   * be decided; deciding it twice answers 409.
   */
  async decide(id: number, superAdminId: number | null, dto: DecideSmsTopupDto) {
    const req = await this.prisma.sms_topup_requests.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'pending') throw new ConflictException('This request was already answered.');

    let settings: { id: number; api_key: string | null } | null = null;
    if (dto.status === 'approved') {
      settings = await this.prisma.sms_settings.findUnique({
        where: { school_id: req.school_id },
        select: { id: true, api_key: true },
      });
      if (!settings) throw new BadRequestException('This school has no SMS settings yet.');
      if (isSelfHosted(settings)) throw new BadRequestException(SELF_HOSTED);
    }

    // Guard on status so two super admins answering at once cannot both apply.
    const claimed = await this.prisma.sms_topup_requests.updateMany({
      where: { id, status: 'pending' },
      data: {
        status: dto.status,
        decided_by_id: superAdminId,
        decision_note: dto.note?.trim() || null,
        decided_at: new Date(),
      },
    });
    if (claimed.count === 0) throw new ConflictException('This request was already answered.');

    if (settings) {
      try {
        await this.prisma.sms_settings.update({
          where: { id: settings.id },
          data: { sms_balance: { increment: req.amount } },
        });
      } catch (error) {
        await this.prisma.sms_topup_requests.updateMany({
          where: { id },
          data: { status: 'pending', decided_by_id: null, decision_note: null, decided_at: null },
        });
        throw error;
      }
    }
    return this.prisma.sms_topup_requests.findUnique({ where: { id } });
  }
}
