/**
 * SMS management (Nest REST, all `{ success, data }`), verified against
 * apps/server/src/modules/sms-logs/sms-logs.controller.ts (admin only) and
 * sms-settings/sms-settings.controller.ts (admin, except settings/public for teachers too), and
 * dashboard/src/pages/Admin/SmsManagement.tsx:
 *
 *   GET    /api/sms/logs?page&limit&category&status&date
 *          { smsLogs, totalCount, totalPages, currentPage, stats: { sent?, failed?, pending? } }
 *   GET    /api/sms/usage?days=30                { stats: [{ date, count, attendance, notices, other }] }
 *   GET    /api/sms/sends?category&status&date&page&limit  { items: SmsSend[], page, limit, total }
 *   GET    /api/sms/sends/:id                    SmsSend + logs
 *   POST   /api/sms/sends/:id/retries            { retried, successful, failed }  (real SMS)
 *   GET    /api/sms/topup-requests               SmsTopupRequest[]  (this school, newest first)
 *   POST   /api/sms/topup-requests { amount, note? }  (409 while one is waiting)
 *   POST   /api/sms/logs/retries { ids }         { message, stats }   (sends real SMS)
 *   DELETE /api/sms/logs { ids }                 { message }
 *   GET    /api/sms/recipient-counts?classes=6,7&sections=A,B
 *          { totalStudents, withPhone, classBreakdown, sectionBreakdown }
 *   POST   /api/sms/bulk-messages { classNames, message }  { successCount, failedCount } (real SMS)
 *   GET    /api/sms/settings                     templates + send_* flags + is_active
 *   PATCH  /api/sms/settings { ...templates/flags, requiredPlaceholders }
 *   GET    /api/sms/balance                      { estimatedSms, message, selfHosted }
 *   POST   /api/sms/test-messages { phoneNumber, message }   (real SMS, one credit)
 *
 * PATCH only ever sends the editable fields (the server rejects any other key with 400).
 * The school is never sent.
 */
import type { ApiClient } from './client';
import { bool, isObj, num, objArray, parseError, str, strOrNull } from './parse';

export type SmsCategory = 'attendance' | 'password_reset' | 'test' | 'bulk';
export type SmsStatus = 'sent' | 'failed' | 'pending';

export interface SmsLog {
  id: number;
  student: {
    name: string;
    login_id: string | null;
    enrollment: { class: number; section: string; roll: number } | null;
  } | null;
  phone_number: string;
  attendance_date: string | null;
  category: SmsCategory;
  status: SmsStatus;
  sms_count: number | null;
  retry_count: number;
  message: string;
  error_reason: string | null;
  created_at: string;
}

export interface SmsLogsPage {
  logs: SmsLog[];
  totalPages: number;
  totalCount: number;
  stats: { sent: number; failed: number; pending: number };
}

export interface SmsLogsParams {
  page: number;
  limit: number;
  /** Comma list or 'all'. */
  category: string;
  status: string;
  /** YYYY-MM-DD. */
  date: string;
}

export type SmsLanguage = 'en' | 'bn';

export interface SmsSettings {
  present_template: string;
  absent_template: string;
  run_awayed_template: string;
  send_to_present: boolean;
  send_to_absent: boolean;
  send_to_run_awayed: boolean;
  is_active: boolean;
  /** Which template set automatic texts use. */
  language: SmsLanguage;
  present_template_bn: string;
  absent_template_bn: string;
  run_awayed_template_bn: string;
}

/** One day of credits used, split by kind. */
export interface SmsUsageDay {
  date: string;
  count: number;
  attendance: number;
  notices: number;
  other: number;
}

export type SmsSendCategory = 'attendance' | 'bulk' | 'test';

export interface SmsSendCounts {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  /** Credits the sent texts used. */
  texts: number;
}

/** One send in the Sent list: an attendance run for a class, a message to classes, a test. */
export interface SmsSend {
  id: number;
  category: SmsSendCategory;
  title: string;
  message: string | null;
  attendance_date: string | null;
  sent_by_name: string | null;
  sent_by_role: string | null;
  created_at: string;
  counts: SmsSendCounts;
}

export interface SmsSendText {
  id: number;
  phone_number: string;
  message: string;
  status: SmsStatus;
  error_reason: string | null;
  retry_count: number;
  sms_count: number | null;
  student: { id: number; name: string; login_id: string | null } | null;
}

export interface SmsSendDetail extends SmsSend {
  logs: SmsSendText[];
}

export interface SmsSendsPage {
  items: SmsSend[];
  page: number;
  limit: number;
  total: number;
}

export interface SmsSendsParams {
  category: SmsSendCategory | 'all';
  status: 'failed' | 'all';
  /** YYYY-MM-DD or ''. */
  date: string;
  page: number;
  limit: number;
}

export type SmsTopupStatus = 'pending' | 'approved' | 'declined';

export interface SmsTopupRequest {
  id: number;
  amount: number;
  note: string | null;
  status: SmsTopupStatus;
  requested_by_name: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface SmsBalance {
  estimatedSms: number | null;
  message: string | null;
  selfHosted: boolean;
}

export interface SmsStudentCount {
  totalStudents: number;
  withPhone: number;
  classBreakdown: { cls: number; total: number; withPhone: number }[];
  /** Per class and section (older servers: none). */
  sectionBreakdown: { cls: number; section: string; total: number; withPhone: number }[];
}

export const SMS_PATHS = {
  logs: '/api/sms/logs',
  usage: '/api/sms/usage',
  retry: '/api/sms/logs/retries',
  studentCount: '/api/sms/recipient-counts',
  bulk: '/api/sms/bulk-messages',
  settings: '/api/sms/settings',
  balance: '/api/sms/balance',
  test: '/api/sms/test-messages',
  sends: '/api/sms/sends',
  topups: '/api/sms/topup-requests',
} as const;

const CATEGORIES: readonly SmsCategory[] = ['attendance', 'password_reset', 'test', 'bulk'];

/** The server stores 'success'/'delivered' for some providers; the page shows them as sent. */
export function normalizeSmsStatus(v: unknown): SmsStatus {
  const s = String(v ?? '').toLowerCase();
  if (s === 'sent' || s === 'success' || s === 'delivered') return 'sent';
  if (s === 'failed') return 'failed';
  return 'pending';
}

export function parseSmsLog(v: Record<string, unknown>): SmsLog {
  const st = isObj(v.student) ? v.student : null;
  const e =
    st && Array.isArray(st.enrollments) && isObj(st.enrollments[0]) ? st.enrollments[0] : null;
  return {
    id: num(v.id),
    student: st
      ? {
          name: str(st.name),
          login_id: strOrNull(st.login_id),
          enrollment: e
            ? { class: num(e.class), section: str(e.section), roll: num(e.roll) }
            : null,
        }
      : null,
    phone_number: str(v.phone_number),
    attendance_date: strOrNull(v.attendance_date),
    category: CATEGORIES.find((c) => c === v.category) ?? 'attendance',
    status: normalizeSmsStatus(v.status),
    sms_count: typeof v.sms_count === 'number' ? v.sms_count : null,
    retry_count: num(v.retry_count),
    message: str(v.message),
    error_reason: strOrNull(v.error_reason),
    created_at: str(v.created_at),
  };
}

export function parseSmsLogsPage(v: unknown): SmsLogsPage {
  if (!isObj(v) || !Array.isArray(v.smsLogs)) throw parseError(SMS_PATHS.logs);
  const stats = isObj(v.stats) ? v.stats : {};
  // Provider statuses are folded the same way as rows.
  const folded = { sent: 0, failed: 0, pending: 0 };
  for (const [k, n] of Object.entries(stats)) folded[normalizeSmsStatus(k)] += num(n);
  const logs = v.smsLogs.filter(isObj).map(parseSmsLog);
  return {
    logs,
    totalPages: Math.max(1, num(v.totalPages, 1)),
    totalCount: num(v.totalCount, logs.length),
    stats: folded,
  };
}

export function parseSmsSettings(v: unknown): SmsSettings {
  if (!isObj(v)) throw parseError(SMS_PATHS.settings);
  return {
    present_template: str(v.present_template),
    absent_template: str(v.absent_template),
    run_awayed_template: str(v.run_awayed_template),
    send_to_present: bool(v.send_to_present),
    send_to_absent: bool(v.send_to_absent),
    send_to_run_awayed: bool(v.send_to_run_awayed),
    is_active: bool(v.is_active),
    language: v.language === 'bn' ? 'bn' : 'en',
    present_template_bn: str(v.present_template_bn),
    absent_template_bn: str(v.absent_template_bn),
    run_awayed_template_bn: str(v.run_awayed_template_bn),
  };
}

/**
 * Only the editable fields, never anything else from the loaded row. A Bangla template the
 * server never sent (an older server) is left out rather than saved empty.
 */
export const settingsPatchBody = (s: SmsSettings, requiredPlaceholders: readonly string[]) => ({
  present_template: s.present_template,
  absent_template: s.absent_template,
  run_awayed_template: s.run_awayed_template,
  send_to_present: s.send_to_present,
  send_to_absent: s.send_to_absent,
  send_to_run_awayed: s.send_to_run_awayed,
  is_active: s.is_active,
  language: s.language,
  ...(s.present_template_bn ? { present_template_bn: s.present_template_bn } : {}),
  ...(s.absent_template_bn ? { absent_template_bn: s.absent_template_bn } : {}),
  ...(s.run_awayed_template_bn ? { run_awayed_template_bn: s.run_awayed_template_bn } : {}),
  requiredPlaceholders: [...requiredPlaceholders],
});

export function parseUsageDay(d: Record<string, unknown>): SmsUsageDay {
  const count = num(d.count);
  const hasSplit = 'attendance' in d || 'notices' in d || 'other' in d;
  // An older server sends only the total; show it all as "other" rather than guess.
  return {
    date: str(d.date),
    count,
    attendance: hasSplit ? num(d.attendance) : 0,
    notices: hasSplit ? num(d.notices) : 0,
    other: hasSplit ? num(d.other) : count,
  };
}

const SEND_CATEGORIES: readonly SmsSendCategory[] = ['attendance', 'bulk', 'test'];

function parseCounts(v: unknown): SmsSendCounts {
  const c = isObj(v) ? v : {};
  return {
    total: num(c.total),
    sent: num(c.sent),
    failed: num(c.failed),
    pending: num(c.pending),
    texts: num(c.texts),
  };
}

export function parseSmsSend(v: Record<string, unknown>): SmsSend {
  return {
    id: num(v.id),
    category: SEND_CATEGORIES.find((c) => c === v.category) ?? 'bulk',
    title: str(v.title),
    message: strOrNull(v.message),
    attendance_date: strOrNull(v.attendance_date),
    sent_by_name: strOrNull(v.sent_by_name),
    sent_by_role: strOrNull(v.sent_by_role),
    created_at: str(v.created_at),
    counts: parseCounts(v.counts),
  };
}

export function parseSmsSendsPage(v: unknown): SmsSendsPage {
  if (!isObj(v) || !Array.isArray(v.items)) throw parseError(SMS_PATHS.sends);
  const items = v.items.filter(isObj).map(parseSmsSend);
  return {
    items,
    page: Math.max(1, num(v.page, 1)),
    limit: num(v.limit, 20),
    total: num(v.total, items.length),
  };
}

export function parseSmsSendDetail(v: unknown): SmsSendDetail {
  if (!isObj(v)) throw parseError(SMS_PATHS.sends);
  const logs = Array.isArray(v.logs) ? v.logs.filter(isObj) : [];
  return {
    ...parseSmsSend(v),
    logs: logs.map((l) => {
      const st = isObj(l.student) ? l.student : null;
      return {
        id: num(l.id),
        phone_number: str(l.phone_number),
        message: str(l.message),
        status: normalizeSmsStatus(l.status),
        error_reason: strOrNull(l.error_reason),
        retry_count: num(l.retry_count),
        sms_count: typeof l.sms_count === 'number' ? l.sms_count : null,
        student: st
          ? { id: num(st.id), name: str(st.name), login_id: strOrNull(st.login_id) }
          : null,
      };
    }),
  };
}

const TOPUP_STATUSES: readonly SmsTopupStatus[] = ['pending', 'approved', 'declined'];

export function parseTopupRequest(v: Record<string, unknown>): SmsTopupRequest {
  return {
    id: num(v.id),
    amount: num(v.amount),
    note: strOrNull(v.note),
    status: TOPUP_STATUSES.find((s) => s === v.status) ?? 'pending',
    requested_by_name: strOrNull(v.requested_by_name),
    decision_note: strOrNull(v.decision_note),
    decided_at: strOrNull(v.decided_at),
    created_at: str(v.created_at),
  };
}

export function parseBalance(v: unknown): SmsBalance {
  if (!isObj(v)) return { estimatedSms: null, message: null, selfHosted: false };
  return {
    estimatedSms: typeof v.estimatedSms === 'number' ? v.estimatedSms : null,
    message: strOrNull(v.message),
    selfHosted: bool(v.selfHosted),
  };
}

export function parseStudentCount(v: unknown): SmsStudentCount {
  if (!isObj(v)) throw parseError(SMS_PATHS.studentCount);
  const bd = isObj(v.classBreakdown) ? v.classBreakdown : {};
  return {
    totalStudents: num(v.totalStudents),
    withPhone: num(v.withPhone),
    classBreakdown: Object.entries(bd)
      .map(([cls, info]) => ({
        cls: Number(cls),
        total: isObj(info) ? num(info.total) : 0,
        withPhone: isObj(info) ? num(info.withPhone) : 0,
      }))
      .sort((a, b) => a.cls - b.cls),
    sectionBreakdown: Object.entries(isObj(v.sectionBreakdown) ? v.sectionBreakdown : {})
      .flatMap(([cls, bySection]) =>
        Object.entries(isObj(bySection) ? bySection : {}).map(([section, info]) => ({
          cls: Number(cls),
          section,
          total: isObj(info) ? num(info.total) : 0,
          withPhone: isObj(info) ? num(info.withPhone) : 0,
        })),
      )
      .sort((a, b) => a.cls - b.cls || a.section.localeCompare(b.section)),
  };
}

const message = (v: unknown, fallback: string) =>
  isObj(v) && typeof v.message === 'string' && v.message ? v.message : fallback;

export function createSmsApi(client: ApiClient) {
  return {
    async logs(p: SmsLogsParams, signal?: AbortSignal): Promise<SmsLogsPage> {
      const data = await client.get<unknown>(SMS_PATHS.logs, {
        query: {
          page: p.page,
          limit: p.limit,
          category: p.category,
          status: p.status,
          date: p.date,
        },
        signal,
      });
      return parseSmsLogsPage(data);
    },
    async usage(days = 30, signal?: AbortSignal): Promise<SmsUsageDay[]> {
      const data = await client.get<unknown>(SMS_PATHS.usage, { query: { days }, signal });
      const stats = isObj(data) ? data.stats : null;
      return objArray(stats ?? [], SMS_PATHS.usage).map(parseUsageDay);
    },
    async sends(p: SmsSendsParams, signal?: AbortSignal): Promise<SmsSendsPage> {
      const data = await client.get<unknown>(SMS_PATHS.sends, {
        query: {
          category: p.category,
          status: p.status,
          date: p.date || undefined,
          page: p.page,
          limit: p.limit,
        },
        signal,
      });
      return parseSmsSendsPage(data);
    },
    async send(id: number, signal?: AbortSignal): Promise<SmsSendDetail> {
      return parseSmsSendDetail(await client.get<unknown>(`${SMS_PATHS.sends}/${id}`, { signal }));
    },
    /** Sends the failed texts of one send again (real SMS). */
    async retrySend(id: number): Promise<{ retried: number; successful: number; failed: number }> {
      const data = await client.post<unknown>(`${SMS_PATHS.sends}/${id}/retries`, {});
      const d = isObj(data) ? data : {};
      return { retried: num(d.retried), successful: num(d.successful), failed: num(d.failed) };
    },
    async topups(signal?: AbortSignal): Promise<SmsTopupRequest[]> {
      const data = await client.get<unknown>(SMS_PATHS.topups, { signal });
      return objArray(data ?? [], SMS_PATHS.topups).map(parseTopupRequest);
    },
    async requestTopup(amount: number, note: string): Promise<SmsTopupRequest> {
      const body = note.trim() ? { amount, note: note.trim() } : { amount };
      const data = await client.post<unknown>(SMS_PATHS.topups, body);
      if (!isObj(data)) throw parseError(SMS_PATHS.topups);
      return parseTopupRequest(data);
    },
    async retry(smsLogIds: number[]): Promise<string> {
      const data = await client.post<unknown>(SMS_PATHS.retry, { ids: smsLogIds });
      return message(data, 'Retry started.');
    },
    /** Retry every failed log matching the filters, across all pages. */
    async retryAllFailed(filter: { category: string; date: string }): Promise<string> {
      const data = await client.post<unknown>(SMS_PATHS.retry, { allFailed: true, ...filter });
      return message(data, 'Retry started.');
    },
    async deleteLogs(smsLogIds: number[]): Promise<string> {
      const data = await client.request<unknown>(SMS_PATHS.logs, {
        method: 'DELETE',
        body: { ids: smsLogIds },
      });
      return message(data, 'SMS logs deleted.');
    },
    /** `sections` narrows to those sections; empty = every section. */
    async studentCount(
      classes: number[],
      signal?: AbortSignal,
      sections: string[] = [],
    ): Promise<SmsStudentCount> {
      const data = await client.get<unknown>(SMS_PATHS.studentCount, {
        query: {
          classes: [...classes].sort((a, b) => a - b).join(','),
          ...(sections.length ? { sections: [...sections].sort().join(',') } : {}),
        },
        signal,
      });
      return parseStudentCount(data);
    },
    async sendBulk(classNames: number[], text: string): Promise<{ sent: number; failed: number }> {
      const data = await client.post<unknown>(SMS_PATHS.bulk, { classNames, message: text });
      return {
        sent: isObj(data) ? num(data.successCount) : 0,
        failed: isObj(data) ? num(data.failedCount) : 0,
      };
    },
    async settings(signal?: AbortSignal): Promise<SmsSettings> {
      return parseSmsSettings(await client.get<unknown>(SMS_PATHS.settings, { signal }));
    },
    async saveSettings(s: SmsSettings, requiredPlaceholders: readonly string[]): Promise<void> {
      await client.patch<unknown>(SMS_PATHS.settings, settingsPatchBody(s, requiredPlaceholders));
    },
    async balance(signal?: AbortSignal): Promise<SmsBalance> {
      return parseBalance(await client.get<unknown>(SMS_PATHS.balance, { signal }));
    },
    async sendTest(phoneNumber: string, text: string): Promise<void> {
      await client.post<unknown>(SMS_PATHS.test, { phoneNumber, message: text });
    },
  };
}

export type SmsApi = ReturnType<typeof createSmsApi>;
