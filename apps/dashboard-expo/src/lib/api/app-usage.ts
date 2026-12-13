/**
 * The platform App usage page (GET /api/platform/app-usage and /phones, super admin only): how
 * many people use the app, who installed it and which version they are on. Parsed defensively:
 * a missing field reads as zero or empty, never as a crash.
 */
import type { ApiClient } from './client';
import { isObj, num, numOrNull, objArray, parseError, str, strOrNull, type Json } from './parse';

export const APP_USAGE_PATHS = {
  summary: '/api/platform/app-usage',
  phones: '/api/platform/app-usage/phones',
} as const;

export type AppVersionStatus = 'upToDate' | 'updateWaiting' | 'cantOpen' | 'unknown';
export type AppPhoneFilter = 'all' | AppVersionStatus;

export interface AppUsagePerson {
  id: number;
  name: string;
  /** "Student", "Teacher" or "Admin". */
  role: string;
  school: string;
  phone: string | null;
  os: string | null;
  status: AppVersionStatus;
  build: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Last day (YYYY-MM-DD, Dhaka) they used the website, if ever. */
  lastWebDay: string | null;
  usedWebToday: boolean;
}

export interface AppUsageDay {
  day: string;
  /** null before counting started. */
  people: number | null;
  off: boolean;
}

export interface AppUsageSummary {
  updatedAt: string;
  today: string;
  countingSince: string | null;
  totals: {
    phones: number;
    peopleToday: number;
    appToday: number;
    webToday: number;
    newThisMonth: number;
    cantOpen: number;
  };
  days: AppUsageDay[];
  usualSchoolDay: number | null;
  monthAgoSchoolDay: number | null;
  schools: { id: number; name: string; peopleThisWeek: number }[];
  roles: { student: number; teacher: number; admin: number };
  /** Phones added in the last 30 days, by role. */
  newRoles: { student: number; teacher: number; admin: number };
  versions: Record<AppVersionStatus, number>;
  downloadUrl: string | null;
  newest: AppUsagePerson[];
  cantOpen: AppUsagePerson[];
}

const STATUSES: AppVersionStatus[] = ['upToDate', 'updateWaiting', 'cantOpen', 'unknown'];
const status = (v: unknown): AppVersionStatus =>
  STATUSES.includes(v as AppVersionStatus) ? (v as AppVersionStatus) : 'unknown';
const obj = (v: unknown): Json => (isObj(v) ? v : {});

export function parseAppUsagePerson(o: Json): AppUsagePerson {
  return {
    id: num(o.id),
    name: str(o.name, 'Unknown person'),
    role: str(o.role),
    school: str(o.school),
    phone: strOrNull(o.phone),
    os: strOrNull(o.os),
    status: status(o.status),
    build: numOrNull(o.build),
    firstSeenAt: str(o.firstSeenAt),
    lastSeenAt: str(o.lastSeenAt),
    lastWebDay: strOrNull(o.lastWebDay),
    usedWebToday: o.usedWebToday === true,
  };
}

export function parseAppUsageSummary(
  data: unknown,
  path = APP_USAGE_PATHS.summary,
): AppUsageSummary {
  if (!isObj(data)) throw parseError(path);
  const t = obj(data.totals);
  const r = obj(data.roles);
  const nr = obj(data.newRoles);
  const v = obj(data.versions);
  const url = strOrNull(data.downloadUrl);
  return {
    updatedAt: str(data.updatedAt),
    today: str(data.today),
    countingSince: strOrNull(data.countingSince),
    totals: {
      phones: num(t.phones),
      peopleToday: num(t.peopleToday),
      appToday: num(t.appToday),
      webToday: num(t.webToday),
      newThisMonth: num(t.newThisMonth),
      cantOpen: num(t.cantOpen),
    },
    days: objArray(data.days ?? [], path).map((d) => ({
      day: str(d.day),
      people: numOrNull(d.people),
      off: d.off === true,
    })),
    usualSchoolDay: numOrNull(data.usualSchoolDay),
    monthAgoSchoolDay: numOrNull(data.monthAgoSchoolDay),
    schools: objArray(data.schools ?? [], path).map((s) => ({
      id: num(s.id),
      name: str(s.name),
      peopleThisWeek: num(s.peopleThisWeek),
    })),
    roles: { student: num(r.student), teacher: num(r.teacher), admin: num(r.admin) },
    newRoles: { student: num(nr.student), teacher: num(nr.teacher), admin: num(nr.admin) },
    versions: {
      upToDate: num(v.upToDate),
      updateWaiting: num(v.updateWaiting),
      cantOpen: num(v.cantOpen),
      unknown: num(v.unknown),
    },
    // Only an https link is ever offered to copy.
    downloadUrl: url && url.startsWith('https://') ? url : null,
    newest: objArray(data.newest ?? [], path).map(parseAppUsagePerson),
    cantOpen: objArray(data.cantOpen ?? [], path).map(parseAppUsagePerson),
  };
}

export function createAppUsageApi(client: ApiClient) {
  return {
    async appUsage(signal?: AbortSignal): Promise<AppUsageSummary> {
      return parseAppUsageSummary(await client.get<unknown>(APP_USAGE_PATHS.summary, { signal }));
    },
    async appPhones(
      filter: AppPhoneFilter = 'all',
      signal?: AbortSignal,
    ): Promise<AppUsagePerson[]> {
      const data = await client.get<unknown>(APP_USAGE_PATHS.phones, {
        query: { status: filter },
        signal,
      });
      return objArray(data ?? [], APP_USAGE_PATHS.phones).map(parseAppUsagePerson);
    },
  };
}
