import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import { WebSocket } from 'ws';
import { closeApp, createApp } from '../../bootstrap.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { runWithRlsContext } from '../../config/rlsContextStore.js';
import { MARKSHEET_PROGRESS_CHANNEL } from '../marksheets/progress/marksheet-progress.channel.js';

// Socket contract for /api/live. The exam id does not exist, so the counts are
// zeros and the spec needs no fixtures; it checks routing, auth, subscribe, push and unsubscribe.
const EXAM_ID = 999_999_001;
const TOPIC = `marksheet:${EXAM_ID}`;
let server: Server;
let url = '';
let token = '';
let tenant = '';
let schoolId = 0;
const sockets: WebSocket[] = [];

const asSuperAdmin = <T>(fn: () => Promise<T>) =>
  runWithRlsContext({ isSuperAdmin: true }, async () => await fn());

function connect(protocols: string[]) {
  const ws = new WebSocket(`${url}?tenant=${encodeURIComponent(tenant)}`, protocols);
  sockets.push(ws);
  const messages: any[] = [];
  ws.on('message', (raw) => messages.push(JSON.parse(String(raw))));
  const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
  const opened = new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  opened.catch(() => undefined); // a refused upgrade errors; the close code is the assertion
  return { ws, messages, closed, opened };
}

const waitFor = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting for socket message');
    await new Promise((r) => setTimeout(r, 25));
  }
};

beforeAll(async () => {
  const app = await createApp();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  url = `ws://127.0.0.1:${(server.address() as any).port}/api/live`;

  const admin = await asSuperAdmin(() =>
    prisma.admin.findFirst({ where: { role: 'admin' }, include: { school: true } }),
  );
  if (!admin?.school?.subdomain) throw new Error('need a seeded admin with a school subdomain');
  tenant = `${admin.school.subdomain}.localhost`;
  schoolId = admin.school.id;
  // Access token shape (typ + sch): what verifyAccessToken and the gateway's school check expect.
  token = jwt.sign({ id: admin.id, role: 'admin', sch: schoolId, typ: 'access' }, env.JWT_SECRET);
});

afterAll(async () => {
  for (const ws of sockets) ws.terminate();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeApp();
});

describe('marksheet progress socket', () => {
  it('closes with 4401 when no access token is offered', async () => {
    const c = connect(['live.v1']);
    expect(await c.closed).toBe(4401);
  });

  it('closes with 4401 for a token from another school', async () => {
    const other = jwt.sign(
      { id: 1, role: 'admin', sch: schoolId + 1, typ: 'access' },
      env.JWT_SECRET,
    );
    const c = connect(['live.v1', other]);
    expect(await c.closed).toBe(4401);
  });

  it('sends a snapshot on subscribe, a fresh read per Redis signal, and nothing after unsubscribe', async () => {
    const c = connect(['live.v1', token]);
    await c.opened;
    // The global ResponseInterceptor also acks subscribe/unsubscribe with {"success":true}; only
    // the progress frames are asserted here.
    const progress = () => c.messages.filter((m) => m.event === 'progress');
    c.ws.send(JSON.stringify({ event: 'subscribe', data: { topic: TOPIC } }));
    await waitFor(() => progress().length === 1);
    expect(progress()[0]).toMatchObject({
      event: 'progress',
      data: { topic: TOPIC, examId: EXAM_ID, total: 0, done: 0, bundles: { total: 0 } },
    });

    await redis.publish(MARKSHEET_PROGRESS_CHANNEL, JSON.stringify({ schoolId, examId: EXAM_ID }));
    await waitFor(() => progress().length === 2);

    c.ws.send(JSON.stringify({ event: 'unsubscribe', data: { topic: TOPIC } }));
    await new Promise((r) => setTimeout(r, 100));
    await redis.publish(MARKSHEET_PROGRESS_CHANNEL, JSON.stringify({ schoolId, examId: EXAM_ID }));
    await new Promise((r) => setTimeout(r, 600));
    expect(progress().length).toBe(2);
  });
});

describe('table changes socket', () => {
  const changesOf = (c: ReturnType<typeof connect>, event: string) =>
    c.messages.filter((m) => m.event === event && m.data?.topic === 'changes');

  it('tells a student which table changed after a committed write', async () => {
    const student = jwt.sign(
      { id: 1, role: 'student', sch: schoolId, typ: 'access' },
      env.JWT_SECRET,
    );
    const c = connect(['live.v1', student]);
    await c.opened;
    c.ws.send(JSON.stringify({ event: 'subscribe', data: { topic: 'changes' } }));
    await waitFor(() => changesOf(c, 'ready').length === 1);

    const row = await asSuperAdmin(() =>
      prisma.categories.create({ data: { category: `live-${Date.now()}`, school_id: schoolId } }),
    );
    try {
      await waitFor(() => changesOf(c, 'changed').some((m) => 'categories' in m.data.changes));
    } finally {
      await asSuperAdmin(() => prisma.categories.delete({ where: { id: row.id } }));
    }
  });
});
