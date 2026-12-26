import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AttendanceStudent } from '@/lib/api/attendance';
import {
  offDayView,
  applyToggle,
  attendanceSmsEstimate,
  buildMaps,
  buildSavePayload,
  dayStats,
  draftKey,
  filterRows,
  markCell,
  markRestPresent,
  parseDraft,
  parseStoredClass,
  clockTime,
  conflicted,
  liveEdits,
  NO_MARKS,
  settle,
  withEdits,
  presentShare,
  reviewSmsLine,
  reviewSummary,
  rollCallSummary,
  sheetDays,
  rollCallQueue,
  serializeDraft,
  setAll,
  tapMakesPresent,
} from './model';

const st = (id: number, available = true): AttendanceStudent => ({
  id,
  name: `S${id}`,
  class: 9,
  section: 'A',
  roll: id,
  enrollment_id: id,
  login_id: String(1000 + id),
  available,
  has_phone: true,
});
const students = [st(1), st(2), st(3), st(4, false)];
const { attendance: saved } = buildMaps(
  [
    { id: 1, student_id: 1, date: '2026-10-18', status: 'present', send_msg: false },
    { id: 2, student_id: 3, date: '2026-10-18', status: 'run-awayed', send_msg: true },
    { id: 3, student_id: 2, date: '2026-09-30', status: 'present', send_msg: false },
  ],
  2026,
  9,
);

describe('attendance model', () => {
  it('maps only the selected month', () => {
    assert.deepEqual(saved, { '1-18': 'present', '3-18': 'run-awayed' });
  });
  it('drops edits that equal the saved value and never touches run-awayed', () => {
    let e = applyToggle({}, saved, 2, 18, true);
    assert.deepEqual(e, { '2-18': 'present' });
    e = applyToggle(e, saved, 2, 18, false);
    assert.deepEqual(e, {});
    assert.deepEqual(applyToggle({}, saved, 3, 18, true), {});
    assert.deepEqual(applyToggle({}, saved, 1, 18, false), { '1-18': 'absent' });
  });
  it('counts unmarked separately and skips inactive students', () => {
    assert.deepEqual(dayStats(students, {}, saved, 18), {
      total: 3,
      present: 1,
      absent: 0,
      runAwayed: 1,
      notMarked: 1,
    });
  });
  it('mark-all skips run-awayed and inactive', () => {
    assert.deepEqual(setAll(students, {}, saved, 18, true), { '2-18': 'present' });
  });
  it('saves every student, unmarked as absent, keeping run-awayed', () => {
    const p = buildSavePayload(students, withEdits(NO_MARKS, { '2-18': 'present' }, saved), saved, {
      year: 2026,
      month: 9,
      day: 18,
      level: 9,
      section: 'A',
    });
    // Only student 2 was marked here (from nothing); base = status leaves the others as saved.
    assert.deepEqual(
      p.records.map((r) => r.base),
      ['present', null, 'run-awayed', 'absent'],
    );
    assert.equal(p.date, '2026-10-18');
    assert.deepEqual(
      p.records.map((r) => r.status),
      ['present', 'present', 'run-awayed', 'absent'],
    );
    assert.ok(!('school_id' in p));
  });
});

describe('someone else saves the same class meanwhile', () => {
  // Marked here: 1 absent (was present), 2 present (nothing saved).
  const mine = withEdits(NO_MARKS, { '1-18': 'absent', '2-18': 'present' }, saved);

  it('is a conflict only where the saved status moved to something else', () => {
    const ids = (now: typeof saved) => conflicted(students, mine, now, 18).map((s) => s.id);
    assert.deepEqual(ids(saved), []);
    assert.deepEqual(ids({ ...saved, '2-18': 'absent' }), [2]);
    assert.deepEqual(ids({ ...saved, '2-18': 'present' }), []);
    // Ran away always stays.
    assert.deepEqual(ids({ ...saved, '2-18': 'run-awayed' }), []);
    assert.deepEqual(liveEdits(mine.edits, { ...saved, '2-18': 'run-awayed' }), {
      '1-18': 'absent',
    });
  });

  it('marking another student keeps the conflict', () => {
    const now = { ...saved, '2-18': 'absent' as const };
    const next = withEdits(mine, { ...mine.edits, '4-18': 'present' }, now);
    assert.deepEqual(
      conflicted(students, next, now, 18).map((s) => s.id),
      [2],
    );
  });

  it('settles either way', () => {
    const now = { ...saved, '2-18': 'absent' as const };
    const theirs = settle(mine, [2], false, now, 18);
    assert.deepEqual(theirs.edits, { '1-18': 'absent' });
    const kept = settle(mine, [2], true, now, 18);
    assert.deepEqual(kept.edits, mine.edits);
    assert.equal(kept.bases['2-18'], 'absent');
    assert.deepEqual(conflicted(students, kept, now, 18), []);
  });
});

describe('attendance sms estimate', () => {
  const settings = {
    is_active: true,
    send_to_present: false,
    send_to_absent: true,
    send_to_run_awayed: true,
    present_template: 'P {student_name}',
    absent_template: 'A {student_name}',
    run_awayed_template: 'R {student_name}',
    sms_balance: 5,
    school_name: 'X',
  };
  const seg = (t: string) => t.length;
  const mark18 = { ...saved };

  it('counts unmarked-as-absent, skips sent, inactive and no-phone students', () => {
    // day 18 saved: s1 present (not texted), s3 run-awayed (texted). s2 unmarked = absent.
    const sent = { '3-18': true };
    const r = attendanceSmsEstimate(students, {}, mark18, sent, settings, '2026-10-18', 18, seg);
    // s1 present -> not wanted; s2 absent -> "A S2" (4); s3 sent; s4 inactive.
    assert.deepEqual(r, { count: 1, cost: 4 });
    const noPhone = [{ ...st(2), has_phone: false }];
    assert.equal(
      attendanceSmsEstimate(noPhone, {}, {}, {}, settings, '2026-10-18', 18, seg).count,
      0,
    );
    assert.equal(
      attendanceSmsEstimate(
        students,
        {},
        mark18,
        {},
        { ...settings, is_active: false },
        '2026-10-18',
        18,
        seg,
      ).cost,
      0,
    );
  });
  it('follows unsaved edits', () => {
    const edits = { '1-18': 'absent' as const };
    const r = attendanceSmsEstimate(
      students,
      edits,
      mark18,
      { '3-18': true },
      settings,
      '2026-10-18',
      18,
      seg,
    );
    assert.equal(r.count, 2);
  });
  it('parses the remembered class', () => {
    const classes = [0, 6, 9];
    assert.equal(parseStoredClass('9', classes), 9);
    assert.equal(parseStoredClass('0', classes), 0);
    assert.equal(parseStoredClass('5', classes), null);
    assert.equal(parseStoredClass(null, classes), null);
    assert.equal(parseStoredClass('', classes), null);
  });
});

describe('attendance phone flow', () => {
  const day = 18;
  it('keeps an explicit absent apart from not marked', () => {
    assert.deepEqual(markCell({}, {}, 2, day, 'absent'), { '2-18': 'absent' });
    assert.deepEqual(markCell({ '1-18': 'absent' }, saved, 1, day, 'present'), {});
    assert.deepEqual(markCell({}, saved, 3, day, 'present'), {});
  });
  it('a tap marks present unless already present', () => {
    assert.equal(tapMakesPresent(null), true);
    assert.equal(tapMakesPresent('absent'), true);
    assert.equal(tapMakesPresent('present'), false);
  });
  it('marks only unmarked, active, non-run-awayed students present', () => {
    const edits = markCell({}, saved, 2, day, 'absent');
    const next = markRestPresent(students, edits, saved, day);
    // 1 is already present (saved), 2 stays absent, 3 ran away, 4 inactive.
    assert.deepEqual(next, { '2-18': 'absent' });
    const fresh = markRestPresent(students, {}, {}, day);
    assert.deepEqual(fresh, { '1-18': 'present', '2-18': 'present', '3-18': 'present' });
  });
  it('filters rows by status', () => {
    const edits = markCell({}, saved, 2, day, 'absent');
    assert.deepEqual(
      filterRows(students, edits, saved, day, 'absent').map((s) => s.id),
      [2],
    );
    assert.deepEqual(
      filterRows(students, {}, saved, day, 'unmarked').map((s) => s.id),
      [2],
    );
    assert.equal(filterRows(students, {}, saved, day, 'all').length, 4);
  });
  it('roll call skips inactive and run-awayed students', () => {
    assert.deepEqual(
      rollCallQueue(students, {}, saved, day).map((s) => s.id),
      [1, 2],
    );
  });
  it('review counts unmarked as absent after save', () => {
    const r = reviewSummary(students, {}, saved, day);
    assert.equal(r.present, 1);
    assert.equal(r.runAwayed, 1);
    assert.deepEqual(
      r.unmarked.map((s) => s.id),
      [2],
    );
    assert.equal(r.absentAfterSave, 1);
  });
  it('restores a draft, dropping bad, stale and locked marks', () => {
    const iso = '2026-10-18';
    assert.equal(draftKey(9, 'A'), 'attendance-draft-9A');
    assert.deepEqual(parseDraft('not json', students, saved, day, iso), NO_MARKS);
    assert.deepEqual(parseDraft('[1]', students, saved, day, iso), NO_MARKS);
    const draft = { date: iso, p: [1, 3, 4, 9], a: [2, 'x'] };
    // 1 equals saved, 3 is run-awayed (locked), 4 is inactive, 9 is unknown: all dropped.
    assert.deepEqual(parseDraft(JSON.stringify(draft), students, saved, day, iso), {
      edits: { '2-18': 'absent' },
      bases: { '2-18': null },
    });
    // A draft from another day is ignored.
    assert.deepEqual(
      parseDraft(JSON.stringify({ ...draft, date: '2026-10-17' }), students, saved, day, iso),
      NO_MARKS,
    );
    // Round trip; marks of other days are left out.
    const edits = { '2-18': 'absent', '5-18': 'present', '2-17': 'present' } as const;
    assert.equal(
      serializeDraft({ edits, bases: {} }, day, iso),
      '{"date":"2026-10-18","p":[5],"a":[2]}',
    );
    // The status a mark started from survives, so a later save still sees the conflict.
    const marks = withEdits(NO_MARKS, { '1-18': 'absent' }, saved);
    const raw = serializeDraft(marks, day, iso);
    assert.deepEqual(parseDraft(raw, students, saved, day, iso), marks);
  });
});

describe('attendance on a weekly off day', () => {
  const offDay = { name: 'Saturday', back: 'Sunday' };
  const students = [{ id: 2 }, { id: 5 }];
  const base = { offDay, anyway: false, students, saved: {}, edits: {}, day: 12 };

  it('shows the off-day card until someone chooses to take attendance', () => {
    assert.equal(offDayView({ ...base, offDay: null }), null);
    assert.equal(offDayView(base), 'off');
    assert.equal(offDayView({ ...base, anyway: true }), 'makeup');
  });

  it('never hides marks that already exist for today', () => {
    assert.equal(offDayView({ ...base, saved: { '5-12': 'present' } }), 'recorded');
    assert.equal(offDayView({ ...base, edits: { '2-12': 'absent' } }), 'recorded');
    // another day's marks do not count
    assert.equal(offDayView({ ...base, saved: { '5-11': 'present' } }), 'off');
  });
});

describe('month sheet', () => {
  it('shows up to today in the current month, all of a past month, none of a future one', () => {
    const now = new Date(2026, 11, 12);
    assert.deepEqual(
      sheetDays(2026, 11, now),
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
    assert.equal(sheetDays(2026, 10, now).length, 30);
    assert.equal(sheetDays(2025, 1, now).length, 28);
    assert.deepEqual(sheetDays(2027, 0, now), []);
  });

  it('counts ran away as present and skips unmarked days', () => {
    const saved = {
      '1-1': 'present',
      '1-2': 'absent',
      '1-3': 'run-awayed',
      '1-5': 'present',
    } as const;
    assert.equal(presentShare(saved, 1, [1, 2, 3, 4, 5]), '75%');
    assert.equal(presentShare(saved, 2, [1, 2, 3]), '–');
  });
});

describe('rollCallSummary', () => {
  it('names skipped students only when there are some', () => {
    assert.equal(rollCallSummary({ present: 28, absent: 3, unmarked: 0 }), '28 present, 3 absent');
    assert.equal(
      rollCallSummary({ present: 20, absent: 2, unmarked: 9 }),
      '20 present, 2 absent, 9 skipped',
    );
  });
});

describe('saved banner and review text', () => {
  it('writes a 12-hour clock time', () => {
    assert.equal(clockTime(new Date(2026, 11, 12, 9, 4)), '9:04 AM');
    assert.equal(clockTime(new Date(2026, 11, 12, 13, 42)), '1:42 PM');
    assert.equal(clockTime(new Date(2026, 11, 12, 0, 5)), '12:05 AM');
    assert.equal(clockTime(new Date(2026, 11, 12, 12, 0)), '12:00 PM');
  });

  it('names guardians, credits and the balance', () => {
    assert.equal(
      reviewSmsLine(4, 8, 1240),
      'Texts about 4 guardians, about 8 credits. Balance 1,240.',
    );
    assert.equal(
      reviewSmsLine(1, 2, 1),
      'Texts about 1 guardian, about 2 credits. Balance 1. Not enough credits.',
    );
    assert.equal(reviewSmsLine(3, 3, null), 'Texts about 3 guardians, about 3 credits.');
    assert.equal(reviewSmsLine(0, 0, 50), 'No texts for this save.');
  });
});
