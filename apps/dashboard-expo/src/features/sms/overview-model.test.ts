import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SmsSettings, SmsUsageDay } from '@/lib/api';
import { initialRequired, langField, otherLanguageNote, settingsErrors } from './model';
import {
  balanceCardModel,
  balanceState,
  dayBefore,
  dayHeading,
  groupByDay,
  initials,
  niceMax,
  sendPill,
  sendsSummary,
  sendSub,
  textLanguage,
  timeLabel,
  priceLine,
  sendSummary,
  sendTone,
  sentAtLabel,
  sentByLine,
  topupAmount,
  usageModel,
  weekStart,
} from './overview-model';

const day = (date: string, attendance: number, notices = 0, other = 0): SmsUsageDay => ({
  date,
  attendance,
  notices,
  other,
  count: attendance + notices + other,
});

// 2026-12-12 is a Saturday; 2026-12-11 a Friday.
const TODAY = '2026-12-12';

describe('usage chart', () => {
  it('7 days: school days only, a Friday with texts kept, last bar "Today"', () => {
    const m = usageModel(
      [day('2026-12-06', 10), day('2026-12-10', 30, 5), day('2026-12-12', 20, 0, 2)],
      7,
      TODAY,
    );
    // 6 Dec (Sun) .. 12 Dec (Sat), minus Friday 11 Dec which had nothing.
    assert.deepEqual(
      m.bars.map((b) => b.key),
      ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-12'],
    );
    assert.equal(m.bars.at(-1)?.label, 'Today');
    assert.equal(m.bars[0]?.label, '6/12');
    assert.equal(m.total, 67);
    assert.equal(m.max, 50);
    assert.deepEqual(m.ticks, [50, 25, 0]);
    assert.equal(m.labelled.size, 6);
    const withFriday = usageModel([day('2026-12-11', 4)], 7, TODAY);
    assert.ok(withFriday.bars.some((b) => b.key === '2026-12-11'));
  });

  it("a bar's parts add up to its height, and the average is per school day", () => {
    const m = usageModel([day('2026-12-10', 30, 5, 1)], 7, TODAY);
    const b = m.bars.find((x) => x.key === '2026-12-10')!;
    assert.equal(b.attendance + b.notices + b.other, b.total);
    assert.equal(m.avg, 36 / m.bars.length);
  });

  it('30 days labels every 8th bar from the end; 90 days groups Saturday weeks', () => {
    const m30 = usageModel([], 30, TODAY);
    assert.ok(m30.labelled.has(m30.bars.length - 1));
    assert.ok(m30.labelled.has(m30.bars.length - 9));
    assert.equal(m30.labelled.has(m30.bars.length - 2), false);
    const m90 = usageModel(
      [day('2026-12-12', 5), day('2026-12-10', 7), day('2026-12-05', 3)],
      90,
      TODAY,
    );
    assert.equal(m90.unit, 'week');
    assert.equal(m90.bars.at(-1)?.key, '2026-12-12');
    assert.equal(m90.bars.at(-1)?.label, 'This week');
    assert.equal(m90.bars.at(-2)?.total, 10);
    assert.equal(weekStart('2026-12-10'), '2026-12-05');
    assert.equal(weekStart('2026-12-12'), '2026-12-12');
  });

  it('nice axis tops', () => {
    assert.equal(niceMax(0), 10);
    assert.equal(niceMax(101), 200);
    assert.equal(niceMax(760), 1000);
    assert.equal(niceMax(12_000), 15_000);
  });
});

describe('balance', () => {
  it('says how long the balance lasts and when it is low', () => {
    assert.equal(balanceState(null, 10).tone, 'unknown');
    assert.equal(balanceState(0, 10).tone, 'empty');
    const ok = balanceState(3000, 100);
    assert.equal(ok.tone, 'ok');
    assert.equal(ok.daysLeft, 30);
    assert.match(ok.line, /30 school days/);
    assert.equal(balanceState(500, 100).tone, 'low');
    assert.equal(balanceState(150, 0).tone, 'low');
    assert.equal(balanceState(5000, 0).daysLeft, null);
  });
});

describe('sends', () => {
  const c = { total: 40, sent: 38, failed: 2, pending: 0, texts: 76 };
  it('summarises and colours a send', () => {
    assert.equal(sendSummary(c), '38 of 40 sent, 2 failed');
    assert.equal(sendSummary({ ...c, sent: 40, failed: 0 }), '40 sent');
    assert.equal(sendSummary({ ...c, total: 0 }), 'No texts');
    assert.equal(sendTone(c), 'failed');
    assert.equal(sendTone({ ...c, failed: 0, pending: 2 }), 'pending');
    assert.equal(sendTone({ ...c, failed: 0 }), 'sent');
    assert.equal(sentByLine('Rina', 'teacher'), 'Sent by Rina');
    assert.equal(sentByLine(null, 'system'), 'Sent automatically');
  });

  it('labels the time it was sent', () => {
    const now = new Date(2026, 11, 12, 15, 0);
    assert.equal(sentAtLabel(new Date(2026, 11, 12, 9, 42).toISOString(), now), 'Today, 9:42 AM');
    assert.equal(
      sentAtLabel(new Date(2026, 11, 11, 16, 5).toISOString(), now),
      'Yesterday, 4:05 PM',
    );
    assert.equal(sentAtLabel(new Date(2026, 11, 1, 8, 0).toISOString(), now), '01/12/2026');
    assert.equal(sentAtLabel('nope', now), '—');
  });
});

describe('top-up requests', () => {
  it('takes a whole number between the limits', () => {
    assert.deepEqual(topupAmount('1,000'), { amount: 1000 });
    assert.equal(topupAmount('').error, 'Enter how many texts.');
    assert.equal(topupAmount('12.5').error, 'Enter a whole number.');
    assert.equal(topupAmount('50').error, 'Ask for at least 100.');
    assert.match(topupAmount('200000').error ?? '', /100,000 or fewer/);
  });
  it('shows a price only once one is set', () => {
    assert.match(priceLine(1000), /confirms the price/);
    assert.equal(priceLine(1000, 0.35), 'About ৳350 at ৳0.35 per text.');
  });
});

describe('Bangla templates', () => {
  const draft: SmsSettings = {
    present_template: '{student_name} present',
    absent_template: '{student_name} absent',
    run_awayed_template: '{student_name} left',
    send_to_present: true,
    send_to_absent: true,
    send_to_run_awayed: true,
    is_active: true,
    language: 'bn',
    present_template_bn: '{student_name} উপস্থিত {date}',
    absent_template_bn: '',
    run_awayed_template_bn: '{student_name}',
  };
  it('edits the Bangla field for Bangla, and checks both languages before saving', () => {
    assert.equal(langField('absent_template', 'bn'), 'absent_template_bn');
    assert.equal(langField('absent_template', 'en'), 'absent_template');
    const e = settingsErrors(draft, []);
    assert.equal(e.present_template_bn, 'To save: remove {date}.');
    assert.equal(e.absent_template_bn, undefined, 'empty Bangla means the built-in text');
    assert.equal(e.present_template, undefined);
    assert.equal(
      otherLanguageNote(e, 'en'),
      'The Bangla texts need fixing too before you can save.',
    );
    assert.equal(otherLanguageNote(e, 'bn'), null);
  });
  it('placeholders used in Bangla texts start ticked', () => {
    assert.deepEqual(initialRequired(draft), ['{date}']);
  });
});

describe('mockup look helpers', () => {
  const counts = (total: number, sent: number, failed: number, pending = 0, texts = total) => ({
    total,
    sent,
    failed,
    pending,
    texts,
  });

  it('balance card: red title and pill when low or empty, account kind otherwise', () => {
    assert.deepEqual(balanceCardModel(balanceState(0, 40), false), {
      title: 'No texts left',
      pill: 'Empty',
      alert: true,
      warn: true,
    });
    assert.equal(balanceCardModel(balanceState(150, 40), false).pill, 'Low');
    assert.equal(balanceCardModel(balanceState(5000, 40), false).pill, 'Shared account');
    assert.equal(balanceCardModel(balanceState(5000, 40), true).pill, 'Own account');
    assert.equal(balanceCardModel(balanceState(5000, 40), true).alert, false);
  });

  it('send pill: sending, failed, all sent', () => {
    assert.deepEqual(sendPill(counts(36, 24, 0, 12)), {
      label: 'Sending · 24 of 36',
      tone: 'pending',
    });
    assert.deepEqual(sendPill(counts(40, 38, 2)), { label: '2 failed · 38 sent', tone: 'failed' });
    assert.deepEqual(sendPill(counts(40, 40, 0)), { label: 'All 40 sent', tone: 'sent' });
    assert.deepEqual(sendPill(counts(1, 1, 0)), { label: 'Sent', tone: 'sent' });
  });

  it('send sub line: where it came from and who sent it', () => {
    assert.equal(
      sendSub({ category: 'attendance', sent_by_name: null, sent_by_role: 'system' }),
      'From attendance · sent automatically',
    );
    assert.equal(
      sendSub({ category: 'bulk', sent_by_name: 'Rina', sent_by_role: 'admin' }),
      'Message to classes · by Rina',
    );
  });

  it('day headings and grouping, newest first', () => {
    const now = new Date(2026, 11, 12, 15, 0);
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();
    assert.equal(dayHeading(at(12, 9), now), 'TODAY');
    assert.equal(dayHeading(at(11, 9), now), 'YESTERDAY');
    assert.equal(dayHeading(at(10, 9), now), 'THU 10 DEC');
    const g = groupByDay(
      [{ created_at: at(12, 10) }, { created_at: at(12, 9) }, { created_at: at(11, 9) }],
      now,
    );
    assert.deepEqual(
      g.map((x) => x.day),
      ['TODAY', null, 'YESTERDAY'],
    );
  });

  it('summary line for the sends on screen', () => {
    assert.equal(
      sendsSummary([{ counts: counts(40, 38, 2, 0, 40) }, { counts: counts(1, 1, 0, 0, 2) }]),
      '2 sends · 41 texts · 2 failed · 42 credits',
    );
  });

  it('time, yesterday, language and initials', () => {
    assert.equal(timeLabel(new Date(2026, 11, 12, 9, 5).toISOString()), '9:05 AM');
    assert.equal(timeLabel(new Date(2026, 11, 12, 0, 30).toISOString()), '12:30 AM');
    assert.equal(dayBefore('2026-12-01'), '2026-11-30');
    assert.equal(dayBefore('2027-01-01'), '2026-12-31');
    assert.equal(textLanguage('Rahim was absent today'), 'English');
    assert.equal(textLanguage('রহিম আজ অনুপস্থিত'), 'Bangla');
    assert.equal(initials('Lalbagh Pilot High School'), 'LP');
    assert.equal(initials('Rupsha Girls School'), 'RG');
    assert.equal(initials('  '), '?');
  });
});
