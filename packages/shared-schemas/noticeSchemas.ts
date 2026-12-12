import { z } from 'zod';
import { CLASS_MAX, CLASS_MIN } from './classSchemas.js';

export const NOTICE_TITLE_MAX = 255;
export const NOTICE_BODY_MAX = 5000;
export const NOTICE_SMS_MAX = 1000;

/** Any class the school can run (Play to 12); which ones it actually has is its own list. */
const classNo = z.number().int().min(CLASS_MIN).max(CLASS_MAX);
const classList = z
  .array(classNo)
  .max(CLASS_MAX - CLASS_MIN + 1)
  .transform((list) => [...new Set(list)].sort((a, b) => a - b));

/** Publish time: a date (2026-12-28) or a full ISO time. A future time schedules the notice. */
const publishAt = z
  .string()
  .trim()
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), {
    message: 'Pick a valid date',
  });

const title = z
  .string()
  .trim()
  .min(1, 'Title is required')
  .max(NOTICE_TITLE_MAX, 'Keep the title under 255 characters');

/** Empty message means none. */
const body = z
  .string()
  .trim()
  .max(NOTICE_BODY_MAX, 'Keep the message under 5000 characters')
  .transform((v) => v || null);

const audienceIssue = 'Pick teachers or at least one class for an app-only notice';
const contentIssue = 'Add a message or a PDF';

/**
 * POST /api/notices. `key` is the PDF already uploaded through `upload-url`.
 * `is_public` (default true): on the website and for everyone in the app. When false, only the
 * picked audience sees it in the app (`for_teachers`, `for_classes`); admins always see all.
 */
export const createNoticeSchema = z
  .object({
    title,
    body: body.optional(),
    key: z.string().trim().min(1).optional(),
    created_at: publishAt.optional(),
    is_public: z.boolean().optional(),
    for_teachers: z.boolean().optional(),
    for_classes: classList.optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.body && !d.key) ctx.addIssue({ code: 'custom', path: ['body'], message: contentIssue });
    if (d.is_public === false && !d.for_teachers && !d.for_classes?.length) {
      ctx.addIssue({ code: 'custom', path: ['for_classes'], message: audienceIssue });
    }
  });
export type CreateNoticeData = z.infer<typeof createNoticeSchema>;

/**
 * PATCH /api/notices/:id. Send only what changes. `body: null` or `''` removes the message,
 * `key: null` removes the PDF; the notice must still have one of them (checked on the server).
 */
export const updateNoticeSchema = z
  .object({
    title: title.optional(),
    body: body.nullable().optional(),
    key: z.string().trim().min(1).nullable().optional(),
    created_at: publishAt.optional(),
    is_public: z.boolean().optional(),
    for_teachers: z.boolean().optional(),
    for_classes: classList.optional(),
  })
  .strict();
export type UpdateNoticeData = z.infer<typeof updateNoticeSchema>;

/** POST /api/notices/:id/texts: text the guardians of these classes (and sections) about it. */
export const noticeTextsSchema = z
  .object({
    classes: classList.refine((l) => l.length > 0, 'Pick at least one class'),
    /** Only these sections of a class; a class with none listed goes out to every section. */
    sections: z
      .array(
        z
          .object({
            class: classNo,
            section: z
              .string()
              .trim()
              .min(1, 'A section needs a name')
              .max(20, 'A section name is at most 20 characters'),
          })
          .strict(),
      )
      .max(200)
      .optional(),
    message: z
      .string()
      .trim()
      .min(1, 'Write the text message')
      .max(NOTICE_SMS_MAX, 'Keep the text under 1000 characters'),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.sections?.some((s) => !d.classes.includes(s.class))) {
      ctx.addIssue({
        code: 'custom',
        path: ['sections'],
        message: 'A section belongs to a class you did not pick',
      });
    }
  })
  .transform(({ sections, ...d }) => ({
    ...d,
    ...(sections && {
      sections: sections
        .filter(
          (s, i) => sections.findIndex((x) => x.class === s.class && x.section === s.section) === i,
        )
        .sort((a, b) => a.class - b.class || a.section.localeCompare(b.section)),
    }),
  }));
export type NoticeTextsData = z.infer<typeof noticeTextsSchema>;

export { audienceIssue as NOTICE_AUDIENCE_ISSUE, contentIssue as NOTICE_CONTENT_ISSUE };
