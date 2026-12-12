/**
 * The school's classes and their sections (apps/server/src/modules/school-classes/):
 *
 *   GET /api/school-classes   any tenant user; [{ class, sections }] by class
 *
 * Read-only for schools: the super admin edits the list (PUT /api/platform/schools/:id/classes,
 * see platform.ts).
 *
 * `class` is the grade number; -2 Play, -1 Nursery, 0 KG. Empty `sections` = no sections.
 */
import type { SchoolClass } from '@school/shared-schemas';
import type { ApiClient } from './client';
import { num, objArray } from './parse';

export const SCHOOL_CLASS_PATHS = { list: '/api/school-classes' } as const;

export function parseSchoolClasses(v: unknown): SchoolClass[] {
  return objArray(v, SCHOOL_CLASS_PATHS.list)
    .map((c) => ({
      class: num(c.class),
      sections: Array.isArray(c.sections)
        ? c.sections.filter((s): s is string => typeof s === 'string' && s.trim() !== '')
        : [],
    }))
    .sort((a, b) => a.class - b.class);
}

/** Super-admin view: each class with this year's student count per section ('' = no sections). */
export type PlatformSchoolClass = SchoolClass & { students: Record<string, number> };

export function parsePlatformSchoolClasses(v: unknown): PlatformSchoolClass[] {
  const raw = objArray(v, 'platform school classes');
  return parseSchoolClasses(raw).map((c) => {
    const s = raw.find((r) => num(r.class) === c.class)?.students;
    const students: Record<string, number> = {};
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      for (const [k, n] of Object.entries(s)) if (num(n) > 0) students[k] = num(n);
    }
    return { ...c, students };
  });
}

export function createSchoolClassesApi(client: ApiClient) {
  return {
    async list(signal?: AbortSignal) {
      return parseSchoolClasses(await client.get(SCHOOL_CLASS_PATHS.list, { signal }));
    },
  };
}

export type SchoolClassesApi = ReturnType<typeof createSchoolClassesApi>;
