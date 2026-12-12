import { createNoticeSchema, noticeTextsSchema, updateNoticeSchema } from '@school/shared-schemas';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';

const create = new ZodBodyPipe(createNoticeSchema);
const update = new ZodBodyPipe(updateNoticeSchema);
const texts = new ZodBodyPipe(noticeTextsSchema);
const bad = expect.objectContaining({ status: 400 });

describe('create notice body', () => {
  it('accepts a PDF notice, a message notice, or both; trims', () => {
    expect(create.transform({ title: ' Exam ', key: '7/notices/a.pdf' })).toEqual({
      title: 'Exam',
      key: '7/notices/a.pdf',
    });
    expect(create.transform({ title: 'Closed', body: ' Shut on Friday ' })).toEqual({
      title: 'Closed',
      body: 'Shut on Friday',
    });
  });

  it('needs a message or a PDF; an empty message does not count', () => {
    expect(() => create.transform({ title: 't' })).toThrow(bad);
    expect(() => create.transform({ title: 't', body: '   ' })).toThrow(bad);
  });

  it('rejects unknown fields, a long title and a bad date', () => {
    expect(() => create.transform({ title: 't', key: 'k', school_id: 1 })).toThrow(bad);
    expect(() => create.transform({ title: 'x'.repeat(256), key: 'k' })).toThrow(bad);
    expect(() => create.transform({ title: 't', key: 'k', created_at: 'soon' })).toThrow(bad);
    expect(create.transform({ title: 't', key: 'k', created_at: '2026-12-28' })).toMatchObject({
      created_at: '2026-12-28',
    });
  });

  it('app-only needs teachers or a class; classes are deduped and sorted', () => {
    expect(() => create.transform({ title: 't', key: 'k', is_public: false })).toThrow(bad);
    expect(
      create.transform({ title: 't', key: 'k', is_public: false, for_classes: [9, 6, 9] }),
    ).toMatchObject({ for_classes: [6, 9] });
    expect(
      create.transform({ title: 't', key: 'k', is_public: false, for_teachers: true }),
    ).toMatchObject({ for_teachers: true });
    expect(() => create.transform({ title: 't', key: 'k', for_classes: [13] })).toThrow(bad);
  });
});

describe('update notice body', () => {
  it('takes any subset; null or empty message and null PDF mean remove', () => {
    expect(update.transform({ title: 'New' })).toEqual({ title: 'New' });
    expect(update.transform({ body: '' })).toEqual({ body: null });
    expect(update.transform({ body: null, key: null })).toEqual({ body: null, key: null });
  });

  it('rejects unknown fields', () => {
    expect(() => update.transform({ pinned: true })).toThrow(bad);
  });
});

describe('notice texts body', () => {
  it('needs classes and a message; sections keep the school spelling', () => {
    expect(
      texts.transform({
        classes: [7, 6],
        sections: [
          { class: 7, section: 'Rose' },
          { class: 6, section: 'A' },
          { class: 6, section: 'A' },
        ],
        message: ' Hi ',
      }),
    ).toEqual({
      classes: [6, 7],
      sections: [
        { class: 6, section: 'A' },
        { class: 7, section: 'Rose' },
      ],
      message: 'Hi',
    });
    expect(texts.transform({ classes: [-2, 0], message: 'Hi' })).toMatchObject({
      classes: [-2, 0],
    });
    expect(() => texts.transform({ classes: [], message: 'Hi' })).toThrow(bad);
    expect(() => texts.transform({ classes: [6], message: ' ' })).toThrow(bad);
    expect(() =>
      texts.transform({
        classes: [6],
        sections: [{ class: 6, section: 'x'.repeat(21) }],
        message: 'Hi',
      }),
    ).toThrow(bad);
    expect(() =>
      texts.transform({ classes: [6], sections: [{ class: 7, section: 'A' }], message: 'Hi' }),
    ).toThrow(bad);
    expect(() => texts.transform({ classes: [6], message: 'x'.repeat(1001) })).toThrow(bad);
  });
});
