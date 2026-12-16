import { BadRequestException, NotFoundException } from '@nestjs/common';
import { prisma } from '@/config/prisma.js';
import { getRlsContext } from '@/config/rlsContextStore.js';
import { DEFAULT_SMS_TEMPLATES } from '@/constants/smsTemplates.js';
import { getProviderAdapter } from '@/utils/sms-providers/index.js';
import { encryptSecret, decryptSecret, maskSecret } from '@/utils/crypto.js';
import { SMSService, isSelfHosted } from '@/utils/sms.service.js';
import { sanitizeCredentialUpdate } from './sms-credentials.sanitize.js';
import { bnTemplates } from './sms-templates.js';
import { senderColumns } from '../sms-sends/sms-sender.js';
import type { SmsSender } from '../sms-sends/sms-sends.service.js';

/** Fields a school admin may change; mirrors dto/sms-settings.dto.ts UpdateSmsSettingsDto. */
export const TENANT_EDITABLE_SMS_FIELDS = [
  'is_active',
  'send_to_present',
  'send_to_absent',
  'send_to_run_awayed',
  'present_template',
  'absent_template',
  'run_awayed_template',
  'language',
  'present_template_bn',
  'absent_template_bn',
  'run_awayed_template_bn',
] as const;

/**
 * Everything a tenant (school admin) may see in an sms_settings response. Credentials and provider
 * config (api_key, api_url, sender_id, service_type) never leave the server on tenant routes; the
 * super-admin credentials endpoint returns a masked key instead.
 */
export const TENANT_VISIBLE_SMS_FIELDS = [
  'id',
  'school_id',
  ...TENANT_EDITABLE_SMS_FIELDS,
  'sms_balance',
  'updated_at',
] as const;

export type TenantSmsSettings = Pick<
  Awaited<ReturnType<typeof SmsSettingsService.getSettings>>,
  (typeof TENANT_VISIBLE_SMS_FIELDS)[number]
>;

/**
 * Allow-list serializer for tenant responses (unknown/new columns stay hidden by default). Empty
 * Bangla templates come back as the built-in Bangla default, so the editor always has text.
 */
export const toTenantSmsSettings = (row: Record<string, unknown>): TenantSmsSettings => {
  const out = Object.fromEntries(TENANT_VISIBLE_SMS_FIELDS.map((k) => [k, row[k]])) as Record<
    string,
    unknown
  >;
  return {
    ...out,
    language: out.language ?? 'en',
    ...bnTemplates(row as Parameters<typeof bnTemplates>[0]),
  } as TenantSmsSettings;
};

export class SmsSettingsService {
  private static requireSchoolId(): number {
    const { schoolId } = getRlsContext() ?? {};
    if (!Number.isInteger(schoolId)) {
      throw new BadRequestException('School context missing');
    }
    return schoolId as number;
  }

  static async getSettings() {
    const schoolId = this.requireSchoolId();
    let settings = await prisma.sms_settings.findUnique({
      where: { school_id: schoolId },
    });
    if (!settings) {
      settings = await prisma.sms_settings.create({
        data: {
          ...DEFAULT_SMS_TEMPLATES,
          school_id: schoolId,
        },
      });
    }
    return settings;
  }

  /** Current tenant's name for the {school_name} SMS placeholder. */
  static async getSchoolName() {
    const school = await prisma.school.findUnique({
      where: { id: this.requireSchoolId() },
      select: { name: true },
    });
    return school?.name ?? '';
  }

  static async updateSettings(data: any) {
    if (!data || typeof data !== 'object') data = {};
    const settings = await this.getSettings();

    // Extract requiredPlaceholders from data if present
    const { requiredPlaceholders, ...updateData } = data;

    // Validate templates if they are being updated
    if (updateData.present_template) {
      this.validateTemplate(
        updateData.present_template,
        'Present Notification',
        requiredPlaceholders,
      );
    }
    if (updateData.absent_template) {
      this.validateTemplate(
        updateData.absent_template,
        'Absent Notification',
        requiredPlaceholders,
      );
    }
    if (updateData.run_awayed_template) {
      this.validateTemplate(
        updateData.run_awayed_template,
        'Run Awayed Notification',
        requiredPlaceholders,
      );
    }
    for (const [key, name] of [
      ['present_template_bn', 'Bangla Present Notification'],
      ['absent_template_bn', 'Bangla Absent Notification'],
      ['run_awayed_template_bn', 'Bangla Run Awayed Notification'],
    ] as const) {
      if (updateData[key]) this.validateTemplate(updateData[key], name, requiredPlaceholders);
    }

    // Only the tenant-editable fields (same set as UpdateSmsSettingsDto); anything else is
    // dropped. Credentials/provider/balance are set via the super_admin-only
    // /api/platform/schools/:id/sms-credentials endpoint (see updateCredentialsForSchool).
    const safeData = Object.fromEntries(
      TENANT_EDITABLE_SMS_FIELDS.filter((k) => updateData[k] !== undefined).map((k) => [
        k,
        updateData[k],
      ]),
    );

    return await prisma.sms_settings.update({
      where: { id: settings.id },
      data: safeData,
    });
  }

  /**
   * Super-admin only: get/set a specific school's SMS credentials & provider,
   * addressed directly by school_id (no tenant/RLS context required).
   * The API key is stored encrypted and is never returned in plaintext here —
   * only a masked preview, so it round-trips through the UI safely.
   */
  static async getCredentialsForSchool(schoolId: number) {
    let settings = await prisma.sms_settings.findUnique({ where: { school_id: schoolId } });
    if (!settings) {
      settings = await prisma.sms_settings.create({
        data: { ...DEFAULT_SMS_TEMPLATES, school_id: schoolId },
      });
    }
    const balanceResult = await SMSService.getBalanceForSettings(settings);
    return {
      api_key_masked: settings.api_key ? maskSecret(decryptSecret(settings.api_key)) : null,
      api_url: settings.api_url,
      sender_id: settings.sender_id,
      service_type: settings.service_type,
      estimated_sms: balanceResult.data?.estimatedSms ?? null,
      balance_message: balanceResult.message,
    };
  }

  static async updateCredentialsForSchool(
    schoolId: number,
    raw: Record<string, unknown> | null | undefined,
  ) {
    const data = sanitizeCredentialUpdate(raw);

    if (data.service_type) {
      getProviderAdapter(data.service_type); // throws if unrecognized
    }

    const existing = await prisma.sms_settings.findUnique({ where: { school_id: schoolId } });
    if (!existing) {
      await prisma.sms_settings.create({ data: { ...DEFAULT_SMS_TEMPLATES, school_id: schoolId } });
    }

    // api_key omitted/undefined: leave the stored key unchanged (the UI never sees the
    // plaintext to send back). api_key === null: explicitly clear it (switch to shared
    // account). A non-empty string: set a new key (self-host with this key).
    const { api_key, ...rest } = data;
    let updateData: Record<string, unknown> = { ...rest };
    if (api_key === null) {
      updateData = { ...rest, api_key: null };
    } else if (api_key) {
      updateData = { ...rest, api_key: encryptSecret(api_key) };
    }

    await prisma.sms_settings.update({
      where: { school_id: schoolId },
      data: updateData,
    });
    return this.getCredentialsForSchool(schoolId);
  }

  /**
   * Sends a test SMS and records it as its own send in the Sent list (sms_sends + one sms_logs
   * row, category 'test', no student).
   */
  static async sendTestSms(phoneNumber: string, message: string, sender?: SmsSender) {
    const result = await SMSService.sendTestSMS(phoneNumber, message);
    await prisma.sms_sends
      .create({
        data: {
          category: 'test',
          title: 'Test text',
          message,
          ...senderColumns(sender),
          logs: {
            create: {
              category: 'test',
              phone_number: phoneNumber,
              message,
              status: result.success ? 'sent' : 'failed',
              error_reason: result.success ? null : result.message,
              sms_count: SMSService.calculateSMSCount(message).count,
            },
          },
        },
      })
      .catch((e) => console.error('Failed to write sms_logs entry:', e));
    return result;
  }

  /**
   * Super-admin only: system-wide SMS overview — the shared account's live balance,
   * plus every school's mode (self-hosted vs shared) and estimated SMS remaining.
   */
  static async getOverview() {
    const [systemBalance, schools] = await Promise.all([
      SMSService.getSystemBalance(),
      prisma.school.findMany({
        select: {
          id: true,
          name: true,
          logo: true,
          sms_settings: {
            select: {
              api_key: true,
              api_url: true,
              service_type: true,
              sender_id: true,
              sms_balance: true,
              is_active: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const schoolRows = await Promise.all(
      schools.map(async (school) => {
        const settings = school.sms_settings;
        if (!settings) {
          return {
            school_id: school.id,
            school_name: school.name,
            logo: school.logo,
            configured: false,
            self_hosted: false,
            is_active: false,
            service_type: null,
            sender_id: null,
            estimated_sms: null,
            balance_message: 'No SMS settings yet',
          };
        }
        const balance = await SMSService.getBalanceForSettings(settings);
        return {
          school_id: school.id,
          school_name: school.name,
          logo: school.logo,
          configured: true,
          self_hosted: isSelfHosted(settings),
          is_active: settings.is_active,
          service_type: settings.service_type,
          sender_id: settings.sender_id,
          estimated_sms: balance.data?.estimatedSms ?? null,
          balance_message: balance.message,
        };
      }),
    );

    return {
      system: {
        estimated_sms: systemBalance.data?.estimatedSms ?? null,
        message: systemBalance.message,
      },
      schools: schoolRows,
    };
  }

  private static validateTemplate(template: string, name: string, requiredPlaceholders?: string[]) {
    // Always require {student_name}
    const coreRequired = ['{student_name}'];
    const electiveRequired = requiredPlaceholders || [];

    // Combine and deduplicate
    const allRequired = Array.from(new Set([...coreRequired, ...electiveRequired]));

    // Check for missing mandatory tokens
    const missing = allRequired.filter((p) => !template.includes(p));
    if (missing.length > 0) {
      throw new BadRequestException(
        `${name} template is missing mandatory placeholders: ${missing.join(', ')}`,
      );
    }

    // Check for forbidden tokens (those NOT in the required list)
    const allPossibleElectives = [
      '{login_id}',
      '{date}',
      '{school_name}',
      '{class}',
      '{section}',
      '{roll}',
    ];
    const forbidden = allPossibleElectives.filter(
      (p) => !allRequired.includes(p) && template.includes(p),
    );

    if (forbidden.length > 0) {
      throw new BadRequestException(
        `${name} template contains forbidden placeholders (they are unchecked in settings): ${forbidden.join(', ')}`,
      );
    }
  }

  /**
   * Internal use only (reserve/refund bookkeeping around a send) — no-op for self-hosted
   * schools since their balance lives at the provider, not in our DB.
   * For a super_admin manually crediting a school, use addBalanceForSchool instead.
   */
  static async updateBalance(amount: number) {
    const settings = await this.getSettings();
    if (isSelfHosted(settings)) return settings;
    return await prisma.sms_settings.update({
      where: { id: settings.id },
      data: {
        sms_balance: {
          increment: amount,
        },
      },
    });
  }

  /**
   * Super-admin only: manually credit a specific school's shared-account balance.
   * Blocked for self-hosted schools — their balance lives at the provider, top up there instead.
   */
  static async addBalanceForSchool(schoolId: number, amount: number) {
    const settings = await prisma.sms_settings.findUnique({ where: { school_id: schoolId } });
    if (!settings) throw new NotFoundException('SMS settings not found for this school');
    if (isSelfHosted(settings)) {
      throw new BadRequestException(
        'This school uses its own SMS provider account — top up balance directly with the provider, not here.',
      );
    }
    return await prisma.sms_settings.update({
      where: { id: settings.id },
      data: { sms_balance: { increment: amount } },
      select: { sms_balance: true },
    });
  }

  /**
   * Reserves an amount of credits atomically.
   * Returns true if successful, false if insufficient balance.
   * Self-hosted schools skip this gate entirely — the provider enforces its own balance.
   */
  static async reserveBalance(amount: number) {
    if (amount <= 0) return true;

    const settings = await this.getSettings();
    if (isSelfHosted(settings)) return true;

    const result = await prisma.sms_settings.updateMany({
      where: {
        id: settings.id,
        sms_balance: {
          gte: amount,
        },
      },
      data: {
        sms_balance: {
          decrement: amount,
        },
      },
    });

    return result.count > 0;
  }

  /** Live from the provider for self-hosted schools, tracked counter otherwise. */
  /** Live provider balances, kept briefly: the call is an external HTTP request (seconds). */
  private static balanceCache = new Map<
    number,
    { at: number; value: { estimatedSms: number | null; message?: string; selfHosted: boolean } }
  >();

  static async getBalance() {
    const settings = await this.getSettings();
    const selfHosted = isSelfHosted(settings);
    const hit = selfHosted ? this.balanceCache.get(settings.school_id) : undefined;
    if (hit && Date.now() - hit.at < 60_000) return hit.value;

    const result = await SMSService.getBalanceForSettings(settings);
    const value = {
      estimatedSms: result.data?.estimatedSms ?? null,
      message: result.message,
      selfHosted,
    };
    // ponytail: per-process 60s cache; use Redis if the API runs on several instances.
    if (selfHosted && result.success)
      this.balanceCache.set(settings.school_id, { at: Date.now(), value });
    return value;
  }
}
