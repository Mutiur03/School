import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseActivityItem } from '@/lib/api/activity';
import {
  activeFilters,
  byDay,
  changeTabs,
  dayHeading,
  detailOf,
  deviceText,
  failedAdvice,
  failedText,
  joinRepeats,
  NO_FILTERS,
  placeText,
  rangeText,
  repeatText,
  timeOf,
  toQuery,
  triesText,
  whenText,
  whoOf,
} from './model';

const NOW = '2026-12-24';
const item = (over: object = {}) =>
  parseActivityItem({
    id: 1,
    at: '2026-12-24T09:41:00.000Z',
    first_at: null,
    tries: 1,
    actor: { role: 'teacher', id: 4, name: 'Nasrin Akter' },
    area: 'marks',
    action: 'changed',
    title: 'Saved marks',
    detail: 'Class Nine A · Mathematics',
    client: 'native',
    device: { os: 'Android 15', name: 'Samsung A15' },
    location: 'Dhaka, Bangladesh',
    ...over,
  });
const failed = (over: object = {}) =>
  item({
    action: 'failed',
    area: 'sign_in',
    actor: { role: 'unknown', id: null, name: null },
    detail: 'Admin login office.lmhs',
    first_at: '2026-12-24T06:44:00.000Z',
    at: '2026-12-24T06:48:00.000Z',
    tries: 4,
    ...over,
  });

describe('times and days, in Dhaka', () => {
  it('shows the clock and groups by the Dhaka day', () => {
    assert.equal(timeOf('2026-12-24T09:41:00.000Z'), '3:41 PM');
    assert.equal(timeOf('2026-12-24T18:05:00.000Z'), '12:05 AM');
    const days = byDay([
      item({ at: '2026-12-23T19:00:00.000Z' }),
      item({ at: '2026-12-23T17:00:00.000Z' }),
    ]);
    assert.deepEqual(
      days.map((d) => d.day),
      ['2026-12-24', '2026-12-23'],
    );
  });

  it('headings', () => {
    assert.equal(dayHeading('2026-12-24', NOW), 'Today, Thursday 24 December');
    assert.equal(dayHeading('2026-12-24', NOW, true), 'Today');
    assert.equal(dayHeading('2026-12-23', NOW, true), 'Wednesday 23 December');
    assert.equal(dayHeading('2025-12-31', NOW), 'Wednesday 31 December 2025');
  });

  it('when, with the span of repeated tries', () => {
    assert.equal(whenText(item()), '24 Dec 2026, 3:41 PM');
    assert.equal(whenText(failed(), false), '12:44 to 12:48 PM');
    assert.equal(
      whenText(failed({ first_at: '2026-12-24T05:58:00.000Z' }), false),
      '11:58 AM to 12:48 PM',
    );
    assert.equal(whenText(item({ at: 'x' })), '–');
  });
});

describe('who, what and where', () => {
  it('names people, visitors and nobody', () => {
    assert.deepEqual(whoOf(item()), { name: 'Nasrin Akter', role: 'Teacher' });
    assert.equal(whoOf(failed()).name, 'Not signed in');
    assert.equal(whoOf(item({ actor: { role: 'public' } })).role, 'Public form');
    assert.equal(whoOf(item({ actor: { role: 'admin', name: null } })).name, 'A deleted admin');
  });

  it('failed sign-ins', () => {
    assert.equal(detailOf(failed()), 'Admin login office.lmhs · wrong password · 4 tries');
    assert.equal(failedText(failed()), 'Someone tried the admin login office.lmhs');
    assert.equal(triesText(failed()), '4, wrong password');
    assert.match(failedAdvice(failed(), false)!, /your office/);
    const none = failed({ detail: 'Admin login that doesn’t exist', tries: 1 });
    assert.equal(detailOf(none), 'Admin login that doesn’t exist');
    assert.equal(failedText(none), 'Someone tried an admin login that doesn’t exist');
    assert.equal(failedAdvice(none, false), null);
    assert.equal(failedAdvice(item(), false), null);
  });

  it('device and place', () => {
    assert.equal(deviceText(item()), 'Android app, Samsung A15');
    assert.equal(
      deviceText(item({ client: 'web', device: { browser: 'Chrome', os: 'Windows' } })),
      'Web, Chrome on Windows',
    );
    assert.equal(deviceText(item({ client: 'web', device: null })), 'Web');
    assert.equal(placeText(item()), 'Near Dhaka, Bangladesh');
    assert.equal(placeText(item({ location: null })), 'Unknown');
  });
});

describe('filters', () => {
  it('start at the last 7 days, today included', () => {
    assert.deepEqual(toQuery(NO_FILTERS, ' ', NOW), {
      search: undefined,
      who: undefined,
      area: undefined,
      action: undefined,
      school: undefined,
      from: '2026-12-18',
      to: '2026-12-24',
    });
    assert.equal(activeFilters(NO_FILTERS), 0);
  });

  it('picked dates, half typed ones left out', () => {
    const f = { ...NO_FILTERS, dates: 'pick' as const, from: '2026-12-01', to: '202' };
    const q = toQuery(f, 'roll 12', NOW);
    assert.equal(q.from, '2026-12-01');
    assert.equal(q.to, undefined);
    assert.equal(q.search, 'roll 12');
    assert.equal(activeFilters(f), 1);
  });

  it('count line', () => {
    assert.equal(rangeText(1, 25, 11, 1214), '1 to 11 of 1,214 entries');
    assert.equal(rangeText(2, 25, 1, 26), '26 to 26 of 26 entries');
  });
});

it('changeTabs: only the lists that have rows', () => {
  assert.deepEqual(changeTabs(null), []);
  const row = { label: 'CQ', before: '41', after: '47' };
  const tabs = changeTabs({ changed: [{ ...row, who: 'Ayesha' }], first: [], counts: [] });
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0]!.people, true);
});

describe('repeated entries', () => {
  it('joins neighbours that say the same thing, and keeps every entry', () => {
    const list = [
      item({ id: 3, at: '2026-12-24T09:41:00.000Z' }),
      item({ id: 2, at: '2026-12-24T09:40:00.000Z' }),
      item({ id: 1, at: '2026-12-24T09:39:00.000Z', detail: 'Class Ten' }),
      item({ id: 0, at: '2026-12-24T09:38:00.000Z' }),
    ];
    const groups = joinRepeats(list);
    assert.deepEqual(
      groups.map((g) => [g.item.id, ...g.more.map((m) => m.id)]),
      [[3, 2], [1], [0]],
    );
    assert.equal(repeatText(groups[0]!), '2 times since 3:40 PM');
    assert.equal(repeatText(groups[1]!), '');
  });

  it('the signed-in super admin is "You"; the same id in another role is not', () => {
    const boss = item({ actor: { role: 'super_admin', id: 4, name: 'Boss' } });
    assert.equal(whoOf(boss, 4).name, 'You');
    assert.equal(whoOf(boss, 5).name, 'Boss');
    assert.equal(whoOf(item(), 4).name, 'Nasrin Akter');
  });
});
