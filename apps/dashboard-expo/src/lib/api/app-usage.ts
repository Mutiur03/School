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
  userRole: string;
  userId: number;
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

/** What the page is narrowed to. Everything on it follows these. */
export interface AppUsageFilters {
  range: 7 | 28 | 90;
  school?: number;
  role?: 'student' | 'teacher' | 'admin';
  /** Activity only: phones are always the app. */
  client?: 'native' | 'web';
}

export const DEFAULT_FILTERS: AppUsageFilters = { range: 28 };

const filterQuery = (f: AppUsageFilters): Record<string, string> => ({
  range: String(f.range),
  ...(f.school ? { school: String(f.school) } : {}),
  ...(f.role ? { role: f.role } : {}),
  ...(f.client ? { client: f.client } : {}),
});

export interface AppUsageDay {
  day: string;
  /** null before counting started. */
  people: number | null;
  /** The same weekday a week earlier; null when that was before counting started. */
  before: number | null;
  off: boolean;
}

export interface AppDayUser {
  /** student | teacher | admin, with the id: opens the person's detail. */
  userRole: string;
  userId: number;
  name: string;
  role: string;
  school: string;
  app: boolean;
  web: boolean;
  /** Minutes with at least one request that day; 0 before this was recorded. */
  minutes: number;
}

export interface AppQuietUser {
  userRole: string;
  userId: number;
  name: string;
  role: string;
  school: string;
  lastDay: string;
}

export interface AppSearchHit {
  userRole: string;
  userId: number;
  name: string;
  role: string;
  school: string;
}

export interface AppExportRow {
  day: string;
  name: string;
  role: string;
  school: string;
  client: string;
}

export interface AppWebUser {
  userRole: string;
  userId: number;
  name: string;
  role: string;
  school: string;
  /** Last day (YYYY-MM-DD, Dhaka) on the website. */
  lastDay: string;
  /** Days on the website in the last 7. */
  days: number;
}

export interface AppUserDetail {
  name: string;
  role: string;
  school: string;
  lastAppDay: string | null;
  lastWebDay: string | null;
  /** Days active in the last 4 weeks. */
  activeDays: number;
  /** Minutes with a request today and in the last 7 days. */
  activeToday: number;
  activeWeek: number;
  phones: { phone: string | null; os: string | null; firstSeenAt: string; lastSeenAt: string }[];
  sessions: {
    familyId: string;
    /** A phone session from an install this person has never been seen on. */
    unrecognised: boolean;
    client: string;
    device: string | null;
    location: string | null;
    ip: string | null;
    signedInAt: string;
    lastUsedAt: string;
    active: boolean;
  }[];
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
  schools: { id: number; name: string; peopleThisWeek: number; people: number }[];
  /** Phones not used for 4 weeks. */
  idlePhones: { total: number; list: AppUsagePerson[] };
  filters: AppUsageFilters;
  retention: {
    thisWeek: number;
    lastWeek: number;
    returning: number;
    /** Active in the last 4 weeks but not in the last 7 days. */
    quiet: { total: number; list: AppQuietUser[] };
  };
  /** Sign-ins by Dhaka weekday (0 = Sunday) and hour. */
  hours: number[][];
  roles: { student: number; teacher: number; admin: number };
  /** Phones added in the last 30 days, by role. */
  newRoles: { student: number; teacher: number; admin: number };
  versions: Record<AppVersionStatus, number>;
  downloadUrl: string | null;
  /** Everyone active today and the client(s) they used. */
  todayUsers: AppDayUser[];
  /** People on the website in the last 7 days: the count and the most recent few. */
  webUsers: { total: number; list: AppWebUser[] };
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
    userRole: str(o.userRole),
    userId: num(o.userId),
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

const parseFilters = (o: Json): AppUsageFilters => ({
  range: o.range === 7 || o.range === 90 ? o.range : 28,
  school: numOrNull(o.school) ?? undefined,
  role: o.role === 'student' || o.role === 'teacher' || o.role === 'admin' ? o.role : undefined,
  client: o.client === 'native' || o.client === 'web' ? o.client : undefined,
});

/** 7 weekdays x 24 hours, zeros where the server sent nothing. */
const parseHours = (v: unknown): number[][] =>
  Array.from({ length: 7 }, (_, d) =>
    Array.from({ length: 24 }, (_, h) => {
      const row = Array.isArray(v) ? (v[d] as unknown) : null;
      return Array.isArray(row) ? num(row[h]) : 0;
    }),
  );

const parseDayUser = (u: Json): AppDayUser => ({
  userRole: str(u.userRole),
  userId: num(u.userId),
  name: str(u.name, 'Unknown person'),
  role: str(u.role),
  school: str(u.school),
  app: u.app === true,
  web: u.web === true,
  minutes: num(u.minutes),
});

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
      before: numOrNull(d.before),
      off: d.off === true,
    })),
    usualSchoolDay: numOrNull(data.usualSchoolDay),
    monthAgoSchoolDay: numOrNull(data.monthAgoSchoolDay),
    schools: objArray(data.schools ?? [], path).map((s) => ({
      id: num(s.id),
      name: str(s.name),
      peopleThisWeek: num(s.peopleThisWeek),
      people: num(s.people),
    })),
    idlePhones: {
      total: num(obj(data.idlePhones).total),
      list: objArray(obj(data.idlePhones).list ?? [], path).map(parseAppUsagePerson),
    },
    filters: parseFilters(obj(data.filters)),
    retention: {
      thisWeek: num(obj(data.retention).thisWeek),
      lastWeek: num(obj(data.retention).lastWeek),
      returning: num(obj(data.retention).returning),
      quiet: {
        total: num(obj(obj(data.retention).quiet).total),
        list: objArray(obj(obj(data.retention).quiet).list ?? [], path).map((u) => ({
          userRole: str(u.userRole),
          userId: num(u.userId),
          name: str(u.name, 'Unknown person'),
          role: str(u.role),
          school: str(u.school),
          lastDay: str(u.lastDay),
        })),
      },
    },
    hours: parseHours(data.hours),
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
    todayUsers: objArray(data.todayUsers ?? [], path).map(parseDayUser),
    webUsers: {
      total: num(obj(data.webUsers).total),
      list: objArray(obj(data.webUsers).list ?? [], path).map((u) => ({
        userRole: str(u.userRole),
        userId: num(u.userId),
        name: str(u.name, 'Unknown person'),
        role: str(u.role),
        school: str(u.school),
        lastDay: str(u.lastDay),
        days: num(u.days),
      })),
    },
    newest: objArray(data.newest ?? [], path).map(parseAppUsagePerson),
    cantOpen: objArray(data.cantOpen ?? [], path).map(parseAppUsagePerson),
  };
}

export function createAppUsageApi(client: ApiClient) {
  return {
    async appUsage(
      filters: AppUsageFilters = DEFAULT_FILTERS,
      signal?: AbortSignal,
    ): Promise<AppUsageSummary> {
      return parseAppUsageSummary(
        await client.get<unknown>(APP_USAGE_PATHS.summary, { query: filterQuery(filters), signal }),
      );
    },
    async appSearch(
      q: string,
      filters: AppUsageFilters = DEFAULT_FILTERS,
      signal?: AbortSignal,
    ): Promise<AppSearchHit[]> {
      const path = `${APP_USAGE_PATHS.summary}/search`;
      const data = await client.get<unknown>(path, {
        query: { ...filterQuery(filters), q },
        signal,
      });
      return objArray(data ?? [], path).map((u) => ({
        userRole: str(u.userRole),
        userId: num(u.userId),
        name: str(u.name, 'Unknown person'),
        role: str(u.role),
        school: str(u.school),
      }));
    },
    async appExport(
      filters: AppUsageFilters = DEFAULT_FILTERS,
      signal?: AbortSignal,
    ): Promise<AppExportRow[]> {
      const path = `${APP_USAGE_PATHS.summary}/export`;
      const data = await client.get<unknown>(path, { query: filterQuery(filters), signal });
      return objArray(data ?? [], path).map((r) => ({
        day: str(r.day),
        name: str(r.name),
        role: str(r.role),
        school: str(r.school),
        client: str(r.client),
      }));
    },
    async appSignOut(role: string, id: number, familyId: string): Promise<void> {
      await client.delete<unknown>(
        `${APP_USAGE_PATHS.summary}/users/${role}/${id}/sessions/${familyId}`,
      );
    },
    async appDay(
      day: string,
      filters: AppUsageFilters = DEFAULT_FILTERS,
      signal?: AbortSignal,
    ): Promise<AppDayUser[]> {
      const path = `${APP_USAGE_PATHS.summary}/days/${day}`;
      const data = await client.get<unknown>(path, { query: filterQuery(filters), signal });
      return objArray(data ?? [], path).map(parseDayUser);
    },
    async appUser(role: string, id: number, signal?: AbortSignal): Promise<AppUserDetail> {
      const path = `${APP_USAGE_PATHS.summary}/users/${role}/${id}`;
      const o = obj(await client.get<unknown>(path, { signal }));
      return {
        name: str(o.name, 'Unknown person'),
        role: str(o.role),
        school: str(o.school),
        lastAppDay: strOrNull(o.lastAppDay),
        lastWebDay: strOrNull(o.lastWebDay),
        activeDays: num(o.activeDays),
        activeToday: num(o.activeToday),
        activeWeek: num(o.activeWeek),
        phones: objArray(o.phones ?? [], path).map((p) => ({
          phone: strOrNull(p.phone),
          os: strOrNull(p.os),
          firstSeenAt: str(p.firstSeenAt),
          lastSeenAt: str(p.lastSeenAt),
        })),
        sessions: objArray(o.sessions ?? [], path).map((x) => ({
          familyId: str(x.familyId),
          unrecognised: x.unrecognised === true,
          client: str(x.client),
          device: strOrNull(x.device),
          location: strOrNull(x.location),
          ip: strOrNull(x.ip),
          signedInAt: str(x.signedInAt),
          lastUsedAt: str(x.lastUsedAt),
          active: x.active === true,
        })),
      };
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
