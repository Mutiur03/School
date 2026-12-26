import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseAppUsageSummary,
  type AppUsagePerson,
  type AppUsageSummary,
} from '@/lib/api/app-usage';
import {
  axisOf,
  barLabel,
  chartBars,
  dayTitle,
  duration,
  initials,
  installAnswer,
  installedWhen,
  lastUsed,
  peopleAnswer,
  personFacts,
  statusRows,
  unknownNote,
  updatedAgo,
  versionAnswer,
} from './model';

const days = Array.from({ length: 28 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
  const off = [5, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  return { day: d, people: off ? 60 : 260, before: null, off };
});
days[27] = { day: '2026-12-13', people: 286, before: null, off: false };

const summary = (o: Partial<AppUsageSummary> = {}): AppUsageSummary =>
  parseAppUsageSummary({
    updatedAt: '2026-12-13T06:00:00.000Z',
    today: '2026-12-13',
    countingSince: '2026-11-01',
    totals: {
      phones: 412,
      peopleToday: 286,
      appToday: 231,
      webToday: 55,
      newThisMonth: 38,
      cantOpen: 10,
    },
    days,
    usualSchoolDay: 268,
    monthAgoSchoolDay: 241,
    schools: [],
    roles: { student: 291, teacher: 108, admin: 13 },
    newRoles: { student: 30, teacher: 6, admin: 2 },
    versions: { upToDate: 268, updateWaiting: 101, cantOpen: 10, unknown: 33 },
    downloadUrl: 'https://u.test/a.apk',
    todayUsers: [],
    idlePhones: { total: 0, list: [] },
    filters: { range: 28 },
    retention: { thisWeek: 0, lastWeek: 0, returning: 0, quiet: { total: 0, list: [] } },
    hours: Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)),
    webUsers: { total: 0, list: [] },
    newest: [],
    cantOpen: [],
    ...o,
  });

const person = (o: Partial<AppUsagePerson> = {}): AppUsagePerson => ({
  id: 1,
  userRole: 'teacher',
  userId: 2,
  name: 'Rahima Akter',
  role: 'Teacher',
  school: 'LBPHS',
  phone: 'Samsung Galaxy A05',
  os: 'Android 14',
  status: 'cantOpen',
  build: 151,
  firstSeenAt: '2026-03-02T04:00:00.000Z',
  lastSeenAt: '2026-12-10T04:00:00.000Z',
  lastWebDay: '2026-12-13',
  usedWebToday: true,
  ...o,
});

describe('answers', () => {
  it('reads like the mockup on a normal day', () => {
    const s = summary();
    assert.equal(
      peopleAnswer(s),
      'About 270 people on a school day, up from 240 a month ago. Most use the phone app.',
    );
    assert.equal(
      installAnswer(s),
      '412 phones in all. 38 were added this month, most of them by students.',
    );
    assert.equal(
      versionAnswer(s),
      "Most are up to date. 10 people can't open the app until they reinstall.",
    );
    assert.equal(
      unknownNote(s),
      "33 more phones haven't opened the app since we started counting, so their version isn't known yet.",
    );
  });

  it('first day', () => {
    const s = summary({ countingSince: '2026-12-13' });
    assert.equal(peopleAnswer(s), '286 people today. Daily numbers build up from here.');
    assert.equal(installAnswer(s), '412 phones have it. New installs are counted from today.');
    assert.equal(versionAnswer(s), 'Phones show their version once they open the new app.');
    assert.equal(unknownNote(s), "33 phones haven't opened the new app yet.");
    const rows = statusRows(
      summary({
        countingSince: '2026-12-13',
        versions: { upToDate: 61, updateWaiting: 0, cantOpen: 0, unknown: 351 },
      }),
    );
    assert.equal(rows[1]!.note, 'Shows once they open the app.');
  });

  it('nobody blocked, nobody waiting', () => {
    const s = summary({ versions: { upToDate: 5, updateWaiting: 0, cantOpen: 0, unknown: 0 } });
    assert.equal(versionAnswer(s), 'Everyone is up to date.');
    assert.equal(unknownNote(s), '');
  });
});

describe('chart', () => {
  it('scales to the peak and puts the usual-day line under it', () => {
    const { bars, avg } = chartBars(summary());
    assert.equal(bars.length, 28);
    assert.ok(bars.every((b) => b.h > 0 && b.h <= 1));
    assert.ok(avg !== null && avg > 0.6 && avg < 0.9);
    assert.deepEqual(barLabel(bars[27]!, '2026-12-13'), {
      title: 'Today, Sun 13 Dec',
      value: '286 people',
    });
    const fri = bars.find((b) => b.day === '2026-12-11')!;
    assert.equal(barLabel(fri, '2026-12-13').value, '60 people, school closed');
  });
  it('days before counting started read "not counted yet"', () => {
    const s = summary({ days: [{ day: '2026-12-01', people: null, before: null, off: false }] });
    assert.equal(barLabel(chartBars(s).bars[0]!, '2026-12-13').value, 'not counted yet');
  });
});

describe('people', () => {
  it('times and initials', () => {
    assert.equal(dayTitle('2026-12-11', '2026-12-13'), 'Fri 11 Dec');
    assert.equal(installedWhen('2026-12-12T20:00:00.000Z', '2026-12-13'), 'Today'); // 2 AM Dhaka
    assert.equal(installedWhen('2026-12-12T10:00:00.000Z', '2026-12-13'), 'Yesterday');
    assert.equal(installedWhen('2026-12-10T10:00:00.000Z', '2026-12-13'), '10 Dec');
    assert.equal(lastUsed('2026-12-10T10:00:00.000Z', '2026-12-13'), '3 days ago');
    assert.equal(initials('Rahima Akter'), 'RA');
    assert.equal(initials('rupsha_admin'), 'RU');
    assert.equal(
      updatedAgo('2026-12-13T06:00:00.000Z', Date.parse('2026-12-13T06:02:30.000Z')),
      'updated 2 minutes ago',
    );
  });
  it('person facts', () => {
    assert.deepEqual(personFacts(person(), '2026-12-13'), [
      { l: 'Phone', v: 'Samsung Galaxy A05' },
      { l: 'App version', v: 'Build 151' },
      { l: 'Last used', v: '3 days ago' },
      { l: 'Also uses', v: 'The website, today' },
    ]);
    assert.equal(
      personFacts(person({ usedWebToday: false, lastWebDay: null }), '2026-12-13')[3]!.v,
      'Only the app',
    );
  });
});

describe('parseAppUsageSummary', () => {
  it('drops a download link that is not https', () => {
    assert.equal(summary({ downloadUrl: 'http://x.test/a.apk' }).downloadUrl, null);
  });
  it('fills gaps with zeros', () => {
    const s = parseAppUsageSummary({});
    assert.equal(s.totals.phones, 0);
    assert.deepEqual(s.days, []);
  });
});

it('duration: minutes as 45m, 1h 20m, 2h, nothing for zero', () => {
  assert.equal(duration(0), '');
  assert.equal(duration(45), '45m');
  assert.equal(duration(80), '1h 20m');
  assert.equal(duration(120), '2h');
});

describe('chart scale', () => {
  it('has round lines and never cuts the tallest bar', () => {
    assert.deepEqual(axisOf(1126).ticks, [0, 500, 1000]);
    assert.deepEqual(axisOf(0).ticks, [0, 1]);
    for (const peak of [1, 3, 7, 49, 286, 5214]) {
      const { top, ticks } = axisOf(peak);
      assert.ok(top >= peak);
      assert.ok(ticks.length >= 2 && ticks.length <= 5, `${peak}: ${ticks.join()}`);
      assert.ok(ticks.every(Number.isInteger));
    }
  });
});
