import { jest } from '@jest/globals';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA } from '@nestjs/common/constants.js';
import type { ActivityEntry, ActivityPage, ActivityPerson } from '@school/shared-schemas';
import { AppModule } from '../../app.module.js';
import { ACTIVITY, NO_ACTIVITY } from '../../common/activity/activity.decorator.js';
import { prisma } from '../../config/prisma.js';
import { runWithRlsContext } from '../../config/rlsContextStore.js';
import { asSuperAdmin } from '../../test/http-test.js';
import {
  call,
  denied,
  describeHttp,
  run,
  setupWorld,
  teardownWorld,
  type Host,
  type Who,
  type World,
} from '../../test/http-world.js';
import { ActivityRecorder } from './activity.recorder.js';

/** Every controller class the app registers, through every imported module. */
const controllersOf = (mod: any, seen = new Set<any>()): any[] => {
  const target = mod?.module ?? mod?.forwardRef?.() ?? mod;
  if (!target || seen.has(target)) return [];
  seen.add(target);
  const meta = (key: string): any[] => [
    ...(Reflect.getMetadata(key, target) ?? []),
    ...(mod[key] ?? []),
  ];
  return [
    ...meta(MODULE_METADATA.CONTROLLERS),
    ...meta(MODULE_METADATA.IMPORTS).flatMap((m) => controllersOf(m, seen)),
  ];
};

describe('every write handler is recorded', () => {
  const writes = controllersOf(AppModule).flatMap((controller) =>
    Object.getOwnPropertyNames(controller.prototype)
      .map((name) => ({
        name: `${controller.name}.${name}`,
        handler: controller.prototype[name] as object,
      }))
      .filter(({ handler }) => {
        if (typeof handler !== 'function') return false;
        const method = Reflect.getMetadata(METHOD_METADATA, handler);
        return method !== undefined && method !== RequestMethod.GET;
      }),
  );
  const marked = (key: string, handler: object) => Reflect.getMetadata(key, handler) !== undefined;

  it('has @Activity() or @NoActivity(), never both', () => {
    expect(writes.length).toBeGreaterThan(150);
    const wrong = writes.filter(
      ({ handler }) => marked(ACTIVITY, handler) === marked(NO_ACTIVITY, handler),
    );
    expect(wrong.map((w) => w.name)).toEqual([]);
  });
});

describeHttp('activity (http)', () => {
  let w: World;

  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await asSuperAdmin(async () =>
      prisma.activity_logs.deleteMany({
        where: {
          OR: [
            { school_id: { in: [w.fx.a.schoolId, w.fx.b.schoolId] } },
            { school_id: null, actor_role: 'super_admin', actor_id: w.superAdminId },
          ],
        },
      }),
    );
    await teardownWorld(w);
  });

  const list = async (who: Who, host: Host = 'a', query = ''): Promise<ActivityPage> => {
    const path = who === 'superAdmin' ? '/api/platform/activity' : '/api/activity';
    const res = await call(w, who, 'get', `${path}${query}`, host);
    expect(res.status).toBe(200);
    return res.body.data;
  };
  /** Entries are written after the answer went out, so the first look can be too early. */
  const until = async (
    read: () => Promise<ActivityPage>,
    ready: number | ((page: ActivityPage) => boolean),
  ) => {
    const done = typeof ready === 'number' ? (p: ActivityPage) => p.items.length >= ready : ready;
    for (let i = 0; ; i++) {
      const page = await read();
      if (done(page) || i === 100) return page;
      await new Promise((r) => setTimeout(r, 50));
    }
  };

  it('only admins read it, the platform list only the super admin', async () => {
    await run(w, [
      ...denied('get', '/api/activity'),
      ...denied('get', '/api/activity/people'),
      ...denied('get', '/api/activity/1'),
      ...denied('get', '/api/platform/activity', []),
      {
        as: 'superAdmin',
        host: 'super',
        method: 'get',
        path: '/api/platform/activity',
        expect: 200,
      },
      { as: 'adminA', method: 'get', path: '/api/activity?from=24-12-2026', expect: 400 },
      { as: 'adminA', method: 'get', path: '/api/activity?limit=5000', expect: 400 },
    ]);
  });

  it('records a change with who, what and where, for that school only', async () => {
    const before = await list('adminA', 'a', '?area=events');
    const created = await call(w, 'adminA', 'post', '/api/events', 'a')
      .set('x-client', 'native')
      .send({ title: 'Science fair', date: '2030-05-01' });
    expect(created.status).toBeLessThan(300);
    const id = (await asSuperAdmin(async () =>
      prisma.events.findFirst({ where: { title: 'Science fair', school_id: w.fx.a.schoolId } }),
    ))!.id;
    expect((await call(w, 'adminA', 'delete', `/api/events/${id}`, 'a')).status).toBeLessThan(300);

    const total = before.total + 2;
    const page = await until(() => list('adminA', 'a', '?area=events'), total);
    expect(page.items).toHaveLength(total);
    const [deleted, added] = ['Deleted an event', 'Added an event'].map((title) =>
      page.items.find((i) => i.title === title),
    );
    expect(added).toMatchObject({
      actor: { role: 'admin', id: w.fx.a.admin.id, name: w.fx.a.admin.username },
      action: 'added',
      detail: 'Science fair · 2030-05-01',
      client: 'native',
    });
    // The name was read before the row went.
    expect(deleted!.detail).toContain('Science fair');
    expect(added).not.toHaveProperty('ip');

    // School B: not in the list, not by id, not in the people filter, not by asking for A.
    const other = await list('adminB', 'b', `?area=events&school=${w.fx.a.schoolId}`).catch(
      () => null,
    );
    expect(other?.items ?? []).toEqual([]);
    expect((await call(w, 'adminB', 'get', `/api/activity/${added!.id}`, 'b')).status).toBe(404);
    expect((await call(w, 'adminA', 'get', `/api/activity/${added!.id}`, 'a')).status).toBe(200);
    const people = (await call(w, 'adminB', 'get', '/api/activity/people', 'b')).body
      .data as ActivityPerson[];
    expect(people.map((p) => p.name)).not.toContain(w.fx.a.admin.username);
  });

  /** The newest entry with this title, whole. */
  const entryOf = async (title: string, total: number) => {
    const read = () => list('adminA', 'a', `?search=${encodeURIComponent(title)}`);
    const { items } = await until(read, total);
    return (await call(w, 'adminA', 'get', `/api/activity/${items[0]!.id}`)).body
      .data as ActivityEntry;
  };

  it('attendance and fees keep the old and new values', async () => {
    const student = w.fx.a.student;
    const attendance = (status: string) =>
      call(w, 'adminA', 'post', '/api/attendance').send({
        records: [{ studentId: student.id, date: '2026-03-02', status }],
      });
    expect((await attendance('absent')).status).toBeLessThan(300);
    expect((await entryOf('Saved attendance', 1)).changes).toEqual({
      first: [{ who: student.name, roll: 1, label: 'Absent', before: null, after: 'Absent' }],
      counts: [
        { label: 'Present', value: 0 },
        { label: 'Absent', value: 1 },
        { label: 'Ran away', value: 0 },
      ],
    });
    expect((await attendance('present')).status).toBeLessThan(300);
    expect((await entryOf('Saved attendance', 2)).changes!.changed).toEqual([
      { who: student.name, roll: 1, label: 'Attendance', before: 'Absent', after: 'Present' },
    ]);

    const added = await call(w, 'adminA', 'post', '/api/fee-waivers').send({
      student_id: student.id,
      year: 2026,
      percent: true,
      value: 25,
    });
    expect(added.status).toBeLessThan(300);
    expect((await entryOf('Added a fee waiver', 1)).changes!.first).toContainEqual({
      label: 'Waiver',
      before: null,
      after: '25%',
    });
    const path = `/api/fee-waivers/${added.body.data.id}`;
    const changed = await call(w, 'adminA', 'patch', path).send({ value: 50, note: 'Approved' });
    expect(changed.status).toBeLessThan(300);
    expect((await entryOf('Changed a fee waiver', 1)).changes).toEqual({
      changed: [
        { label: 'Waiver', before: '25%', after: '50%' },
        { label: 'Note', before: null, after: 'Approved' },
      ],
    });
    expect((await call(w, 'adminA', 'delete', path)).status).toBeLessThan(300);
    expect((await entryOf('Deleted a fee waiver', 1)).changes!.changed).toContainEqual({
      label: 'Waiver',
      before: '50%',
      after: null,
    });
  });

  it('money and results: the fee structure, a receipt, a voucher, a result set by hand', async () => {
    const post = async (path: string, body: object) => {
      const res = await call(w, 'adminA', 'post', path).send(body);
      expect([path, res.status, res.status < 300 ? '' : res.body]).toEqual([path, 201, '']);
      return res.body.data;
    };
    const cash = await post('/api/acc-heads', { name: 'Cash', type: 'asset', is_cash_bank: true });
    const income = await post('/api/acc-heads', { name: 'Fee income', type: 'income' });
    const fee = await post('/api/fee-heads', {
      name: 'Tuition',
      frequency: 'monthly',
      income_head_id: income.id,
    });

    const structure = (amount: number) =>
      call(w, 'adminA', 'put', '/api/fee-structures').send({
        year: 2026,
        class: 6,
        items: [{ fee_head_id: fee.id, amount }],
      });
    expect((await structure(400)).status).toBe(200);
    expect((await entryOf('Changed the fee structure', 1)).changes!.first).toEqual([
      { label: 'Tuition', before: null, after: '৳400' },
    ]);
    expect((await structure(500)).status).toBe(200);
    expect((await entryOf('Changed the fee structure', 2)).changes!.changed).toEqual([
      { label: 'Tuition', before: '৳400', after: '৳500' },
    ]);

    const receipt = await post('/api/fee-receipts', {
      student_id: w.fx.a.student.id,
      year: 2026,
      date: '2026-03-05',
      pay_head_id: cash.id,
      items: [{ fee_head_id: fee.id, month: 1 }],
    });
    const collected = await entryOf('Collected fees', 1);
    expect(collected.detail).toBe(`${w.fx.a.student.name} · Class Six A · ৳500`);
    expect(collected.changes!.first).toContainEqual({
      label: 'Total',
      before: null,
      after: '৳500',
    });
    const removed = await call(w, 'adminA', 'delete', `/api/fee-receipts/${receipt.id}`);
    expect(removed.status).toBeLessThan(300);
    expect((await entryOf('Deleted a fee receipt', 1)).changes!.changed).toContainEqual({
      label: 'Tuition',
      before: '৳500',
      after: null,
    });

    const lines = (amount: number) => [
      { head_id: cash.id, debit: amount, credit: 0 },
      { head_id: income.id, debit: 0, credit: amount },
    ];
    const voucher = await post('/api/vouchers', {
      type: 'receipt',
      date: '2026-03-06',
      lines: lines(300),
    });
    const patched = await call(w, 'adminA', 'patch', `/api/vouchers/${voucher.id}`).send({
      lines: lines(350),
    });
    expect(patched.status).toBe(200);
    expect((await entryOf('Changed a voucher', 1)).changes!.changed).toEqual([
      { label: 'Cash, debit', before: '৳300', after: '৳350' },
      { label: 'Fee income, credit', before: '৳300', after: '৳350' },
    ]);

    const enrollment = await asSuperAdmin(async () =>
      prisma.student_enrollments.findFirstOrThrow({
        where: { student_id: w.fx.a.student.id, year: 2026 },
      }),
    );
    const path = `/api/promotions/2026/results/${enrollment.id}`;
    const set = await call(w, 'adminA', 'patch', path).send({ status: 'Failed' });
    expect(set.status).toBe(200);
    expect((await entryOf('Set a result by hand', 1)).changes!.changed).toEqual([
      { label: 'Result', before: enrollment.status, after: 'Failed' },
    ]);
  });

  it('a holiday keeps the old and new values', async () => {
    const added = await call(w, 'adminA', 'post', '/api/holidays').send({
      title: 'Eid',
      start_date: '2030-03-01',
      end_date: '2030-03-01',
    });
    expect(added.status).toBe(201);
    const changed = await call(w, 'adminA', 'patch', `/api/holidays/${added.body.data.id}`).send({
      title: 'Eid-ul-Fitr',
      end_date: '2030-03-03',
    });
    expect(changed.status).toBe(200);
    expect((await entryOf('Changed a holiday', 1)).changes).toEqual({
      changed: [
        { label: 'Name', before: 'Eid', after: 'Eid-ul-Fitr' },
        { label: 'Date', before: '2030-03-01', after: '2030-03-01 to 2030-03-03' },
      ],
    });
  });

  it('the exam types a super admin gives a school: which ones, and no name', async () => {
    const names = ['One', 'Two'].map((n) => `Activity ${n} ${Date.now()}`);
    try {
      const ids: number[] = [];
      for (const name of names) {
        const res = await call(w, 'superAdmin', 'post', '/api/platform/exam-types', 'super').send({
          name,
        });
        expect(res.status).toBe(201);
        ids.push(res.body.data.id);
      }
      const path = `/api/platform/schools/${w.fx.a.schoolId}/exam-types`;
      const save = async (exam_type_ids: number[]) =>
        expect(
          (await call(w, 'superAdmin', 'put', path, 'super').send({ exam_type_ids })).status,
        ).toBe(200);
      await save([ids[0]!]);
      await entryOf('Changed the exam types', 1);
      await save(ids);
      const entry = await entryOf('Changed the exam types', 2);
      expect(entry).toMatchObject({
        detail: '2 types allowed',
        actor: { role: 'super_admin', id: null, name: 'Platform team' },
        changes: { changed: [{ label: names[1], before: null, after: 'Allowed' }] },
      });
    } finally {
      await asSuperAdmin(async () =>
        prisma.exam_types.deleteMany({ where: { name: { in: names } } }),
      );
    }
  });

  it('a refused change is not recorded', async () => {
    const before = await list('adminA');
    expect((await call(w, 'adminA', 'post', '/api/events').send({})).status).toBe(400);
    expect((await call(w, 'teacherA', 'delete', '/api/events/1')).status).toBe(403);
    await new Promise((r) => setTimeout(r, 200));
    expect((await list('adminA')).total).toBe(before.total);
  });

  it('failed sign-ins: one entry with a count, and never what was typed', async () => {
    const login = (username: string) =>
      call(w, 'none', 'post', '/api/auth/admin/sessions').send({
        username,
        password: 'Wrong-pass-1',
      });
    for (let i = 1; i <= 3; i++) {
      expect((await login(w.fx.a.admin.username)).status).toBe(401);
      // One at a time: the count is on the entry of the try before.
      await until(
        () => list('adminA', 'a', '?action=failed'),
        (p) => p.items[0]?.tries === i,
      );
    }
    expect((await login('typed-a-password-here')).status).toBe(401);

    const { items } = await until(() => list('adminA', 'a', '?action=failed'), 2);
    expect(items.map((i) => [i.detail, i.tries]).sort()).toEqual(
      [
        ['Admin login that doesn’t exist', 1],
        [`Admin login ${w.fx.a.admin.username}`, 3],
      ].sort(),
    );
    const stored = await asSuperAdmin(async () =>
      prisma.activity_logs.findMany({ where: { school_id: w.fx.a.schoolId } }),
    );
    expect(JSON.stringify(stored)).not.toMatch(/Wrong-pass-1|typed-a-password-here/);
  });

  it('the super admin sees every school, with the address of sign-ins', async () => {
    const all = await list('superAdmin', 'super', `?school=${w.fx.a.schoolId}&action=failed`);
    expect(all.items).toHaveLength(2);
    expect(all.items[0]).toMatchObject({ school: { id: w.fx.a.schoolId, name: w.fx.a.name } });
    expect(all.items[0]!.ip).toBeTruthy();
    const none = await list('superAdmin', 'super', `?school=${w.fx.b.schoolId}&action=failed`);
    expect(none.items).toEqual([]);
  });

  it('a school shows the platform team, not the person', async () => {
    const res = await call(
      w,
      'superAdmin',
      'post',
      `/api/platform/schools/${w.fx.a.schoolId}/admins`,
      'super',
    ).send({ username: `second-${w.fx.a.schoolId}`, password: 'Second-pass-1' });
    expect(res.status).toBeLessThan(300);
    const page = await until(() => list('adminA', 'a', '?who=super_admin'), 1);
    expect(page.items[0]!.actor).toEqual({ role: 'super_admin', id: null, name: 'Platform team' });
    expect(JSON.stringify(page)).not.toContain('Second-pass-1');
  });

  it('a failed record does not undo or fail the save', async () => {
    const write = jest
      .spyOn(ActivityRecorder.prototype, 'write')
      .mockRejectedValueOnce(new Error('activity table is down'));
    const res = await call(w, 'adminA', 'post', '/api/events').send({
      title: 'Saved anyway',
      date: '2030-05-02',
    });
    expect(res.status).toBeLessThan(300);
    expect(write).toHaveBeenCalled();
    write.mockRestore();
    const saved = await asSuperAdmin(async () =>
      prisma.events.count({ where: { title: 'Saved anyway', school_id: w.fx.a.schoolId } }),
    );
    expect(saved).toBe(1);
  });

  it('the database itself keeps schools apart and entries unchanged', async () => {
    const asA = <T>(fn: () => Promise<T>) =>
      runWithRlsContext({ schoolId: w.fx.a.schoolId, isSuperAdmin: false }, async () => await fn());
    const rows = await asA(() => prisma.activity_logs.findMany());
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.school_id))).toEqual(new Set([w.fx.a.schoolId]));
    const id = rows[0]!.id;
    expect(await asA(() => prisma.activity_logs.deleteMany({ where: { id } }))).toEqual({
      count: 0,
    });
    await expect(
      asA(() =>
        prisma.activity_logs.create({
          data: {
            school_id: w.fx.b.schoolId,
            actor_role: 'admin',
            area: 'events',
            action: 'added',
            title: 'Not mine',
            client: 'web',
          },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
