/**
 * GET /api/school — apps/server/src/modules/school.
 * Public (no auth). The school is resolved from the request host by the tenant middleware, so
 * the caller never passes a school id. `{ success, data }`; the payload is the `select` in
 * SchoolService.getSchoolInfo. Only the fields the dashboard needs are typed; the response
 * contains more (seo, descriptions, ...).
 *
 * `logo` / `headerLogo` are R2 keys (or absolute URLs) resolved against the public CDN, exactly
 * like getFileUrl() in dashboard/src/lib/backend.ts and client-next/lib/cdn.ts.
 */
import type { ApiClient } from './client';

/** Friday and Saturday (DEFAULT_WEEKLY_OFF_DAYS in shared-schemas, which tests cannot import). */
const DEFAULT_WEEKLY_OFF_DAYS = [5, 6] as const;

export interface PublicSchoolInfo {
  id: number;
  name: string;
  shortName: string | null;
  nameBn: string | null;
  logo: string | null;
  headerLogo: string | null;
  subdomain: string | null;
  customDomain: string | null;
  district: string | null;
  upazila: string | null;
  /** Days the school is closed every week, 0 = Sunday … 6 = Saturday. */
  weeklyOffDays?: number[];
  /** The school's classes and sections (same rows as GET /api/school-classes). */
  classes?: { class: number; sections?: string[] }[];
  /** Profile, set by the platform team; shown read-only on Settings. */
  eiin?: string | null;
  schoolCode?: string | null;
  centerCode?: string | null;
  board?: string | null;
  medium?: string | null;
  ownership?: string | null;
  gender?: string | null;
  establishedIn?: number | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

export const SCHOOL_PATHS = {
  publicInfo: '/api/school',
  /** PATCH, admin only: `{ weeklyOffDays }` (schoolSettingsSchema in shared-schemas). */
  settings: '/api/school',
} as const;

/**
 * The weekly off days from a school payload: whole weekdays 0–6, sorted, no repeats. A school
 * that predates the setting (or a malformed value) falls back to Friday and Saturday.
 */
export function parseWeeklyOffDays(value: unknown): number[] {
  const days = (value as { weeklyOffDays?: unknown } | null)?.weeklyOffDays;
  if (!Array.isArray(days)) return [...DEFAULT_WEEKLY_OFF_DAYS];
  const ok = days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
  return [...new Set(ok)].sort((a, b) => a - b);
}

export function createSchoolApi(client: ApiClient) {
  return {
    getPublicInfo: (signal?: AbortSignal) =>
      client.get<PublicSchoolInfo>(SCHOOL_PATHS.publicInfo, { auth: false, signal }),
    async getWeeklyOffDays(signal?: AbortSignal): Promise<number[]> {
      return parseWeeklyOffDays(
        await client.get<unknown>(SCHOOL_PATHS.publicInfo, { auth: false, signal }),
      );
    },
    async setWeeklyOffDays(weeklyOffDays: number[]): Promise<number[]> {
      return parseWeeklyOffDays(
        await client.patch<unknown>(SCHOOL_PATHS.settings, { weeklyOffDays }),
      );
    },
  };
}

export type SchoolApi = ReturnType<typeof createSchoolApi>;
