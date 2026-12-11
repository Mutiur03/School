/**
 * Academic transcript / certificate applications (Nest, admin only), verified
 * against apps/server/src/modules/certificate-application/certificate-application-admin.controller.ts.
 * The school comes from the session (@SchoolId):
 *
 *   GET    /api/admin/certificate-applications?page&limit&sort&order&name&mobile&exam&year&status
 *          → { items, meta { total, page, limit, totalPages, totalAll,
 *              pendingCount, exams[], years[] } }      exam / year are comma lists; name also matches roll
 *   PATCH  /api/admin/certificate-applications/:id/status { status: 'pending' | 'approved' }
 *   GET    /api/admin/certificate-applications/:id/pdf
 *   DELETE /api/admin/certificate-applications/:id
 *
 * ids are UUIDs (ParseUUIDPipe); they are path-encoded anyway.
 */
import type { ApiClient } from './client';
import { isObj, num, objArray, parseError, str, type Json } from './parse';

const BASE = '/api/admin/certificate-applications';
export const APPLICATION_PATHS = {
  list: BASE,
  status: (id: string) => `${BASE}/${encodeURIComponent(id)}/status`,
  pdf: (id: string) => `${BASE}/${encodeURIComponent(id)}/pdf`,
  one: (id: string) => `${BASE}/${encodeURIComponent(id)}`,
} as const;

export type ApplicationStatus = 'pending' | 'approved';
export type ApplicationSort = 'name' | 'exam' | 'year' | 'mobile' | 'updated';

export interface ApplicationRecord {
  id: string;
  status: ApplicationStatus;
  /** Field → display text; `documents` arrives joined as "transcript, certificate". */
  data: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface ApplicationParams {
  page: number;
  limit: number;
  sort?: ApplicationSort;
  order?: 'asc' | 'desc';
  name?: string;
  mobile?: string;
  exam?: readonly string[];
  year?: readonly string[];
  status?: readonly ApplicationStatus[];
}

export interface ApplicationList {
  items: ApplicationRecord[];
  meta: {
    total: number;
    page: number;
    totalPages: number;
    totalAll: number;
    pendingCount: number;
    exams: string[];
    years: number[];
  };
}

const cell = (v: unknown): string | null =>
  v === null || v === undefined
    ? null
    : Array.isArray(v)
      ? v.join(', ')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);

export function applicationQuery(p: ApplicationParams): Record<string, string | number> {
  const q: Record<string, string | number> = { page: p.page, limit: p.limit };
  if (p.sort) q.sort = p.sort;
  if (p.sort && p.order) q.order = p.order;
  if (p.name?.trim()) q.name = p.name.trim();
  if (p.mobile?.trim()) q.mobile = p.mobile.trim();
  if (p.exam?.length) q.exam = p.exam.join(',');
  if (p.year?.length) q.year = p.year.join(',');
  if (p.status?.length === 1) q.status = p.status[0]!;
  return q;
}

const parseRecord = (r: Json): ApplicationRecord => ({
  id: str(r.id),
  status: r.status === 'approved' ? 'approved' : 'pending',
  data: isObj(r.data)
    ? Object.fromEntries(
        Object.entries(r.data)
          .map(([k, v]) => [k, cell(v)] as const)
          .filter((e): e is readonly [string, string] => e[1] !== null),
      )
    : {},
  created_at: str(r.created_at),
  updated_at: str(r.updated_at),
});

export function parseApplicationList(v: unknown): ApplicationList {
  if (!isObj(v) || !Array.isArray(v.items)) throw parseError(APPLICATION_PATHS.list);
  const m = isObj(v.meta) ? v.meta : {};
  return {
    items: objArray(v.items, APPLICATION_PATHS.list).map(parseRecord),
    meta: {
      total: num(m.total),
      page: num(m.page, 1),
      totalPages: Math.max(1, num(m.totalPages, 1)),
      totalAll: num(m.totalAll),
      pendingCount: num(m.pendingCount),
      exams: Array.isArray(m.exams) ? m.exams.map((e) => str(e)).filter(Boolean) : [],
      years: Array.isArray(m.years) ? m.years.map((y) => num(y)).filter((y) => y > 0) : [],
    },
  };
}

export function createCertificateApplicationsApi(client: ApiClient) {
  return {
    async list(p: ApplicationParams, signal?: AbortSignal): Promise<ApplicationList> {
      return parseApplicationList(
        await client.get<unknown>(APPLICATION_PATHS.list, { query: applicationQuery(p), signal }),
      );
    },
    async setStatus(id: string, status: ApplicationStatus): Promise<void> {
      await client.patch<unknown>(APPLICATION_PATHS.status(id), { status });
    },
    pdf(id: string): Promise<ArrayBuffer> {
      return client.get<ArrayBuffer>(APPLICATION_PATHS.pdf(id), {
        responseType: 'arrayBuffer',
        timeoutMs: 120_000,
      });
    },
    async remove(id: string): Promise<void> {
      await client.delete<unknown>(APPLICATION_PATHS.one(id));
    },
  };
}

export type CertificateApplicationsApi = ReturnType<typeof createCertificateApplicationsApi>;
