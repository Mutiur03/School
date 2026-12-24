/**
 * The activity record (GET /api/activity, admins, their own school; GET /api/platform/activity,
 * super admin, every school): who saved, deleted or sent what, and sign-ins. Read only: the server
 * writes the entries. Parsed defensively: a missing field reads as unknown, never as a crash.
 */
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_AREAS,
  type ActivityAction,
  type ActivityArea,
  type ActivityChange,
  type ActivityChanges,
  type ActivityEntry,
  type ActivityItem,
  type ActivityPage,
  type ActivityPerson,
  type ActivityRole,
} from '@school/shared-schemas';
import type { ApiClient } from './client';
import { isObj, num, numOrNull, objArray, parseError, str, strOrNull, type Json } from './parse';

export const ACTIVITY_PATHS = { school: '/api/activity', platform: '/api/platform/activity' };

export interface ActivityFilters {
  search?: string;
  /** `key` of an ActivityPerson. */
  who?: string;
  area?: ActivityArea;
  action?: ActivityAction;
  /** Days, YYYY-MM-DD in Dhaka, both included. */
  from?: string;
  to?: string;
  /** Super admin only. */
  school?: number;
}

const ROLES: readonly ActivityRole[] = [
  'admin',
  'teacher',
  'student',
  'super_admin',
  'public',
  'unknown',
];
const role = (v: unknown): ActivityRole => ROLES.find((r) => r === v) ?? 'unknown';
const obj = (v: unknown): Json => (isObj(v) ? v : {});

export function parseActivityItem(o: Json): ActivityItem {
  const actor = obj(o.actor);
  const device = obj(o.device);
  return {
    id: num(o.id),
    at: str(o.at),
    first_at: strOrNull(o.first_at),
    tries: num(o.tries, 1),
    actor: { role: role(actor.role), id: numOrNull(actor.id), name: strOrNull(actor.name) },
    // An area or action a newer server added still shows, without its own icon.
    area: str(o.area) as ActivityArea,
    action: str(o.action) as ActivityAction,
    title: str(o.title, 'Activity'),
    detail: strOrNull(o.detail),
    client: o.client === 'native' ? 'native' : 'web',
    device: isObj(o.device)
      ? {
          browser: strOrNull(device.browser) ?? undefined,
          os: strOrNull(device.os) ?? undefined,
          type: strOrNull(device.type) ?? undefined,
          name: strOrNull(device.name) ?? undefined,
        }
      : null,
    location: strOrNull(o.location),
    ...(o.ip !== undefined ? { ip: strOrNull(o.ip) } : {}),
    ...(o.school !== undefined
      ? {
          school: isObj(o.school) ? { id: num(o.school.id), name: str(o.school.name) } : null,
        }
      : {}),
  };
}

const parseChange = (c: Json): ActivityChange => ({
  who: strOrNull(c.who) ?? undefined,
  roll: numOrNull(c.roll) ?? undefined,
  label: str(c.label),
  before: strOrNull(c.before),
  after: strOrNull(c.after),
});

function parseChanges(v: unknown): ActivityChanges | null {
  if (!isObj(v)) return null;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(isObj) : []);
  return {
    changed: list(v.changed).map(parseChange),
    first: list(v.first).map(parseChange),
    counts: list(v.counts).map((c) => ({ label: str(c.label), value: num(c.value) })),
    more: num(v.more),
  };
}

/** Known areas and actions with their labels, in menu order. */
export const activityAreas = Object.entries(ACTIVITY_AREAS) as [ActivityArea, string][];
export const activityActions = Object.entries(ACTIVITY_ACTIONS) as [ActivityAction, string][];

/** `base`: one of ACTIVITY_PATHS; the session decides, so a school never asks for every school. */
export function createActivityApi(client: ApiClient, base: string) {
  return {
    async list(
      filters: ActivityFilters,
      { page = 1, limit = 25 }: { page?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<ActivityPage> {
      const query: Record<string, string> = { page: String(page), limit: String(limit) };
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== '') query[k] = String(v);
      }
      const data = await client.get<unknown>(base, { query, signal });
      if (!isObj(data)) throw parseError(base);
      return {
        items: objArray(data.items, base).map(parseActivityItem),
        page: num(data.page, page),
        limit: num(data.limit, limit),
        total: num(data.total),
      };
    },
    async one(id: number, signal?: AbortSignal): Promise<ActivityEntry> {
      const path = `${base}/${id}`;
      const data = await client.get<unknown>(path, { signal });
      if (!isObj(data)) throw parseError(path);
      return { ...parseActivityItem(data), changes: parseChanges(data.changes) };
    },
    async people(school?: number, signal?: AbortSignal): Promise<ActivityPerson[]> {
      const path = `${base}/people`;
      const data = await client.get<unknown>(path, {
        query: school ? { school: String(school) } : {},
        signal,
      });
      return objArray(data, path).map((p) => ({
        key: str(p.key),
        name: str(p.name),
        role: role(p.role),
      }));
    },
  };
}

export type ActivityApi = ReturnType<typeof createActivityApi>;
