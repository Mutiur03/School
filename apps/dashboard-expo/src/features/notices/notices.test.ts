import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, type Notice } from '@/lib/api';
import { badgeLabel, setTabBadge, tabBadge } from '@/navigation/tab-badges';
import {
  audienceLabel,
  chipsFor,
  costLine,
  dateTile,
  draftErrors,
  clockTime,
  draftFrom,
  emptyDraft,
  publishAt,
  timeLabel,
  filterNotices,
  groupNotices,
  isScheduled,
  noticeDay,
  noticeSummary,
  classTexted,
  recipientWhere,
  sectionTexted,
  textedKeys,
  sectionsFor,
  sendsTexts,
  smsCounterLine,
  smsLine,
  suggestSms,
  textFailure,
  textOutcomeUnknown,
  textRecipients,
  textState,
  unreadIds,
} from './model';
import { addReadIds, parseReadIds, READ_KEEP } from './read-ids';

const NOW = Date.parse('2026-12-12T10:00:00+06:00');
const DAY = 86_400_000;

const n = (id: number, created_at: string, more: Partial<Notice> = {}): Notice => ({
  id,
  title: `Notice ${id}`,
  body: null,
  file: null,
  download_url: null,
  created_at,
  is_public: true,
  for_teachers: false,
  for_classes: [],
  sms: null,
  ...more,
});

const at = (ms: number) => new Date(ms).toISOString();

describe('notices list', () => {
  const list = [
    n(1, at(NOW - 40 * DAY), { title: 'Sports day' }),
    n(2, at(NOW - 2 * DAY), { title: 'Exam routine', body: 'Class 9 starts at 10am' }),
    n(3, at(NOW + 5 * DAY), { title: 'Winter break' }),
    n(4, at(NOW - 1 * DAY), { title: 'Trip', is_public: false, for_classes: [6, 7] }),
  ];

  it('searches title and message, newest first, scheduled on top', () => {
    assert.deepEqual(
      filterNotices(list, '', 'all', { now: NOW }).map((x) => x.id),
      [3, 4, 2, 1],
    );
    assert.deepEqual(
      filterNotices(list, ' 10AM ', 'all', { now: NOW }).map((x) => x.id),
      [2],
    );
  });

  it('chips: scheduled, this month (published only), unread', () => {
    assert.deepEqual(
      filterNotices(list, '', 'scheduled', { now: NOW }).map((x) => x.id),
      [3],
    );
    assert.deepEqual(
      filterNotices(list, '', 'month', { now: NOW }).map((x) => x.id),
      [4, 2],
    );
    assert.deepEqual(
      filterNotices(list, '', 'unread', { now: NOW, unread: new Set([1, 2]) }).map((x) => x.id),
      [2, 1],
    );
    assert.deepEqual(
      chipsFor(true).map((c) => c.id),
      ['all', 'month', 'scheduled'],
    );
    assert.deepEqual(
      chipsFor(false).map((c) => c.id),
      ['all', 'unread', 'month'],
    );
  });

  it('groups by month with Scheduled first', () => {
    const groups = groupNotices(filterNotices(list, '', 'all', { now: NOW }), NOW);
    assert.deepEqual(
      groups.map((g) => g.label),
      ['Scheduled', 'December 2026', 'November 2026'],
    );
    assert.deepEqual(
      groups[1]!.items.map((x) => x.id),
      [4, 2],
    );
  });

  it('unread: last 30 days, published, not read', () => {
    assert.deepEqual([...unreadIds(list, new Set([2]), NOW)], [4]);
    assert.equal(isScheduled(list[2]!, NOW), true);
  });

  it('summary counts published and scheduled', () => {
    assert.match(noticeSummary(list, NOW), /^3 notices · 1 scheduled · latest /);
    assert.equal(noticeSummary([], NOW), '0 notices');
  });

  it('date tile and audience labels', () => {
    const t = dateTile(n(1, '2026-12-03T06:00:00+06:00'));
    assert.equal(t.day, '3');
    assert.equal(t.month, 'Dec');
    assert.equal(audienceLabel(list[0]!), 'Everyone');
    assert.equal(audienceLabel(list[3]!), 'Classes 6, 7');
    assert.equal(
      audienceLabel({ is_public: false, for_teachers: false, for_classes: [-2, 0, 1] }),
      'Classes Play, KG, 1',
    );
    assert.equal(
      audienceLabel({ is_public: false, for_teachers: true, for_classes: [-2, 0, 1] }, [-2, 0, 1]),
      'Teachers and all classes',
    );
    assert.equal(audienceLabel({ is_public: false, for_teachers: false, for_classes: [0] }), 'KG');
    assert.equal(
      audienceLabel({ is_public: false, for_teachers: true, for_classes: [8] }),
      'Teachers and Class 8',
    );
    assert.equal(
      audienceLabel({ is_public: false, for_teachers: true, for_classes: [] }),
      'Teachers',
    );
  });

  it('SMS record line', () => {
    assert.equal(smsLine(null), '');
    assert.equal(
      smsLine({ sent: 412, failed: 3, classes: [6, 7], sections: [], at: '' }),
      'Texted 412 guardians · Classes 6, 7 · 3 failed',
    );
    assert.equal(
      smsLine({ sent: 1, failed: 0, classes: [9], sections: [{ class: 9, section: 'B' }], at: '' }),
      'Texted 1 guardian · Class 9 (9B)',
    );
  });
});

describe('notice writer', () => {
  const today = NOW;
  const ok = { ...emptyDraft(), title: 'Holiday', body: 'Closed Thursday' };

  it('needs a title and a message or a PDF', () => {
    assert.deepEqual(draftErrors(ok, today), {});
    const e = draftErrors(emptyDraft(), today);
    assert.equal(e.title, 'Add a title');
    assert.equal(e.content, 'Add a message or a PDF');
    assert.deepEqual(draftErrors({ ...ok, body: '', hasPdf: true }, today), {});
  });

  it('app-only needs an audience; a later date must be after today', () => {
    assert.ok(draftErrors({ ...ok, is_public: false }, today).audience);
    assert.deepEqual(draftErrors({ ...ok, is_public: false, for_teachers: true }, today), {});
    const later = { ...ok, when: 'later' as const };
    assert.ok(draftErrors({ ...later, created_at: '' }, today).date);
    assert.ok(draftErrors({ ...later, created_at: '2026-12-11' }, today).date);
    // Later today is fine now that a time is picked.
    assert.deepEqual(draftErrors({ ...later, created_at: '2026-12-12', time: '23:59' }, today), {});
    assert.deepEqual(draftErrors({ ...later, created_at: '2026-12-20' }, today), {});
  });

  it('texts go only with a notice published now', () => {
    const t = { ...ok, textOn: true, textClasses: [6], textMessage: 'Hi' };
    assert.equal(sendsTexts(t), true);
    assert.equal(sendsTexts({ ...t, when: 'later' }), false);
    assert.equal(
      draftErrors({ ...t, textClasses: [] }, today).text,
      'Pick at least one class to text',
    );
    assert.equal(draftErrors({ ...t, textMessage: ' ' }, today).text, 'Write the text message');
  });

  it('schedules for a day and a time', () => {
    assert.equal(timeLabel('08:00'), '8:00 AM');
    assert.equal(timeLabel('12:00'), '12:00 PM');
    assert.equal(timeLabel('00:30'), '12:30 AM');
    assert.equal(timeLabel('18:00'), '6:00 PM');
    const d = { when: 'later' as const, created_at: '2026-12-28', time: '14:00' };
    assert.equal(clockTime({ created_at: publishAt(d) }), '14:00');
    // 8 PM is Bangladesh time (UTC+6), whatever time zone the device is in.
    assert.equal(publishAt({ ...d, time: '20:00' }), '2026-12-28T14:00:00.000Z');
    assert.equal(clockTime({ created_at: '2026-12-28T14:00:00.000Z' }), '20:00');
    // 19:00 UTC is already the next day in Dhaka.
    assert.equal(noticeDay({ created_at: '2026-12-28T19:00:00Z' }), '2026-12-29');
    assert.equal(publishAt({ ...d, when: 'now' }), '');
    assert.equal(publishAt({ ...d, time: '' }), '');
    assert.equal(draftFrom(n(5, at(NOW + 3 * DAY)), NOW).time, clockTime(n(5, at(NOW + 3 * DAY))));
  });

  it('edits start from the notice', () => {
    const d = draftFrom(
      n(5, at(NOW + 3 * DAY), {
        title: 'T',
        body: 'B',
        file: 'k',
        is_public: false,
        for_classes: [9],
      }),
      NOW,
    );
    assert.equal(d.when, 'later');
    assert.equal(d.hasPdf, true);
    assert.deepEqual(d.for_classes, [9]);
    assert.equal(draftFrom(n(6, at(NOW - DAY)), NOW).when, 'now');
  });

  it('suggests a short text from the notice', () => {
    assert.equal(suggestSms('Holiday', 'Closed Thursday'), 'Holiday. Closed Thursday');
    const long = suggestSms('T', 'x'.repeat(300));
    assert.equal(long.length, 160);
    assert.ok(long.endsWith('...'));
  });

  it('keeps the suggestion to one SMS', async () => {
    const { calculateSMSCount } = await import('@school/shared-schemas');
    const words = 'closed on Thursday for the annual sports day and the school fair '.repeat(5);
    const english = suggestSms('Holiday', words);
    assert.ok(english.startsWith('Holiday. '));
    assert.equal(calculateSMSCount(english).count, 1);
    assert.ok(english.endsWith('...') && !english.endsWith(' ...'));
    // Bangla is 70 characters per SMS: the suggestion is cut to fit that, not 160.
    const bangla = suggestSms(
      'জুনিয়র বৃত্তি পরীক্ষা ২০২৬',
      'এর কক্ষ পরিদর্শকের নামের তালিকা প্রেরণ সভায় উপস্থিতি ও কেন্দ্র ফি পরিশোধ',
    );
    assert.equal(calculateSMSCount(bangla).count, 1);
    assert.ok(bangla.length <= 70);
  });

  it('a lost connection mid-send is not reported as a failed send', () => {
    const lost = new ApiError({ kind: 'timeout', message: 'timeout' });
    assert.equal(textOutcomeUnknown(lost), true);
    assert.match(textFailure(lost, 'x'), /Check the notice's Texted line/);
    const refused = new ApiError({
      kind: 'http',
      status: 400,
      message: 'Insufficient SMS balance.',
    });
    assert.equal(textOutcomeUnknown(refused), false);
    assert.equal(textFailure(refused, 'x'), 'Insufficient SMS balance.');
  });

  it('SMS counter and cost lines', async () => {
    const { calculateSMSCount } = await import('@school/shared-schemas');
    assert.equal(smsCounterLine('Hello', calculateSMSCount), '5 of 160 characters · 1 SMS');
    assert.match(smsCounterLine('ছুটি', calculateSMSCount), /of 70 characters · 1 SMS · Bangla/);
    assert.equal(
      smsCounterLine('a'.repeat(200), calculateSMSCount),
      '200 of 306 characters · 2 SMS',
    );
    assert.equal(costLine(412, 412, 3880), '412 guardians · 412 credits · 3,880 left');
    assert.equal(costLine(1, 2, null), '1 guardian · 2 credits');
  });
});

describe('texting counts', () => {
  const count = {
    classBreakdown: [
      { cls: 6, total: 50, withPhone: 45 },
      { cls: 7, total: 40, withPhone: 40 },
    ],
    sectionBreakdown: [
      { cls: 6, section: 'A', total: 25, withPhone: 20 },
      { cls: 6, section: 'B', total: 25, withPhone: 25 },
      { cls: 7, section: 'A', total: 40, withPhone: 40 },
    ],
  };
  it('sections of one class', () => {
    assert.deepEqual(sectionsFor(count, 6), ['A', 'B']);
    assert.deepEqual(sectionsFor(count, 7), ['A']);
    assert.deepEqual(sectionsFor(undefined, 6), []);
  });
  it('adds up whole classes or picked sections', () => {
    assert.deepEqual(textRecipients(count, [6, 7], []), { withPhone: 85, total: 90 });
    // 6A only, and all of 7 (no 7 section picked).
    assert.deepEqual(textRecipients(count, [6, 7], [{ class: 6, section: 'A' }]), {
      withPhone: 60,
      total: 65,
    });
    assert.deepEqual(textRecipients(undefined, [6], []), { withPhone: 0, total: 0 });
  });
});

describe('texted list', () => {
  it('maps a status to sent, pending or failed', () => {
    assert.equal(textState('sent'), 'sent');
    assert.equal(textState('success'), 'sent');
    assert.equal(textState('pending'), 'pending');
    assert.equal(textState('failed'), 'failed');
    assert.equal(textState('error'), 'failed');
  });
  it('writes where a student is, whatever is known', () => {
    assert.equal(
      recipientWhere({ class: 7, section: 'A', roll: 3 }),
      'Class 7 · Section A · Roll 3',
    );
    assert.equal(recipientWhere({ class: 7, section: null, roll: null }), 'Class 7');
    assert.equal(recipientWhere({ class: null, section: null, roll: null }), '');
  });
});

describe('already texted marks', () => {
  const row = (cls: number, section: string, status = 'sent') => ({
    id: 1,
    name: 'x',
    class: cls,
    section,
    roll: 1,
    phone: '1',
    status,
    error: null,
  });
  it('marks sections that went out, not failed ones', () => {
    const keys = textedKeys([row(6, 'A'), row(6, 'B', 'failed')], null);
    assert.equal(sectionTexted(keys, 6, 'A'), true);
    assert.equal(sectionTexted(keys, 6, 'B'), false);
    assert.equal(classTexted(keys, 6, ['A', 'B']), 'some');
    assert.equal(classTexted(keys, 6, ['A']), 'all');
    assert.equal(classTexted(keys, 7, ['A']), 'none');
  });
  it('falls back to the last send on the notice for old sends', () => {
    const sms = {
      sent: 10,
      failed: 0,
      classes: [6, 7],
      sections: [{ class: 7, section: 'B' }],
      at: '',
    };
    const keys = textedKeys([], sms);
    assert.equal(classTexted(keys, 6, ['A', 'B']), 'all');
    assert.equal(sectionTexted(keys, 7, 'B'), true);
    assert.equal(sectionTexted(keys, 7, 'A'), false);
    assert.equal(textedKeys([], { ...sms, sent: 0 }).size, 0);
  });
});

describe('read state and tab badges', () => {
  it('parses stored ids and keeps the newest', () => {
    assert.deepEqual(parseReadIds('[1,2,"x",-3,4.5]'), [1, 2]);
    assert.deepEqual(parseReadIds('nope'), []);
    assert.deepEqual(parseReadIds(null), []);
    assert.deepEqual(addReadIds([1, 2, 3], [2, 4]), [1, 3, 2, 4]);
    const many = Array.from({ length: READ_KEEP }, (_, i) => i + 1);
    const next = addReadIds(many, [9999]);
    assert.equal(next.length, READ_KEEP);
    assert.equal(next[0], 2);
    assert.equal(next.at(-1), 9999);
  });

  it('badges count and clear', () => {
    setTabBadge('notices', 3);
    assert.equal(tabBadge('notices'), 3);
    setTabBadge('notices', 0);
    assert.equal(tabBadge('notices'), 0);
    assert.equal(badgeLabel(12), '9+');
    assert.equal(badgeLabel(4), '4');
  });
});
