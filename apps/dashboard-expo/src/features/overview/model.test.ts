import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AttendancePoint,
  DashboardAttention,
  DashboardOverview,
  SmsSettings,
  Subscription,
} from '@/lib/api';
import { toPaisa } from '@/lib/money/money';
import {
  buildKpis,
  buildNeeds,
  dateLine,
  dayParts,
  greeting,
  setupSteps,
  taka,
  upcoming,
  weekBars,
} from './model';

const attention = (over: Partial<DashboardAttention> = {}): DashboardAttention => ({
  date: '2026-12-12',
  holiday: null,
  weeklyOff: null,
  attendance: {
    classes: 10,
    marked: 7,
    missing: [
      { level: 9, section: 'B' },
      { level: 10, section: 'A' },
      { level: 10, section: 'B' },
    ],
  },
  galleryPending: 4,
  ...over,
});

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  status: 'active',
  plan_name: 'Standard',
  access_state: 'active',
  access_ends_at: '2026-12-18T00:00:00.000Z',
  grace_ends_at: null,
  days_remaining: 6,
  grace_days_remaining: 0,
  trial_started_at: null,
  trial_ends_at: null,
  subscription_started_at: null,
  current_period_started_at: null,
  current_period_ends_at: null,
  cancelled_at: null,
  ...over,
});

const overview = (over: Partial<DashboardOverview> = {}): DashboardOverview => ({
  quickStats: { students: 528, teachers: 13, events: 1 },
  announcements: [],
  events: [{ id: 1, title: 'Victory Day program', date: '2026-12-16', location: 'School field' }],
  examSchedule: [
    { name: 'Annual exam', start_date: '2026-12-01', end_date: '2026-12-20' },
    { name: 'Half yearly', start_date: '2026-06-01', end_date: '2026-06-10' },
  ],
  ...over,
});

const pt = (
  sort_date: string,
  present: number,
  absent = 0,
  run_awayed = 0,
  off: AttendancePoint['off'] = null,
): AttendancePoint => ({
  name: sort_date,
  present,
  absent,
  run_awayed,
  sort_date,
  off,
});

describe('overview model', () => {
  it('greets by the time of day and writes the date line', () => {
    assert.equal(greeting(new Date(2026, 11, 12, 8)), 'Good morning');
    assert.equal(greeting(new Date(2026, 11, 12, 14)), 'Good afternoon');
    assert.equal(greeting(new Date(2026, 11, 12, 19)), 'Good evening');
    assert.equal(dateLine(new Date(2026, 11, 12, 8)), 'Saturday, 12 December');
    assert.deepEqual(dayParts('2026-12-01T00:00:00.000Z'), {
      mon: 'DEC',
      dd: '01',
      short: '1 Dec',
    });
    assert.equal(taka(toPaisa(42500)), '৳42,500');
  });

  it('lists only what needs acting on', () => {
    const needs = buildNeeds({
      attention: attention(),
      sms: { estimatedSms: 180, message: null, selfHosted: false },
      billing: sub(),
    });
    assert.deepEqual(
      needs.map((n) => [n.key, n.count, n.sub]),
      [
        ['attendance', '3', '7 of 10 classes done'],
        ['sms', '180', 'Credits left for texts'],
        ['subscription', '6 days', 'Renew before 18 Dec'],
        ['gallery', '4', 'Waiting for your review'],
      ],
    );
    assert.equal(needs[3]!.href, '/gallery/pending');
  });

  it('drops rows that are fine, and attendance on a holiday', () => {
    assert.deepEqual(
      buildNeeds({
        attention: attention({ holiday: 'Victory Day', galleryPending: 0 }),
        sms: { estimatedSms: 5000, message: null, selfHosted: false },
        billing: sub({ days_remaining: 40 }),
      }),
      [],
    );
    assert.deepEqual(
      buildNeeds({
        sms: { estimatedSms: 3, message: null, selfHosted: true },
        billing: sub({ status: 'cancelled', days_remaining: 2 }),
      }),
      [],
    );
    const grace = buildNeeds({ billing: sub({ access_state: 'grace', grace_days_remaining: 1 }) });
    assert.deepEqual(
      grace.map((n) => [n.title, n.count, n.tone]),
      [['Subscription ended', '1 day', 'red']],
    );
  });

  it('says attendance is not taken instead of "0 of 0"', () => {
    const kpis = buildKpis({
      series: [pt('2026-12-11', 500, 20), pt('2026-12-12', 0)],
      today: '2026-12-12',
      attention: attention({ attendance: { classes: 10, marked: 0, missing: [] } }),
      feeToday: toPaisa(0),
      feeMonth: toPaisa(684200),
      overview: overview(),
    });
    assert.deepEqual(
      kpis.map((k) => [k.label, k.value, k.hint]),
      [
        ['Attendance', 'Not taken', 'Tap to take attendance'],
        ['Absent', '—', 'Not taken yet'],
        ['Fees today', '৳0', 'This month ৳6,84,200'],
        ['Events', '1', 'Next on 16 Dec'],
      ],
    );
  });

  it('shows the rate so far while classes are missing, and the holiday', () => {
    const series = [pt('2026-12-12', 455, 40, 5)];
    const [att, abs] = buildKpis({
      series,
      today: '2026-12-12',
      attention: attention(),
      overview: overview(),
    });
    assert.deepEqual([att!.value, att!.hint], ['91%', '7 of 10 classes so far']);
    assert.deepEqual([abs!.value, abs!.hint], ['45', '5 ran away']);
    const done = buildKpis({
      series,
      today: '2026-12-12',
      attention: attention({ attendance: { classes: 10, marked: 10, missing: [] } }),
      overview: overview(),
    });
    assert.equal(done[0]!.hint, '455 of 500 present');
    const hol = buildKpis({
      series: [],
      today: '2026-12-16',
      attention: attention({ holiday: 'Victory Day' }),
      overview: overview(),
    });
    assert.deepEqual([hol[0]!.value, hol[0]!.hint], ['Holiday', 'Victory Day']);
  });

  it('skips attendance on a weekly off day and says when classes are back', () => {
    const off = attention({ weeklyOff: 'Saturday' });
    assert.deepEqual(
      buildNeeds({ attention: off }).map((n) => n.key),
      ['gallery'],
    );
    const [att, abs] = buildKpis({
      series: [pt('2026-12-12', 0, 0, 0, 'weekly')],
      today: '2026-12-12',
      attention: off,
      overview: overview(),
      nextSchoolDay: 'Sunday',
    });
    assert.deepEqual([att!.value, att!.hint], ['Weekly off', 'Back on Sunday']);
    assert.deepEqual([abs!.value, abs!.hint], ['—', 'No school today']);
    const noNext = buildKpis({
      series: [],
      today: '2026-12-12',
      attention: off,
      overview: overview(),
    });
    assert.equal(noNext[0]!.hint, 'Saturday is an off day');
    // a make-up day: records exist, so the rate shows as on any school day
    const makeUp = buildKpis({
      series: [pt('2026-12-12', 450, 50)],
      today: '2026-12-12',
      attention: attention({
        weeklyOff: 'Saturday',
        attendance: { classes: 10, marked: 10, missing: [] },
      }),
      overview: overview(),
    });
    assert.equal(makeUp[0]!.value, '90%');
  });

  it('builds seven bars with off days and today', () => {
    const series = [
      pt('2026-12-05', 1),
      pt('2026-12-06', 93, 7),
      pt('2026-12-07', 95, 5),
      pt('2026-12-08', 92, 8),
      pt('2026-12-09', 94, 6),
      pt('2026-12-10', 90, 10),
      pt('2026-12-11', 0, 0, 0, 'weekly'),
      pt('2026-12-12', 91, 9, 0, 'weekly'),
    ];
    const bars = weekBars(series, '2026-12-12');
    assert.equal(bars.length, 7);
    assert.deepEqual(
      bars.map((b) => [b.day, b.rate]),
      [
        ['Sun', 93],
        ['Mon', 95],
        ['Tue', 92],
        ['Wed', 94],
        ['Thu', 90],
        ['Fri', null],
        ['Today', 91],
      ],
    );
    assert.equal(bars[5]!.level, 0);
    // closed days are "off"; a make-up day with records is not
    assert.deepEqual(
      bars.map((b) => b.off),
      [false, false, false, false, false, true, false],
    );
    const gap = weekBars([pt('2026-12-08', 0), pt('2026-12-09', 0, 0, 0, 'holiday')], '2026-12-12');
    assert.deepEqual(
      gap.map((b) => [b.rate, b.off]),
      [
        [null, false],
        [null, true],
      ],
    );
    assert.ok(bars[1]!.level > bars[4]!.level);
  });

  it('merges unfinished exams and events, soonest first', () => {
    const items = upcoming(overview(), new Date('2026-12-12T08:00:00Z'), 4);
    assert.deepEqual(
      items.map((i) => [i.title, i.sub, i.chip]),
      [
        ['Annual exam', '1 Dec to 20 Dec', 'Ongoing'],
        ['Victory Day program', 'School field', null],
      ],
    );
  });

  it('offers setup steps only for a school with no students', () => {
    assert.equal(setupSteps(overview()), null);
    const empty = overview({ quickStats: { students: 0, teachers: 2, events: 0 } });
    const steps = setupSteps(empty, {
      classes: [
        { class: 6, sections: ['A', 'B'] },
        { class: 7, sections: [] },
      ],
      sms: { is_active: true, send_to_absent: false } as SmsSettings,
    })!;
    assert.deepEqual(
      steps.map((s) => [s.key, s.done]),
      [
        ['classes', true],
        ['teachers', true],
        ['students', false],
        ['sms', false],
      ],
    );
    assert.equal(steps[0]!.sub, 'Done: 2 classes, 2 sections');
    assert.equal(steps[0]!.href, null);
    assert.deepEqual(steps[3]!.params, { tab: 'automatic' });

    // Loading or failed calls leave those steps open.
    const bare = setupSteps(empty)!;
    assert.deepEqual(
      bare.map((s) => s.done),
      [false, true, false, false],
    );
    const on = setupSteps(empty, {
      sms: { is_active: true, send_to_absent: true } as SmsSettings,
    })!;
    assert.equal(on[3]!.done, true);
  });
});
