import { WebSocket } from 'ws';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { asSuperAdmin } from '../../test/http-test.js';
import { denied, describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { NOTIFICATIONS_CHANNEL } from './notifications.channel.js';

describeHttp('notifications', () => {
  let w: World;
  let inbox: number;
  const sockets: WebSocket[] = [];

  beforeAll(async () => {
    w = await setupWorld();
    // A settled bundle request for adminA, as the worker would leave it.
    const row = await asSuperAdmin(
      async () =>
        await prisma.notifications.create({
          data: {
            user_role: 'admin',
            user_id: w.fx.a.admin.id,
            type: 'marksheet_bundle',
            status: 'ready',
            exam_id: 1,
            exam_name: 'Final',
            year: 2026,
            class: 6,
            section: 'ALL',
            school_id: w.fx.a.schoolId,
          },
        }),
    );
    inbox = row.id;
  });

  afterAll(async () => {
    for (const ws of sockets) ws.terminate();
    if (w.app.listening) await new Promise((r) => w.app.close(() => r(undefined)));
    await asSuperAdmin(
      async () => await prisma.notifications.deleteMany({ where: { school_id: w.fx.a.schoolId } }),
    );
    await teardownWorld(w);
  });

  test('roles: admin and teacher only, own school only', async () => {
    await run(w, [
      ...denied('get', '/api/notifications', ['adminA', 'teacherA']),
      ...denied('patch', '/api/notifications', ['adminA', 'teacherA']),
    ]);
  });

  test('list shows the caller’s rows and unread count; opening marks them read', async () => {
    await run(w, [
      {
        method: 'get',
        path: '/api/notifications',
        as: 'adminA',
        expect: 200,
        check: (b) => {
          expect(b.data.unread).toBe(1);
          expect(b.data.items.find((i: any) => i.id === inbox)).toMatchObject({
            status: 'ready',
            class: 6,
            section: 'ALL',
            read_at: null,
          });
        },
      },
      {
        method: 'get',
        path: '/api/notifications',
        as: 'adminB',
        expect: 403, // another school's token on this host is refused
      },
      {
        method: 'get',
        path: '/api/notifications',
        as: 'teacherA',
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ items: [], unread: 0 }),
      },
      {
        method: 'patch',
        path: '/api/notifications',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data).toEqual({ updated: 1 }),
      },
      {
        method: 'get',
        path: '/api/notifications',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.unread).toBe(0),
      },
    ]);
  });

  test('the live socket pushes a fresh list to the user when a notification settles', async () => {
    if (!w.app.listening) {
      w.app.listen(0);
      await new Promise((r) => w.app.once('listening', r));
    }
    const url = `ws://127.0.0.1:${(w.app.address() as any).port}/api/live?tenant=${encodeURIComponent(w.fx.a.host)}`;
    const ws = new WebSocket(url, ['live.v1', w.tokens.adminA]);
    sockets.push(ws);
    const frames: any[] = [];
    ws.on('message', (raw) => frames.push(JSON.parse(String(raw))));
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    ws.send(JSON.stringify({ event: 'subscribe', data: { topic: 'notifications' } }));
    const notes = () => frames.filter((f) => f.event === 'notifications');
    await waitFor(() => notes().length === 1);
    expect(notes()[0].data).toMatchObject({ topic: 'notifications', unread: 0 });

    await redis.publish(
      NOTIFICATIONS_CHANNEL,
      JSON.stringify({
        schoolId: w.fx.a.schoolId,
        users: [{ role: 'admin', id: w.fx.a.admin.id }],
      }),
    );
    await waitFor(() => notes().length === 2);
    expect(notes()[1].data.items.length).toBeGreaterThan(0);
    ws.terminate();
  });
});

const waitFor = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting for socket message');
    await new Promise((r) => setTimeout(r, 25));
  }
};
