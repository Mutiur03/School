import { denied, describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { FIXTURE_YEAR } from '../../test/two-schools.fixture.js';

// HTTP contract for /api/attendance (marks, stats, sms, monthly sheet PDF). The fixture gives each
// school one student enrolled in class 6, section A, FIXTURE_YEAR.
const CLASS = 6;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const mark = (studentId: number, status: string) => ({ studentId, date: today, status });

describeHttp('attendance (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  const roles = ['adminA', 'teacherA'] as ('adminA' | 'teacherA')[];

  test('roles: admin and teacher only, own school only', async () => {
    await run(w, [
      ...denied('get', '/api/attendance', roles),
      ...denied('get', '/api/attendance/today', roles),
      ...denied('post', '/api/attendance', roles),
      ...denied('get', '/api/attendance/stats', roles),
      ...denied('post', '/api/attendance/sms', roles),
      ...denied('get', '/api/attendance/sheets', roles),
    ]);
  });

  test('legacy paths are gone', async () => {
    await run(w, [
      { method: 'get', path: '/api/attendance/getAttendence', as: 'adminA', expect: 404 },
      {
        method: 'post',
        path: '/api/attendance/addAttendence',
        as: 'adminA',
        body: {},
        expect: 404,
      },
      {
        method: 'post',
        path: '/api/attendance/save-and-send',
        as: 'adminA',
        body: {},
        expect: 404,
      },
      { method: 'post', path: '/api/attendance/send-sms', as: 'adminA', body: {}, expect: 404 },
      { method: 'get', path: '/api/attendance/getStats', as: 'adminA', expect: 404 },
      { method: 'get', path: '/api/attendance/sheet/download', as: 'adminA', expect: 404 },
    ]);
  });

  test('validation: bad query strings and bodies → 400', async () => {
    const q = `year=${FIXTURE_YEAR}&level=${CLASS}&section=A`;
    await run(w, [
      { method: 'get', path: '/api/attendance?month=12', as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/attendance?foo=1', as: 'adminA', expect: 400 },
      { method: 'get', path: `/api/attendance/stats?${q}`, as: 'adminA', expect: 400 }, // no date
      {
        method: 'get',
        path: `/api/attendance/stats?${q}&date=5-3-2026`,
        as: 'adminA',
        expect: 400,
      },
      { method: 'get', path: `/api/attendance/sheets?${q}&month=13`, as: 'adminA', expect: 400 },
      {
        method: 'get',
        path: `/api/attendance/sheets?${q}&month=3&monthIndex=1`,
        as: 'adminA',
        expect: 400,
      },
      { method: 'post', path: '/api/attendance', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminA',
        body: { records: [mark(w.fx.a.student.id, 'late')] },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminA',
        body: { records: [], date: today }, // legacy flat save-and-send fields
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/attendance/sms',
        as: 'adminA',
        body: { date: today },
        expect: 400,
      },
    ]);
  });

  test('save → list → update → stats → sms, scoped to the school', async () => {
    const a = w.fx.a.student.id;
    const cls = { date: today, level: CLASS, section: 'A', year: FIXTURE_YEAR };

    await run(w, [
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminA',
        body: { records: [mark(a, 'present')] },
        expect: 201,
        check: (b) => expect(b.data).toEqual({ processed: 1, present: 1, absent: 0 }),
      },
      {
        method: 'get',
        path: '/api/attendance',
        as: 'adminA',
        expect: 200,
        check: (b) => {
          const row = b.data.find((r: any) => r.student_id === a && r.date === today);
          expect(row).toMatchObject({
            status: 'present',
            send_msg: false,
            school_id: w.fx.a.schoolId,
          });
        },
      },
      // changing the status updates the same row
      {
        method: 'post',
        path: '/api/attendance',
        as: 'teacherA',
        body: { records: [mark(a, 'absent')] },
        expect: 201,
        check: (b) => expect(b.data).toEqual({ processed: 1, present: 0, absent: 1 }),
      },
      // a mark that started from "present" is refused: it is "absent" by now
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminA',
        body: { records: [{ ...mark(a, 'run-awayed'), base: 'present' }] },
        expect: 201,
        check: (b) =>
          expect(b.data).toEqual({ processed: 0, present: 0, absent: 0, conflicts: [a] }),
      },
      {
        method: 'get',
        path: '/api/attendance',
        as: 'adminA',
        expect: 200,
        check: (b) =>
          expect(b.data.filter((r: any) => r.student_id === a && r.date === today)).toHaveLength(1),
      },
      {
        method: 'get',
        path: `/api/attendance/stats?date=${today}&level=${CLASS}&section=A&year=${FIXTURE_YEAR}`,
        as: 'adminA',
        // also shows the refused save above changed nothing
        expect: 200,
        check: (b) =>
          expect(b.data).toEqual({
            present: 0,
            absent: 1,
            runAwayed: 0,
            sms: { successful: 0, failed: 0, pending: 0 },
          }),
      },
      // the fixture student has no guardian phone: nothing to send, nothing spent
      {
        method: 'post',
        path: '/api/attendance/sms',
        as: 'adminA',
        body: cls,
        expect: 201,
        check: (b) =>
          expect(b.data).toEqual({ message: 'No messages to send based on current SMS settings.' }),
      },
      // save + sms in one call
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminA',
        body: { records: [mark(a, 'absent')], sms: cls },
        expect: 201,
        check: (b) =>
          expect(b.data).toMatchObject({
            processed: 1,
            absent: 1,
            smsError: null,
            sms: expect.any(Object),
          }),
      },
      // the class picker sees class 6 A as done today (the fixture enrolls in FIXTURE_YEAR only)
      {
        method: 'get',
        path: '/api/attendance/today',
        as: 'teacherA',
        expect: 200,
        check: (b) => {
          expect(b.data.date).toBe(today);
          if (today.startsWith(`${FIXTURE_YEAR}-`))
            expect(b.data.classes).toContainEqual({ level: CLASS, section: 'A', done: true });
        },
      },
      {
        method: 'get',
        path: '/api/attendance/today',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data.classes.some((c: any) => c.done)).toBe(false),
      },
      // school B sees none of it, and cannot touch school A's students
      {
        method: 'get',
        path: '/api/attendance',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data.some((r: any) => r.student_id === a)).toBe(false),
      },
      {
        method: 'post',
        path: '/api/attendance',
        as: 'adminB',
        host: 'b',
        body: { records: [mark(a, 'present')] },
        expect: 400,
        check: (b) => expect(b.message).toBe('Unknown student in records'),
      },
    ]);
  });

  test('monthly sheet downloads as a PDF', async () => {
    const [y, m] = today.split('-').map(Number) as [number, number];
    await run(w, [
      {
        method: 'get',
        path: `/api/attendance/sheets?year=${y}&month=${m}&level=${CLASS}&section=A`,
        as: 'adminA',
        expect: 200,
        binary: true,
      },
    ]);
  });
});
