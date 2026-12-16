/**
 * Admin teacher endpoints (Nest, apps/server/src/modules/teacher/) and
 * dashboard/src/pages/Admin/TeacherList.tsx:
 *
 *   GET    /api/teachers?page&limit&search  optional auth; available teachers of this school,
 *          `{ data, meta: { total, page, limit, totalPages } }` (limit capped at 200). Admins get
 *          full rows; anyone else gets the public profile only.
 *   POST   /api/teachers { teachers: [form] }  admin; teacherFormSchema per row; emails must be
 *          new. Returns `{ teachers, inserted_count, excelBuffer, credentials }`: `credentials` has
 *          each new teacher's password (the sheet is also emailed to the head).
 *   GET    /api/teachers (no query)  admins: every available teacher, full rows with created_at
 *   POST   /api/teachers/email-check { emails }  admin; `{ taken: [{ email, name, removed }] }`,
 *          emails already taken in any school (removed teachers too); name is empty for other schools
 *   PATCH  /api/teachers/:id  admin; teacherFormSchema
 *   DELETE /api/teachers/:id  admin
 *   POST   /api/teachers/password-rotations { teacherIds }  admin; new passwords for those
 *          teachers, returned as an .xlsx (also emailed to the head). With `?format=json`:
 *          `{ teachers: [credential], excelBuffer }` (base64 sheet).
 *   GET    /api/head-message  public; { head_message, head_role, teacher { id, name,
 *          image } } of this school, or null
 *   PUT    /api/head-message { teacherId?, message?, headRole? }  admin
 */
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { isObj, num, str, strOrNull } from './parse';

export interface TeacherRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  designation: string | null;
  address: string | null;
  image: string | null;
  signature: string | null;
  /** ISO time the teacher was added; null on old rows or non-admin reads. */
  created_at: string | null;
}

/** A teacher's sign-in, as the server returns it once after add or a new password. */
export interface TeacherCredential {
  id: number;
  name: string;
  email: string;
  designation: string | null;
  password: string;
}

export interface TakenEmail {
  email: string;
  /** Empty when the email belongs to another school's teacher (the server hides who). */
  name: string;
  /** The email belongs to a removed teacher of this school. */
  removed: boolean;
}

export interface TeacherInput {
  name: string;
  email: string;
  phone: string;
  designation: string;
  address: string;
}

export interface TeacherListResult {
  rows: TeacherRow[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export const TEACHER_PATHS = {
  list: '/api/teachers',
  one: (id: number) => `/api/teachers/${id}`,
  rotations: '/api/teachers/password-rotations',
  emailCheck: '/api/teachers/email-check',
  headMessage: '/api/head-message',
} as const;

export const HEAD_ROLES = ['Headmaster', 'Headmaster (Incharge)'] as const;

export interface HeadMessage {
  teacher: { id: number; name: string; image: string | null } | null;
  message: string;
  role: string;
}

export interface HeadMessageInput {
  teacherId?: number;
  message?: string;
  headRole?: string;
}

export function parseHeadMessage(v: unknown): HeadMessage {
  if (!isObj(v)) return { teacher: null, message: '', role: HEAD_ROLES[0] };
  const t = isObj(v.teacher) ? v.teacher : null;
  return {
    teacher: t ? { id: num(t.id), name: str(t.name), image: strOrNull(t.image) } : null,
    message: str(v.head_message),
    role: strOrNull(v.head_role) ?? HEAD_ROLES[0],
  };
}

/** The web page's payload rules: only set fields, message trimmed; empty = nothing to save. */
export function headMessageBody(d: {
  teacherId: number | null;
  message: string;
  role: string;
}): HeadMessageInput | null {
  const body: HeadMessageInput = {};
  if (d.teacherId) body.teacherId = d.teacherId;
  if (d.message.trim()) body.message = d.message.trim();
  if (d.role) body.headRole = d.role;
  return Object.keys(body).length ? body : null;
}

export function parseTeacherRow(t: Record<string, unknown>): TeacherRow {
  return {
    id: num(t.id),
    name: str(t.name),
    email: str(t.email),
    phone: str(t.phone),
    designation: strOrNull(t.designation),
    address: strOrNull(t.address),
    image: strOrNull(t.image),
    signature: strOrNull(t.signature),
    created_at: strOrNull(t.created_at),
  };
}

export function parseCredentials(v: unknown): TeacherCredential[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).map((c) => ({
    id: num(c.id),
    name: str(c.name),
    email: str(c.email),
    designation: strOrNull(c.designation),
    password: str(c.password),
  }));
}

export function parseTakenEmails(v: unknown): TakenEmail[] {
  const list = isObj(v) && Array.isArray(v.taken) ? v.taken : [];
  return list.filter(isObj).map((t) => ({
    email: str(t.email).toLowerCase(),
    name: str(t.name),
    removed: t.removed === true,
  }));
}

/** base64 → bytes, without Buffer (React Native has atob). */
export function base64Bytes(b64: string): ArrayBuffer {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function parseTeacherList(v: unknown, page = 1): TeacherListResult {
  if (!isObj(v) || !Array.isArray(v.data)) {
    throw new ApiError({
      kind: 'parse',
      message: 'Unexpected teachers response.',
      path: TEACHER_PATHS.list,
    });
  }
  const rows = v.data.filter(isObj).map(parseTeacherRow);
  const meta = isObj(v.meta) ? v.meta : {};
  return {
    rows,
    meta: {
      total: num(meta.total, rows.length),
      page: num(meta.page, page),
      limit: num(meta.limit, rows.length),
      totalPages: num(meta.totalPages, 1),
    },
  };
}

export function createTeachersApi(client: ApiClient) {
  /** Adds the teachers; `credentials` has each one's first password. */
  const createMany = async (
    inputs: readonly TeacherInput[],
  ): Promise<{ rows: TeacherRow[]; credentials: TeacherCredential[] }> => {
    const data = await client.post<unknown>(TEACHER_PATHS.list, { teachers: inputs });
    const rows =
      isObj(data) && Array.isArray(data.teachers)
        ? data.teachers.filter(isObj).map(parseTeacherRow)
        : [];
    return { rows, credentials: parseCredentials(isObj(data) ? data.credentials : null) };
  };
  return {
    async list(
      p: { page?: number; limit?: number; search?: string },
      signal?: AbortSignal,
    ): Promise<TeacherListResult> {
      const search = p.search?.trim();
      const data = await client.get<unknown>(TEACHER_PATHS.list, {
        query: { page: p.page ?? 1, limit: p.limit ?? 50, ...(search ? { search } : {}) },
        signal,
      });
      return parseTeacherList(data, p.page);
    },
    /** Every available teacher (admin full rows, no page cap). */
    async listAll(signal?: AbortSignal): Promise<TeacherRow[]> {
      const data = await client.get<unknown>(TEACHER_PATHS.list, { signal });
      const list = Array.isArray(data)
        ? data
        : isObj(data) && Array.isArray(data.data)
          ? data.data
          : null;
      if (!list)
        throw new ApiError({
          kind: 'parse',
          message: 'Unexpected teachers response.',
          path: TEACHER_PATHS.list,
        });
      return list.filter(isObj).map(parseTeacherRow);
    },
    async create(input: TeacherInput): Promise<TeacherRow | null> {
      const r = await createMany([input]);
      return r.rows[0] ?? null;
    },
    createMany,
    /** Emails already used by a teacher of this school (removed ones too). */
    async checkEmails(emails: readonly string[]): Promise<TakenEmail[]> {
      const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
      if (!list.length) return [];
      return parseTakenEmails(
        await client.post<unknown>(TEACHER_PATHS.emailCheck, { emails: list }),
      );
    },
    async update(id: number, input: TeacherInput): Promise<void> {
      await client.patch<unknown>(TEACHER_PATHS.one(id), input);
    },
    async remove(id: number): Promise<void> {
      await client.delete<unknown>(TEACHER_PATHS.one(id));
    },
    /** New passwords for these teachers; the credentials workbook comes back as bytes. */
    async rotatePasswords(teacherIds: readonly number[]): Promise<ArrayBuffer> {
      return client.post<ArrayBuffer>(
        TEACHER_PATHS.rotations,
        { teacherIds: [...new Set(teacherIds)] },
        { responseType: 'arrayBuffer', timeoutMs: 120_000 },
      );
    },
    /** New passwords, returned as data (shown once) plus the same Excel sheet. */
    async rotatePasswordsJson(
      teacherIds: readonly number[],
    ): Promise<{ credentials: TeacherCredential[]; sheet: ArrayBuffer | null }> {
      const data = await client.post<unknown>(
        TEACHER_PATHS.rotations,
        { teacherIds: [...new Set(teacherIds)] },
        { query: { format: 'json' }, timeoutMs: 120_000 },
      );
      const b64 = isObj(data) && typeof data.excelBuffer === 'string' ? data.excelBuffer : null;
      return {
        credentials: parseCredentials(isObj(data) ? data.teachers : null),
        sheet: b64 ? base64Bytes(b64) : null,
      };
    },
    async headMessage(signal?: AbortSignal): Promise<HeadMessage> {
      return parseHeadMessage(await client.get<unknown>(TEACHER_PATHS.headMessage, { signal }));
    },
    async saveHeadMessage(body: HeadMessageInput): Promise<void> {
      await client.put<unknown>(TEACHER_PATHS.headMessage, body);
    },
  };
}

export type TeachersApi = ReturnType<typeof createTeachersApi>;
