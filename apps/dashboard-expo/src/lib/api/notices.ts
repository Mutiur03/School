/**
 * Notices (Nest REST), verified against apps/server/src/modules/notice/:
 *
 *   GET    /api/notices                    public, school from host, newest first. Anonymous:
 *          published public notices. Signed in: also app-only ones meant for the reader (teachers,
 *          or the student's class). Admin: everything, scheduled ones too.
 *   GET    /api/notices/upload-url?filename&contentType   admin → { uploadUrl, key }
 *   POST   /api/notices { title, body?, key?, created_at?, is_public?, for_teachers?,
 *          for_classes? }   admin; needs a message or a PDF key
 *   PATCH  /api/notices/:id  same fields, all optional; body/key null removes them   admin
 *   DELETE /api/notices/:id                admin; also removes the PDF from storage
 *   GET    /api/notices/:id/texts          admin → who was texted: [{ id, phone_number, status,
 *          error_reason, student: { name, class, section, roll } }]
 *   POST   /api/notices/:id/texts { classes, sections?, message }   admin; texts guardians
 *          about a published notice (real SMS), → { notice, successCount, failedCount }
 */
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { parseNotice, parseNotices, type ClassSection, type Notice } from './student-portal';
import { uploadViaPresign, type PickedFile } from './uploads';

export const NOTICE_PATHS = {
  list: '/api/notices',
  presign: '/api/notices/upload-url',
  add: '/api/notices',
  update: (id: number) => `/api/notices/${id}`,
  remove: (id: number) => `/api/notices/${id}`,
  texts: (id: number) => `/api/notices/${id}/texts`,
} as const;

export interface NoticeInput {
  title: string;
  /** Optional message; '' = none. */
  body: string;
  /** `YYYY-MM-DD` or an ISO time; '' = now (create) / keep (edit). A future date schedules it. */
  created_at: string;
  /** Website and everyone (true), or only in the app for the audience below (false). */
  is_public: boolean;
  for_teachers: boolean;
  for_classes: number[];
}

/** What to do with the PDF on save: keep it, use an already uploaded key, or remove it. */
export type NoticePdf = { key: string } | 'keep' | 'remove';

export interface NoticeTexts {
  classes: number[];
  /** Only these sections of a class; a class with none listed goes to every section. */
  sections: ClassSection[];
  message: string;
}

/** One guardian text sent about a notice. */
export interface NoticeRecipient {
  id: number;
  name: string;
  class: number | null;
  section: string | null;
  roll: number | null;
  phone: string;
  status: string;
  error: string | null;
}

export const isPdf = (f: Pick<PickedFile, 'name' | 'type'>) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null;
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Only the fields the server takes; the audience is dropped for a public notice. */
export function noticeBody(input: NoticeInput, pdf: NoticePdf, editing: boolean) {
  const body = input.body.trim();
  return {
    title: input.title.trim(),
    ...(body ? { body } : editing ? { body: null } : {}),
    ...(typeof pdf === 'object' ? { key: pdf.key } : pdf === 'remove' ? { key: null } : {}),
    ...(input.created_at ? { created_at: input.created_at } : {}),
    is_public: input.is_public,
    ...(input.is_public
      ? {}
      : {
          for_teachers: input.for_teachers,
          for_classes: [...new Set(input.for_classes)].sort((a, b) => a - b),
        }),
  };
}

export function createNoticesApi(client: ApiClient, fetchImpl?: typeof fetch) {
  return {
    async list(signal?: AbortSignal): Promise<Notice[]> {
      return parseNotices(await client.get<unknown>(NOTICE_PATHS.list, { signal }));
    },
    /** Put the PDF in storage first; nothing is saved until create/update gets the key. */
    async uploadPdf(file: PickedFile): Promise<string> {
      if (!isPdf(file)) {
        throw new ApiError({
          kind: 'config',
          message: 'Notice must be a PDF.',
          path: NOTICE_PATHS.presign,
        });
      }
      return uploadViaPresign(
        client,
        NOTICE_PATHS.presign,
        { ...file, type: 'application/pdf' },
        {},
        fetchImpl,
      );
    },
    async create(input: NoticeInput, pdf: NoticePdf): Promise<Notice> {
      const file = typeof pdf === 'object' ? pdf : 'keep';
      if (file === 'keep' && !input.body.trim()) {
        throw new ApiError({
          kind: 'config',
          message: 'Add a message or a PDF.',
          path: NOTICE_PATHS.add,
        });
      }
      const data = await client.post<unknown>(NOTICE_PATHS.add, noticeBody(input, file, false));
      return parseNotice(isObj(data) ? data : {});
    },
    async update(id: number, input: NoticeInput, pdf: NoticePdf): Promise<Notice> {
      const data = await client.patch<unknown>(
        NOTICE_PATHS.update(id),
        noticeBody(input, pdf, true),
      );
      return parseNotice(isObj(data) ? data : {});
    },
    async remove(id: number): Promise<void> {
      await client.delete<unknown>(NOTICE_PATHS.remove(id));
    },
    /** Who was texted about this notice (empty for texts sent before this was recorded). */
    async recipients(id: number, signal?: AbortSignal): Promise<NoticeRecipient[]> {
      const data = await client.get<unknown>(NOTICE_PATHS.texts(id), { signal });
      return (Array.isArray(data) ? data : []).filter(isObj).map((r) => ({
        id: count(r.id),
        name: typeof r.student?.name === 'string' ? r.student.name : 'Unknown student',
        class: typeof r.student?.class === 'number' ? r.student.class : null,
        section: typeof r.student?.section === 'string' ? r.student.section : null,
        roll: typeof r.student?.roll === 'number' ? r.student.roll : null,
        phone: typeof r.phone_number === 'string' ? r.phone_number : '',
        status: typeof r.status === 'string' ? r.status : 'pending',
        error: typeof r.error_reason === 'string' ? r.error_reason : null,
      }));
    },
    /** Real SMS to guardians. */
    async text(id: number, t: NoticeTexts): Promise<{ sent: number; failed: number }> {
      const data = await client.post<unknown>(NOTICE_PATHS.texts(id), {
        classes: [...new Set(t.classes)].sort((a, b) => a - b),
        ...(t.sections.length ? { sections: t.sections } : {}),
        message: t.message.trim(),
      });
      return {
        sent: isObj(data) ? count(data.successCount) : 0,
        failed: isObj(data) ? count(data.failedCount) : 0,
      };
    },
  };
}

export type NoticesApi = ReturnType<typeof createNoticesApi>;
